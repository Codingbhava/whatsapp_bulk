import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as fs from 'fs';
import * as path from 'path';
import * as QRCode from 'qrcode';
import { Boom } from '@hapi/boom';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  WASocket,
  proto,
  AnyMessageContent,
} from '@whiskeysockets/baileys';
import { Logger as PinoLogger } from 'pino';
import pino from 'pino';
import { DevicesService } from '../devices/devices.service';
import { DeviceStatus } from '../devices/schemas/device.schema';
import { fromJid, toJid } from '../common/utils/phone';
import {
  WaEvents,
  WaIncomingPayload,
  WaOutgoingPayload,
  WaStatusPayload,
} from './whatsapp.events';

type SessionEntry = {
  sock: WASocket;
  starting: boolean;
  /** When true we are intentionally tearing the socket down — don't auto reconnect. */
  shuttingDown: boolean;
};

export type SendMediaPayload = {
  url?: string;
  localPath?: string;
  mimetype?: string;
  fileName?: string;
  type: 'image' | 'video' | 'document' | 'audio';
  caption?: string;
};

@Injectable()
export class WhatsappService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly waLogger: PinoLogger;
  private readonly authStateRoot: string;

  constructor(
    @Inject(forwardRef(() => DevicesService))
    private readonly devices: DevicesService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
  ) {
    this.waLogger = pino({ level: 'silent' }) as unknown as PinoLogger;
    this.authStateRoot = path.resolve(
      process.cwd(),
      this.config.get<string>('AUTH_STATE_DIR', './auth_state'),
    );
    fs.mkdirSync(this.authStateRoot, { recursive: true });
  }

  async onModuleInit(): Promise<void> {
    const autoDevices = await this.devices.listAutoConnect();
    for (const dev of autoDevices) {
      const id = dev._id.toString();
      // Only auto-start sessions that previously paired (have a creds file).
      if (this.hasStoredCreds(id)) {
        this.startSession(id).catch((e) =>
          this.logger.warn(`auto-start ${id} failed: ${e?.message}`),
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const [id, entry] of this.sessions.entries()) {
      try {
        entry.shuttingDown = true;
        entry.sock.end(undefined);
      } catch (e) {
        this.logger.warn(`shutdown ${id} error: ${(e as Error).message}`);
      }
    }
    this.sessions.clear();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  isConnected(deviceId: string): boolean {
    const entry = this.sessions.get(deviceId);
    return !!entry && !!entry.sock?.user;
  }

  async startSession(deviceId: string): Promise<{ ok: true; status: string }> {
    const device = await this.devices.getById(deviceId);
    const existing = this.sessions.get(deviceId);
    if (existing && !existing.shuttingDown) {
      this.logger.log(`Session ${deviceId} already running`);
      return { ok: true, status: device.status };
    }
    await this.bootSocket(deviceId);
    return { ok: true, status: 'connecting' };
  }

  async stopSession(deviceId: string): Promise<{ ok: true }> {
    const entry = this.sessions.get(deviceId);
    if (entry) {
      entry.shuttingDown = true;
      try {
        entry.sock.end(undefined);
      } catch {
        /* ignore */
      }
      this.sessions.delete(deviceId);
    }
    await this.devices.setStatus(deviceId, {
      status: DeviceStatus.DISCONNECTED,
      qr: undefined,
      lastDisconnectedAt: new Date(),
    });
    this.emitStatus({ deviceId, status: DeviceStatus.DISCONNECTED, qr: null });
    return { ok: true };
  }

  async logoutAndStop(deviceId: string): Promise<{ ok: true }> {
    const entry = this.sessions.get(deviceId);
    if (entry) {
      entry.shuttingDown = true;
      try {
        await entry.sock.logout().catch(() => undefined);
        entry.sock.end(undefined);
      } catch {
        /* ignore */
      }
      this.sessions.delete(deviceId);
    }
    this.wipeAuthState(deviceId);
    await this.devices.setStatus(deviceId, {
      status: DeviceStatus.LOGGED_OUT,
      qr: undefined,
      waName: undefined,
      waNumber: undefined,
      lastDisconnectedAt: new Date(),
    });
    this.emitStatus({ deviceId, status: DeviceStatus.LOGGED_OUT, qr: null });
    return { ok: true };
  }

  async sendText(deviceId: string, phone: string, text: string): Promise<string | undefined> {
    const sock = this.requireConnected(deviceId);
    const jid = toJid(phone);
    const result = await sock.sendMessage(jid, { text });
    const messageId = result?.key?.id ?? undefined;
    this.emitOutgoing({
      deviceId,
      to: jid,
      toNumber: fromJid(jid),
      messageId,
      text,
    });
    return messageId;
  }

  async sendMedia(
    deviceId: string,
    phone: string,
    media: SendMediaPayload,
  ): Promise<string | undefined> {
    const sock = this.requireConnected(deviceId);
    const jid = toJid(phone);

    const source = media.localPath
      ? { url: media.localPath }
      : media.url
      ? { url: media.url }
      : null;
    if (!source) throw new Error('Media must include url or localPath');

    let content: AnyMessageContent;
    switch (media.type) {
      case 'image':
        content = { image: source, caption: media.caption };
        break;
      case 'video':
        content = { video: source, caption: media.caption };
        break;
      case 'audio':
        content = { audio: source, mimetype: media.mimetype ?? 'audio/mp4' };
        break;
      case 'document':
      default:
        content = {
          document: source,
          mimetype: media.mimetype ?? 'application/octet-stream',
          fileName: media.fileName ?? 'file',
          caption: media.caption,
        };
        break;
    }

    const result = await sock.sendMessage(jid, content);
    const messageId = result?.key?.id ?? undefined;
    this.emitOutgoing({
      deviceId,
      to: jid,
      toNumber: fromJid(jid),
      messageId,
      text: media.caption,
      mediaType: media.type,
    });
    return messageId;
  }

  // ---------------------------------------------------------------------------
  // Internal — Baileys lifecycle
  // ---------------------------------------------------------------------------

  private requireConnected(deviceId: string): WASocket {
    const entry = this.sessions.get(deviceId);
    if (!entry || !entry.sock?.user) {
      throw new NotFoundException(`Device ${deviceId} is not connected`);
    }
    return entry.sock;
  }

  private authStateDir(deviceId: string): string {
    return path.join(this.authStateRoot, deviceId);
  }

  private hasStoredCreds(deviceId: string): boolean {
    const credsPath = path.join(this.authStateDir(deviceId), 'creds.json');
    return fs.existsSync(credsPath);
  }

  private wipeAuthState(deviceId: string): void {
    const dir = this.authStateDir(deviceId);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      this.logger.warn(`wipeAuthState ${deviceId} error: ${(e as Error).message}`);
    }
  }

  private async bootSocket(deviceId: string): Promise<void> {
    // mark connecting
    await this.devices.setStatus(deviceId, {
      status: DeviceStatus.CONNECTING,
      lastError: undefined,
    });
    this.emitStatus({ deviceId, status: DeviceStatus.CONNECTING, qr: null });

    const dir = this.authStateDir(deviceId);
    fs.mkdirSync(dir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(dir);
    let version: [number, number, number] | undefined;
    try {
      const v = await fetchLatestBaileysVersion();
      version = v.version;
    } catch {
      /* offline / blocked — let Baileys default */
    }

    const sock = makeWASocket({
      version,
      auth: state,
      logger: this.waLogger,
      printQRInTerminal: false,
      browser: ['WhatsApp Bulk', 'Chrome', '1.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
    });

    const entry: SessionEntry = { sock, starting: true, shuttingDown: false };
    this.sessions.set(deviceId, entry);

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const dataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
          await this.devices.setStatus(deviceId, {
            status: DeviceStatus.QR,
            qr: dataUrl,
          });
          this.emitStatus({ deviceId, status: DeviceStatus.QR, qr: dataUrl });
          this.events.emit(WaEvents.QR, { deviceId, qr: dataUrl });
        } catch (e) {
          this.logger.warn(`QR encode failed: ${(e as Error).message}`);
        }
      }

      if (connection === 'open') {
        const waNumber = sock.user?.id ? fromJid(sock.user.id) : undefined;
        const waName = sock.user?.name ?? sock.user?.verifiedName ?? undefined;
        await this.devices.setStatus(deviceId, {
          status: DeviceStatus.CONNECTED,
          qr: undefined,
          waNumber,
          waName,
          lastConnectedAt: new Date(),
          lastError: undefined,
        });
        this.emitStatus({
          deviceId,
          status: DeviceStatus.CONNECTED,
          qr: null,
          waNumber,
          waName,
        });
        entry.starting = false;
      }

      if (connection === 'close') {
        const code =
          (lastDisconnect?.error as Boom)?.output?.statusCode ??
          (lastDisconnect?.error as any)?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        const reason = (lastDisconnect?.error as Error)?.message ?? 'connection closed';

        this.sessions.delete(deviceId);

        if (loggedOut) {
          this.wipeAuthState(deviceId);
          await this.devices.setStatus(deviceId, {
            status: DeviceStatus.LOGGED_OUT,
            qr: undefined,
            lastDisconnectedAt: new Date(),
            lastError: reason,
          });
          this.emitStatus({
            deviceId,
            status: DeviceStatus.LOGGED_OUT,
            qr: null,
            error: reason,
          });
          return;
        }

        await this.devices.setStatus(deviceId, {
          status: DeviceStatus.DISCONNECTED,
          qr: undefined,
          lastDisconnectedAt: new Date(),
          lastError: reason,
        });
        this.emitStatus({
          deviceId,
          status: DeviceStatus.DISCONNECTED,
          qr: null,
          error: reason,
        });

        if (!entry.shuttingDown) {
          // backoff reconnect
          setTimeout(() => {
            this.bootSocket(deviceId).catch((e) =>
              this.logger.warn(`reconnect ${deviceId}: ${e?.message}`),
            );
          }, 3000);
        }
      }
    });

    sock.ev.on('messages.upsert', async (m) => {
      if (m.type !== 'notify') return;
      for (const msg of m.messages) {
        try {
          if (msg.key.fromMe) continue;
          if (!msg.message) continue;
          if (msg.key.remoteJid?.endsWith('@g.us')) continue; // ignore groups
          if (msg.key.remoteJid === 'status@broadcast') continue;
          if (!msg.key.remoteJid) continue;

          // Newer Baileys versions may carry the contact under @lid for some
          // chats. The phone-number JID can be found in remoteJidAlt or
          // senderPn — prefer that if present so number matching works.
          const key: any = msg.key;
          const phoneJid: string =
            (typeof key.remoteJidAlt === 'string' && key.remoteJidAlt.endsWith('@s.whatsapp.net') && key.remoteJidAlt) ||
            (typeof key.senderPn === 'string' && key.senderPn) ||
            key.remoteJid;

          // If we still have only an @lid identifier, the digits aren't a real
          // phone — Baileys usually emits a paired @s.whatsapp.net event right
          // after, so skip this one to avoid noisy "no match" logs.
          if (phoneJid.endsWith('@lid')) continue;

          const fromNumber = fromJid(phoneJid);

          const text = this.extractText(msg.message);
          if (!text) {
            this.logger.debug?.(
              `[${deviceId}] incoming from ${fromNumber} ignored — no text body`,
            );
            continue;
          }

          this.logger.log(
            `[${deviceId}] incoming from ${fromNumber}: ${text.slice(0, 80)}`,
          );

          const payload: WaIncomingPayload = {
            deviceId,
            from: phoneJid,
            fromNumber,
            text,
            messageId: msg.key.id ?? '',
            timestamp:
              typeof msg.messageTimestamp === 'number'
                ? msg.messageTimestamp * 1000
                : Date.now(),
          };
          this.events.emit(WaEvents.INCOMING, payload);
        } catch (e) {
          this.logger.warn(`message handler error: ${(e as Error).message}`);
        }
      }
    });
  }

  private extractText(msg: proto.IMessage | null | undefined): string | undefined {
    if (!msg) return undefined;
    // Unwrap message containers
    if (msg.ephemeralMessage?.message)
      return this.extractText(msg.ephemeralMessage.message);
    if (msg.viewOnceMessage?.message)
      return this.extractText(msg.viewOnceMessage.message);
    if ((msg as any).viewOnceMessageV2?.message)
      return this.extractText((msg as any).viewOnceMessageV2.message);
    if ((msg as any).editedMessage?.message)
      return this.extractText((msg as any).editedMessage.message);
    if ((msg as any).documentWithCaptionMessage?.message?.documentMessage)
      return (msg as any).documentWithCaptionMessage.message.documentMessage.caption || undefined;

    const text =
      msg.conversation ||
      msg.extendedTextMessage?.text ||
      msg.imageMessage?.caption ||
      msg.videoMessage?.caption ||
      msg.documentMessage?.caption ||
      msg.buttonsResponseMessage?.selectedDisplayText ||
      msg.listResponseMessage?.title ||
      (msg as any).templateButtonReplyMessage?.selectedDisplayText ||
      undefined;
    return text || undefined;
  }

  private emitStatus(p: WaStatusPayload): void {
    this.events.emit(WaEvents.STATUS, p);
  }

  private emitOutgoing(p: WaOutgoingPayload): void {
    this.events.emit(WaEvents.OUTGOING, p);
  }
}
