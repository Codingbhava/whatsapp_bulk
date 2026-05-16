import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DeviceDocument = HydratedDocument<Device>;

export enum DeviceStatus {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  QR = 'qr',
  CONNECTED = 'connected',
  LOGGED_OUT = 'logged_out',
  ERROR = 'error',
}

@Schema({ timestamps: true, collection: 'devices' })
export class Device {
  @Prop({ required: true, trim: true })
  name: string;

  /** Stored as normalized digits */
  @Prop({ required: true, trim: true })
  phoneNumber: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({
    type: String,
    enum: Object.values(DeviceStatus),
    default: DeviceStatus.DISCONNECTED,
    index: true,
  })
  status: DeviceStatus;

  /** Latest QR (data URL) when status === QR */
  @Prop()
  qr?: string;

  /** Phone number reported by WA after pairing */
  @Prop()
  waNumber?: string;

  /** Display name reported by WA */
  @Prop()
  waName?: string;

  @Prop()
  lastConnectedAt?: Date;

  @Prop()
  lastDisconnectedAt?: Date;

  @Prop()
  lastError?: string;

  /** Whether the device should auto-reconnect on backend startup */
  @Prop({ default: true })
  autoConnect: boolean;
}

export const DeviceSchema = SchemaFactory.createForClass(Device);
