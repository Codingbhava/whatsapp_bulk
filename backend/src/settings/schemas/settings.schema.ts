import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SettingsDocument = HydratedDocument<Settings>;

@Schema({ timestamps: true, collection: 'settings' })
export class Settings {
  /**
   * Single-document settings — identified by key='global'.
   */
  @Prop({ required: true, unique: true, default: 'global' })
  key: string;

  /** Base wait between sends per device (ms) — legacy, replaced by min/max range */
  @Prop({ default: 15000 })
  sendIntervalMs: number;

  /** +/- random jitter applied to interval (ms) — legacy, replaced by min/max range */
  @Prop({ default: 5000 })
  jitterMs: number;

  /** Minimum delay between sends per device (ms). Randomized per send. */
  @Prop({ default: 30000 })
  minDelayMs: number;

  /** Maximum delay between sends per device (ms). Randomized per send. */
  @Prop({ default: 45000 })
  maxDelayMs: number;

  /** Max messages a single device should send in any rolling 60-min window */
  @Prop({ default: 80 })
  maxPerHour: number;

  /** Greeting strings rotated as phase-1 message */
  @Prop({ type: [String], default: ['Hi', 'Hello', 'Hey', 'Hi there'] })
  greetings: string[];

  /**
   * If a contact never replies to the greeting, wait forever (default).
   * If set > 0, after this many minutes the runner may auto-cancel the target.
   */
  @Prop({ default: 0 })
  noReplyTimeoutMinutes: number;
}

export const SettingsSchema = SchemaFactory.createForClass(Settings);
