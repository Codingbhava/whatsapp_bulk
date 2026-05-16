import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  MessageDirection,
  MessageKind,
  MessageLog,
  MessageLogDocument,
} from './schemas/message-log.schema';

export type LogInput = {
  deviceId?: string | Types.ObjectId;
  campaignId?: string | Types.ObjectId;
  targetId?: string | Types.ObjectId;
  direction: MessageDirection;
  kind: MessageKind;
  phoneNumber?: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: string;
  waMessageId?: string;
  error?: string;
};

const toOid = (v?: string | Types.ObjectId) =>
  v ? (typeof v === 'string' ? new Types.ObjectId(v) : v) : undefined;

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(MessageLog.name) private readonly model: Model<MessageLogDocument>,
  ) {}

  log(input: LogInput): Promise<MessageLogDocument> {
    return this.model.create({
      deviceId: toOid(input.deviceId),
      campaignId: toOid(input.campaignId),
      targetId: toOid(input.targetId),
      direction: input.direction,
      kind: input.kind,
      phoneNumber: input.phoneNumber,
      text: input.text,
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      waMessageId: input.waMessageId,
      error: input.error,
      sentAt: new Date(),
    });
  }

  async list(filter: {
    deviceId?: string;
    campaignId?: string;
    targetId?: string;
    kind?: MessageKind;
    direction?: MessageDirection;
    limit?: number;
    skip?: number;
  }): Promise<{ total: number; items: MessageLogDocument[] }> {
    const where: FilterQuery<MessageLogDocument> = {};
    if (filter.deviceId) where.deviceId = new Types.ObjectId(filter.deviceId);
    if (filter.campaignId) where.campaignId = new Types.ObjectId(filter.campaignId);
    if (filter.targetId) where.targetId = new Types.ObjectId(filter.targetId);
    if (filter.kind) where.kind = filter.kind;
    if (filter.direction) where.direction = filter.direction;

    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 500);
    const skip = Math.max(filter.skip ?? 0, 0);

    const [items, total] = await Promise.all([
      this.model.find(where).sort({ sentAt: -1 }).skip(skip).limit(limit).exec(),
      this.model.countDocuments(where),
    ]);
    return { total, items };
  }

  /** Count outgoing messages from a device in the last `ms` milliseconds. */
  async countRecentForDevice(deviceId: string, ms: number): Promise<number> {
    return this.model.countDocuments({
      deviceId: new Types.ObjectId(deviceId),
      direction: MessageDirection.OUT,
      sentAt: { $gte: new Date(Date.now() - ms) },
    });
  }
}
