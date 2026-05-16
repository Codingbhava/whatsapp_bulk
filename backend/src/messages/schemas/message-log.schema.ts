import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MessageLogDocument = HydratedDocument<MessageLog>;

export enum MessageDirection {
  OUT = 'out',
  IN = 'in',
}

export enum MessageKind {
  GREETING = 'greeting',
  REPLY = 'reply',
  ACTUAL = 'actual',
  OTHER = 'other',
}

@Schema({ timestamps: true, collection: 'message_logs' })
export class MessageLog {
  @Prop({ type: Types.ObjectId, ref: 'Device', index: true })
  deviceId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Campaign', index: true })
  campaignId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'CampaignTarget', index: true })
  targetId?: Types.ObjectId;

  @Prop({ required: true, enum: Object.values(MessageDirection) })
  direction: MessageDirection;

  @Prop({ required: true, enum: Object.values(MessageKind), default: MessageKind.OTHER })
  kind: MessageKind;

  @Prop()
  phoneNumber?: string;

  @Prop()
  text?: string;

  @Prop()
  mediaUrl?: string;

  @Prop()
  mediaType?: string;

  /** Baileys message id (key.id) */
  @Prop()
  waMessageId?: string;

  @Prop()
  error?: string;

  @Prop({ default: () => new Date() })
  sentAt?: Date;
}

export const MessageLogSchema = SchemaFactory.createForClass(MessageLog);
MessageLogSchema.index({ campaignId: 1, sentAt: -1 });
MessageLogSchema.index({ deviceId: 1, sentAt: -1 });
