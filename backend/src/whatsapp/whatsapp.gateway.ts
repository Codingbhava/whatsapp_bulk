import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ConfigService } from '@nestjs/config';
import { WaEvents, WaIncomingPayload, WaStatusPayload } from './whatsapp.events';

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: false,
  },
  path: '/socket.io',
})
export class WhatsappGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(WhatsappGateway.name);

  constructor(private readonly config: ConfigService) {}

  handleConnection(client: Socket): void {
    this.logger.log(`client connected ${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`client disconnected ${client.id}`);
  }

  @SubscribeMessage('subscribe:device')
  onSubscribeDevice(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { deviceId: string },
  ) {
    if (!data?.deviceId) return { ok: false };
    client.join(`device:${data.deviceId}`);
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe:device')
  onUnsubscribeDevice(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { deviceId: string },
  ) {
    if (!data?.deviceId) return { ok: false };
    client.leave(`device:${data.deviceId}`);
    return { ok: true };
  }

  @SubscribeMessage('subscribe:campaign')
  onSubscribeCampaign(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { campaignId: string },
  ) {
    if (!data?.campaignId) return { ok: false };
    client.join(`campaign:${data.campaignId}`);
    return { ok: true };
  }

  // -- bridge EventEmitter2 -> socket.io rooms --------------------------------

  @OnEvent(WaEvents.STATUS)
  emitStatus(p: WaStatusPayload) {
    this.server.to(`device:${p.deviceId}`).emit('device:status', p);
    this.server.emit('device:status', p); // global feed
  }

  @OnEvent(WaEvents.QR)
  emitQR(p: { deviceId: string; qr: string }) {
    this.server.to(`device:${p.deviceId}`).emit('device:qr', p);
  }

  @OnEvent(WaEvents.INCOMING)
  emitIncoming(p: WaIncomingPayload) {
    this.server.to(`device:${p.deviceId}`).emit('device:incoming', p);
  }

  @OnEvent('campaign.progress')
  emitCampaignProgress(p: any) {
    if (!p?.campaignId) return;
    this.server.to(`campaign:${p.campaignId}`).emit('campaign:progress', p);
    this.server.emit('campaign:progress', p);
  }

  @OnEvent('campaign.target')
  emitCampaignTarget(p: any) {
    if (!p?.campaignId) return;
    this.server.to(`campaign:${p.campaignId}`).emit('campaign:target', p);
  }
}
