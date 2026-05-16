import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CampaignTargetDocument = HydratedDocument<CampaignTarget>;

export enum TargetStatus {
  PENDING = 'pending',
  GREETING_SENDING = 'greeting_sending',
  GREETING_SENT = 'greeting_sent',
  REPLIED = 'replied',
  ACTUAL_SENDING = 'actual_sending',
  SENT = 'sent',
  FAILED = 'failed',
  SKIPPED = 'skipped',
}

@Schema({ timestamps: true, collection: 'campaign_targets' })
export class CampaignTarget {
  @Prop({ type: Types.ObjectId, ref: 'Campaign', required: true, index: true })
  campaignId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Device', index: true })
  deviceId?: Types.ObjectId;

  /** Normalized digits only */
  @Prop({ required: true, index: true })
  phoneNumber: string;

  @Prop()
  name?: string;

  /** Optional per-row message body (used in INDIVIDUAL_MESSAGE mode) */
  @Prop()
  message?: string;

  @Prop({
    type: String,
    enum: Object.values(TargetStatus),
    default: TargetStatus.PENDING,
    index: true,
  })
  status: TargetStatus;

  // Phase 1 — greeting
  @Prop()
  greetingText?: string;

  @Prop()
  greetingSentAt?: Date;

  @Prop()
  greetingMessageId?: string;

  // Phase 2 — reply
  @Prop()
  replyText?: string;

  @Prop()
  repliedAt?: Date;

  // Phase 3 — actual
  @Prop()
  actualSentAt?: Date;

  @Prop()
  actualMessageId?: string;

  @Prop({ default: 0 })
  retries: number;

  @Prop()
  lastError?: string;

  /** Extra columns ingested from Excel that we don't map to known fields */
  @Prop({ type: Object })
  extra?: Record<string, any>;
}

export const CampaignTargetSchema = SchemaFactory.createForClass(CampaignTarget);
CampaignTargetSchema.index({ campaignId: 1, status: 1 });
CampaignTargetSchema.index({ campaignId: 1, phoneNumber: 1 }, { unique: true });
CampaignTargetSchema.index({ deviceId: 1, status: 1 });
