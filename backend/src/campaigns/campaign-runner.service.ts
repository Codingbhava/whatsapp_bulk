import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Model, Types } from 'mongoose';

import {
  Campaign,
  CampaignDocument,
  CampaignMode,
  CampaignStatus,
} from './schemas/campaign.schema';
import {
  CampaignTarget,
  CampaignTargetDocument,
  TargetStatus,
} from './schemas/target.schema';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { WaEvents, WaIncomingPayload, WaStatusPayload } from '../whatsapp/whatsapp.events';
import { DeviceStatus } from '../devices/schemas/device.schema';
import { MessagesService } from '../messages/messages.service';
import { MessageDirection, MessageKind } from '../messages/schemas/message-log.schema';
import { SettingsService } from '../settings/settings.service';
import { randomDelay, sleep } from '../common/utils/delay';
import { pickRandom } from '../common/utils/random';
import { phoneMatchCandidates } from '../common/utils/phone';

const MAX_RETRIES = 3;
const FAILURE_THRESHOLD_TO_PAUSE = 8; // consecutive per-device failures

@Injectable()
export class CampaignRunnerService implements OnModuleInit {
  private readonly logger = new Logger(CampaignRunnerService.name);

  /** Per-device worker promise — present iff a loop is in-flight */
  private readonly workers = new Map<string, Promise<void>>();

  /** Consecutive failure counter per device — reset on success */
  private readonly consecutiveFailures = new Map<string, number>();

  constructor(
    @InjectModel(Campaign.name)
    private readonly campaigns: Model<CampaignDocument>,
    @InjectModel(CampaignTarget.name)
    private readonly targets: Model<CampaignTargetDocument>,
    @Inject(forwardRef(() => WhatsappService))
    private readonly wa: WhatsappService,
    private readonly messages: MessagesService,
    private readonly settings: SettingsService,
    private readonly events: EventEmitter2,
  ) {}

  async onModuleInit(): Promise<void> {
    // Resume work for any RUNNING campaigns that had work in flight.
    const running = await this.campaigns.find({ status: CampaignStatus.RUNNING });
    const deviceIds = new Set<string>();
    for (const c of running) {
      for (const d of c.deviceIds) deviceIds.add(d.toString());
    }
    for (const id of deviceIds) {
      this.kickDevice(id);
    }
  }

  /** Public entry for CampaignsService — start a campaign's queued work */
  kick(campaignId: string): void {
    this.campaigns
      .findById(campaignId)
      .then((c) => {
        if (!c || c.status !== CampaignStatus.RUNNING) return;
        for (const did of c.deviceIds) this.kickDevice(did.toString());
      })
      .catch(() => undefined);
  }

  // ---------------------------------------------------------------------------
  // Event listeners
  // ---------------------------------------------------------------------------

  @OnEvent(WaEvents.INCOMING)
  async onIncoming(p: WaIncomingPayload): Promise<void> {
    // Match the reply tolerantly: the stored phoneNumber may be with or
    // without country code, while WhatsApp always delivers the full E.164.
    const candidates = phoneMatchCandidates(p.fromNumber);
    if (!candidates.length) return;

    const t = await this.targets.findOneAndUpdate(
      {
        deviceId: new Types.ObjectId(p.deviceId),
        phoneNumber: { $in: candidates },
        status: TargetStatus.GREETING_SENT,
      },
      {
        $set: {
          status: TargetStatus.REPLIED,
          replyText: p.text,
          repliedAt: new Date(p.timestamp || Date.now()),
        },
      },
      { new: true },
    );
    if (!t) {
      this.logger.log(
        `[${p.deviceId}] incoming from ${p.fromNumber} — no greeting_sent target awaiting reply (tried ${candidates.join(',')})`,
      );
      return;
    }
    this.logger.log(
      `[${p.deviceId}] reply matched target ${t._id} (${t.phoneNumber}) — queuing actual message`,
    );

    await this.messages.log({
      deviceId: p.deviceId,
      campaignId: t.campaignId,
      targetId: t._id,
      direction: MessageDirection.IN,
      kind: MessageKind.REPLY,
      phoneNumber: p.fromNumber,
      text: p.text,
      waMessageId: p.messageId,
    });

    await this.campaigns.updateOne(
      { _id: t.campaignId },
      { $inc: { repliedCount: 1 } },
    );
    this.events.emit('campaign.target', {
      campaignId: t.campaignId.toString(),
      targetId: t._id.toString(),
      status: TargetStatus.REPLIED,
      replyText: p.text,
    });

    // Trigger the phase-2 send
    this.kickDevice(p.deviceId);
  }

  @OnEvent(WaEvents.STATUS)
  onStatus(p: WaStatusPayload): void {
    // Device reconnected — try to drain its queue
    if (p.status === DeviceStatus.CONNECTED) {
      this.kickDevice(p.deviceId);
    }
  }

  // ---------------------------------------------------------------------------
  // Worker
  // ---------------------------------------------------------------------------

  private kickDevice(deviceId: string): void {
    if (this.workers.has(deviceId)) return;
    const work = this.runDeviceLoop(deviceId).finally(() => {
      this.workers.delete(deviceId);
    });
    this.workers.set(deviceId, work);
  }

  private async runDeviceLoop(deviceId: string): Promise<void> {
    while (true) {
      if (!this.wa.isConnected(deviceId)) {
        // Sleep & exit — we'll be re-kicked by status:CONNECTED event
        return;
      }

      const settings = await this.settings.get();

      // Throttle: max-per-hour
      const sent = await this.messages.countRecentForDevice(deviceId, 60 * 60 * 1000);
      if (sent >= settings.maxPerHour) {
        this.logger.log(
          `[${deviceId}] hit maxPerHour=${settings.maxPerHour}, sleeping 60s`,
        );
        await sleep(60_000);
        continue;
      }

      // Phase 2 takes priority — actual message after reply.
      // Queued replies are processed one-at-a-time on this device, with a
      // randomized [min..max] gap between each actual send.
      const phase2 = await this.claimTarget(deviceId, TargetStatus.REPLIED, TargetStatus.ACTUAL_SENDING);
      if (phase2) {
        await this.sendActual(phase2);
        const wait = randomDelay(settings.minDelayMs, settings.maxDelayMs);
        this.logger.log(`[${deviceId}] actual sent — sleeping ${wait}ms before next send`);
        await sleep(wait);
        continue;
      }

      // Phase 1 — greeting. Same randomized [min..max] interval between contacts.
      const phase1 = await this.claimTarget(deviceId, TargetStatus.PENDING, TargetStatus.GREETING_SENDING);
      if (phase1) {
        await this.sendGreeting(phase1, settings.greetings);
        const wait = randomDelay(settings.minDelayMs, settings.maxDelayMs);
        this.logger.log(`[${deviceId}] greeting sent — sleeping ${wait}ms before next send`);
        await sleep(wait);
        continue;
      }

      // Nothing to do on this device right now
      return;
    }
  }

  private async claimTarget(
    deviceId: string,
    from: TargetStatus,
    to: TargetStatus,
  ): Promise<CampaignTargetDocument | null> {
    // Only claim if the parent campaign is currently RUNNING.
    // We use a two-step approach to avoid an expensive lookup join.
    const runningIds = await this.campaigns
      .find({ status: CampaignStatus.RUNNING })
      .select('_id')
      .lean();
    if (!runningIds.length) return null;

    return this.targets.findOneAndUpdate(
      {
        deviceId: new Types.ObjectId(deviceId),
        status: from,
        campaignId: { $in: runningIds.map((c) => c._id) },
      },
      { $set: { status: to } },
      { new: true, sort: { createdAt: 1 } },
    );
  }

  // ---------------------------------------------------------------------------
  // Phase 1 — greeting
  // ---------------------------------------------------------------------------

  private async sendGreeting(
    target: CampaignTargetDocument,
    greetings: string[],
  ): Promise<void> {
    const greeting = pickRandom(greetings && greetings.length ? greetings : ['Hi']);
    const deviceId = target.deviceId!.toString();
    try {
      const messageId = await this.wa.sendText(deviceId, target.phoneNumber, greeting);
      target.greetingText = greeting;
      target.greetingSentAt = new Date();
      target.greetingMessageId = messageId;
      target.status = TargetStatus.GREETING_SENT;
      target.lastError = undefined;
      await target.save();

      await this.messages.log({
        deviceId,
        campaignId: target.campaignId,
        targetId: target._id,
        direction: MessageDirection.OUT,
        kind: MessageKind.GREETING,
        phoneNumber: target.phoneNumber,
        text: greeting,
        waMessageId: messageId,
      });

      await this.campaigns.updateOne(
        { _id: target.campaignId },
        { $inc: { greetingSentCount: 1 } },
      );
      this.events.emit('campaign.target', {
        campaignId: target.campaignId.toString(),
        targetId: target._id.toString(),
        status: target.status,
        greetingText: greeting,
      });
      this.consecutiveFailures.set(deviceId, 0);
    } catch (e) {
      await this.handleSendFailure(target, TargetStatus.PENDING, e as Error);
    }
  }

  // ---------------------------------------------------------------------------
  // Phase 2 — actual message
  // ---------------------------------------------------------------------------

  private async sendActual(target: CampaignTargetDocument): Promise<void> {
    const deviceId = target.deviceId!.toString();
    const campaign = await this.campaigns.findById(target.campaignId).lean();
    if (!campaign) {
      target.status = TargetStatus.SKIPPED;
      target.lastError = 'campaign not found';
      await target.save();
      return;
    }

    const text = this.resolveActualText(campaign as any, target);
    const media = (campaign as any).media as Campaign['media'];

    try {
      let waMessageId: string | undefined;

      if (media && (campaign.mode === CampaignMode.COMMON_MESSAGE_MEDIA ||
                    campaign.mode === CampaignMode.INDIVIDUAL_MESSAGE)) {
        // Send the media (with caption = text if provided)
        waMessageId = await this.wa.sendMedia(deviceId, target.phoneNumber, {
          type: media.type,
          url: media.url,
          localPath: media.localPath,
          mimetype: media.mimetype,
          fileName: media.filename,
          caption: text || media.caption,
        });
        // For COMMON_MESSAGE_MEDIA the caption already carries the text.
        // For INDIVIDUAL_MESSAGE + media, we already sent text as caption.
      } else {
        if (!text) throw new Error('no message body to send');
        waMessageId = await this.wa.sendText(deviceId, target.phoneNumber, text);
      }

      target.actualMessageId = waMessageId;
      target.actualSentAt = new Date();
      target.status = TargetStatus.SENT;
      target.lastError = undefined;
      await target.save();

      this.logger.log(
        `[${deviceId}] actual message sent to ${target.phoneNumber} (target ${target._id})`,
      );

      await this.messages.log({
        deviceId,
        campaignId: target.campaignId,
        targetId: target._id,
        direction: MessageDirection.OUT,
        kind: MessageKind.ACTUAL,
        phoneNumber: target.phoneNumber,
        text,
        mediaUrl: media?.url,
        mediaType: media?.type,
        waMessageId,
      });

      await this.campaigns.updateOne(
        { _id: target.campaignId },
        { $inc: { actualSentCount: 1 } },
      );
      this.events.emit('campaign.target', {
        campaignId: target.campaignId.toString(),
        targetId: target._id.toString(),
        status: target.status,
      });
      this.consecutiveFailures.set(deviceId, 0);

      // Check if campaign is now complete
      await this.maybeCompleteCampaign(target.campaignId);
    } catch (e) {
      await this.handleSendFailure(target, TargetStatus.REPLIED, e as Error);
    }
  }

  private resolveActualText(
    campaign: Campaign,
    target: CampaignTargetDocument,
  ): string | undefined {
    switch (campaign.mode) {
      case CampaignMode.COMMON_MESSAGE:
      case CampaignMode.COMMON_MESSAGE_MEDIA:
        return campaign.commonMessage?.trim() || undefined;
      case CampaignMode.INDIVIDUAL_MESSAGE:
        return (target.message?.trim() || campaign.commonMessage?.trim()) || undefined;
    }
  }

  // ---------------------------------------------------------------------------
  // Failure & completion
  // ---------------------------------------------------------------------------

  private async handleSendFailure(
    target: CampaignTargetDocument,
    revertTo: TargetStatus,
    err: Error,
  ): Promise<void> {
    const deviceId = target.deviceId?.toString() || 'unknown';
    const reason = err?.message ?? 'unknown error';
    this.logger.warn(`[${deviceId}] send failed for ${target.phoneNumber}: ${reason}`);

    target.retries = (target.retries ?? 0) + 1;
    target.lastError = reason;

    if (target.retries >= MAX_RETRIES) {
      target.status = TargetStatus.FAILED;
      await target.save();
      await this.messages.log({
        deviceId,
        campaignId: target.campaignId,
        targetId: target._id,
        direction: MessageDirection.OUT,
        kind: revertTo === TargetStatus.PENDING ? MessageKind.GREETING : MessageKind.ACTUAL,
        phoneNumber: target.phoneNumber,
        error: reason,
      });
      await this.campaigns.updateOne(
        { _id: target.campaignId },
        { $inc: { failedCount: 1 } },
      );
      this.events.emit('campaign.target', {
        campaignId: target.campaignId.toString(),
        targetId: target._id.toString(),
        status: target.status,
        error: reason,
      });
    } else {
      target.status = revertTo;
      await target.save();
    }

    const fails = (this.consecutiveFailures.get(deviceId) ?? 0) + 1;
    this.consecutiveFailures.set(deviceId, fails);
    if (fails >= FAILURE_THRESHOLD_TO_PAUSE) {
      this.logger.error(
        `[${deviceId}] ${fails} consecutive failures — pausing affected campaigns`,
      );
      const campaign = await this.campaigns.findById(target.campaignId);
      if (campaign && campaign.status === CampaignStatus.RUNNING) {
        campaign.status = CampaignStatus.PAUSED;
        await campaign.save();
        this.events.emit('campaign.progress', {
          campaignId: campaign._id.toString(),
          status: campaign.status,
          reason: `auto-paused after ${fails} consecutive failures on device ${deviceId}`,
        });
      }
      this.consecutiveFailures.set(deviceId, 0);
    }
  }

  private async maybeCompleteCampaign(campaignId: Types.ObjectId): Promise<void> {
    const remaining = await this.targets.countDocuments({
      campaignId,
      status: {
        $in: [
          TargetStatus.PENDING,
          TargetStatus.GREETING_SENDING,
          TargetStatus.GREETING_SENT,
          TargetStatus.REPLIED,
          TargetStatus.ACTUAL_SENDING,
        ],
      },
    });
    if (remaining === 0) {
      await this.campaigns.updateOne(
        { _id: campaignId, status: CampaignStatus.RUNNING },
        { $set: { status: CampaignStatus.COMPLETED, completedAt: new Date() } },
      );
      this.events.emit('campaign.progress', {
        campaignId: campaignId.toString(),
        status: CampaignStatus.COMPLETED,
      });
    }
  }
}
