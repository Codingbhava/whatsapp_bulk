import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CampaignDocument = HydratedDocument<Campaign>;

export enum CampaignMode {
  /** Same text for everyone, no media */
  COMMON_MESSAGE = 'common_message',
  /** Same text + same media for everyone */
  COMMON_MESSAGE_MEDIA = 'common_message_media',
  /** Per-row message column; optional common media for everyone */
  INDIVIDUAL_MESSAGE = 'individual_message',
}

export enum CampaignStatus {
  DRAFT = 'draft',
  RUNNING = 'running',
  PAUSED = 'paused',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export type CampaignMedia = {
  type: 'image' | 'video' | 'document' | 'audio';
  source: 'url' | 'upload';
  url?: string;
  filename?: string;
  localPath?: string;
  mimetype?: string;
  caption?: string;
};

@Schema({ timestamps: true, collection: 'campaigns' })
export class Campaign {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ required: true, enum: Object.values(CampaignMode) })
  mode: CampaignMode;

  @Prop({
    type: String,
    enum: Object.values(CampaignStatus),
    default: CampaignStatus.DRAFT,
    index: true,
  })
  status: CampaignStatus;

  /** Devices used to send messages. Targets are distributed round-robin. */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Device' }], default: [] })
  deviceIds: Types.ObjectId[];

  /** For COMMON_MESSAGE and COMMON_MESSAGE_MEDIA — the message body */
  @Prop()
  commonMessage?: string;

  @Prop({ type: Object })
  media?: CampaignMedia;

  /** Snapshot of pacing values at run-start so resumed runs are deterministic. */
  @Prop({ default: 15000 })
  sendIntervalMs: number;

  @Prop({ default: 5000 })
  jitterMs: number;

  @Prop({ default: 30000 })
  minDelayMs: number;

  @Prop({ default: 45000 })
  maxDelayMs: number;

  @Prop({ default: 80 })
  maxPerHour: number;

  @Prop()
  startedAt?: Date;

  @Prop()
  completedAt?: Date;

  // Aggregated counters (updated by runner — best-effort, may lag)
  @Prop({ default: 0 })
  totalTargets: number;

  @Prop({ default: 0 })
  greetingSentCount: number;

  @Prop({ default: 0 })
  repliedCount: number;

  @Prop({ default: 0 })
  actualSentCount: number;

  @Prop({ default: 0 })
  failedCount: number;
}

export const CampaignSchema = SchemaFactory.createForClass(Campaign);
