import {
  BadRequestException,
  Injectable,
  NotFoundException,
  forwardRef,
  Inject,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';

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
import {
  AddTargetDto,
  AddTargetsBulkDto,
  CreateCampaignDto,
  UpdateCampaignDto,
  UpdateTargetDto,
} from './dto/create-campaign.dto';
import { normalizePhone } from '../common/utils/phone';
import { SettingsService } from '../settings/settings.service';
import { CampaignRunnerService } from './campaign-runner.service';

@Injectable()
export class CampaignsService {
  constructor(
    @InjectModel(Campaign.name)
    private readonly campaigns: Model<CampaignDocument>,
    @InjectModel(CampaignTarget.name)
    private readonly targets: Model<CampaignTargetDocument>,
    private readonly settings: SettingsService,
    @Inject(forwardRef(() => CampaignRunnerService))
    private readonly runner: CampaignRunnerService,
    private readonly events: EventEmitter2,
  ) {}

  // ---------- CRUD ----------

  async create(dto: CreateCampaignDto): Promise<CampaignDocument> {
    this.validateModeConfig(dto.mode, dto.commonMessage, dto.media);
    const s = await this.settings.get();
    const c = await this.campaigns.create({
      name: dto.name.trim(),
      description: dto.description?.trim(),
      mode: dto.mode,
      deviceIds: dto.deviceIds.map((id) => new Types.ObjectId(id)),
      commonMessage: dto.commonMessage,
      media: dto.media,
      sendIntervalMs: s.sendIntervalMs,
      jitterMs: s.jitterMs,
      minDelayMs: s.minDelayMs,
      maxDelayMs: s.maxDelayMs,
      maxPerHour: s.maxPerHour,
      status: CampaignStatus.DRAFT,
    });
    return c;
  }

  async list(): Promise<CampaignDocument[]> {
    return this.campaigns.find().sort({ createdAt: -1 }).exec();
  }

  async get(id: string): Promise<CampaignDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('Campaign not found');
    const c = await this.campaigns.findById(id).exec();
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  async update(id: string, dto: UpdateCampaignDto): Promise<CampaignDocument> {
    const c = await this.get(id);
    if (c.status === CampaignStatus.RUNNING) {
      throw new BadRequestException('Pause the campaign before editing');
    }
    if (dto.name !== undefined) c.name = dto.name.trim();
    if (dto.description !== undefined) c.description = dto.description.trim();
    if (dto.commonMessage !== undefined) c.commonMessage = dto.commonMessage;
    if (dto.media !== undefined) c.media = dto.media;
    if (dto.deviceIds !== undefined)
      c.deviceIds = dto.deviceIds.map((x) => new Types.ObjectId(x));
    this.validateModeConfig(c.mode, c.commonMessage, c.media);
    await c.save();
    return c;
  }

  async remove(id: string): Promise<{ ok: true }> {
    const c = await this.get(id);
    if (c.status === CampaignStatus.RUNNING) {
      throw new BadRequestException('Pause the campaign before deleting');
    }
    await this.targets.deleteMany({ campaignId: c._id }).exec();
    await c.deleteOne();
    return { ok: true };
  }

  // ---------- Targets ----------

  async listTargets(
    campaignId: string,
    opts: { status?: TargetStatus; limit?: number; skip?: number; q?: string } = {},
  ) {
    await this.get(campaignId);
    const where: any = { campaignId: new Types.ObjectId(campaignId) };
    if (opts.status) where.status = opts.status;
    if (opts.q) where.$or = [
      { phoneNumber: { $regex: opts.q, $options: 'i' } },
      { name: { $regex: opts.q, $options: 'i' } },
    ];
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 500);
    const skip = Math.max(opts.skip ?? 0, 0);
    const [items, total] = await Promise.all([
      this.targets.find(where).sort({ createdAt: 1 }).skip(skip).limit(limit).exec(),
      this.targets.countDocuments(where),
    ]);
    return { total, items };
  }

  async getTarget(campaignId: string, targetId: string) {
    if (!isValidObjectId(targetId)) throw new NotFoundException('Target not found');
    const t = await this.targets
      .findOne({ _id: targetId, campaignId: new Types.ObjectId(campaignId) })
      .exec();
    if (!t) throw new NotFoundException('Target not found');
    return t;
  }

  async addTarget(campaignId: string, dto: AddTargetDto): Promise<CampaignTargetDocument> {
    const c = await this.get(campaignId);
    const phone = normalizePhone(dto.phoneNumber);
    if (!phone) throw new BadRequestException('Invalid phone number');
    if (c.mode === CampaignMode.INDIVIDUAL_MESSAGE && !dto.message?.trim()) {
      throw new BadRequestException(
        'Individual-message campaigns require a message per row',
      );
    }
    try {
      const t = await this.targets.create({
        campaignId: c._id,
        phoneNumber: phone,
        name: dto.name?.trim(),
        message: dto.message?.trim(),
        extra: dto.extra,
        status: TargetStatus.PENDING,
      });
      await this.recountAndSave(c._id);
      return t;
    } catch (e: any) {
      if (e?.code === 11000) {
        throw new BadRequestException('This phone number is already in the campaign');
      }
      throw e;
    }
  }

  async addTargetsBulk(
    campaignId: string,
    dto: AddTargetsBulkDto,
  ): Promise<{ inserted: number; duplicates: number; invalid: number }> {
    const c = await this.get(campaignId);
    const needsMessage = c.mode === CampaignMode.INDIVIDUAL_MESSAGE;

    const docs: Partial<CampaignTarget>[] = [];
    let invalid = 0;
    for (const row of dto.rows) {
      const phone = normalizePhone(row.phoneNumber);
      if (!phone) {
        invalid++;
        continue;
      }
      if (needsMessage && !row.message?.trim()) {
        invalid++;
        continue;
      }
      docs.push({
        campaignId: c._id,
        phoneNumber: phone,
        name: row.name?.trim(),
        message: row.message?.trim(),
        extra: row.extra,
        status: TargetStatus.PENDING,
      });
    }

    let inserted = 0;
    let duplicates = 0;
    if (docs.length) {
      try {
        const res = await this.targets.insertMany(docs, { ordered: false });
        inserted = res.length;
      } catch (e: any) {
        // partial success — count via writeErrors
        if (e?.insertedDocs) inserted = e.insertedDocs.length;
        if (e?.writeErrors) {
          duplicates = e.writeErrors.filter((w: any) => w?.err?.code === 11000).length;
        }
      }
    }

    await this.recountAndSave(c._id);
    return { inserted, duplicates, invalid };
  }

  async updateTarget(
    campaignId: string,
    targetId: string,
    dto: UpdateTargetDto,
  ): Promise<CampaignTargetDocument> {
    const t = await this.getTarget(campaignId, targetId);
    if (
      t.status !== TargetStatus.PENDING &&
      t.status !== TargetStatus.FAILED &&
      t.status !== TargetStatus.SKIPPED
    ) {
      throw new BadRequestException('Only pending/failed targets can be edited');
    }
    if (dto.name !== undefined) t.name = dto.name.trim();
    if (dto.message !== undefined) t.message = dto.message.trim();
    await t.save();
    return t;
  }

  async removeTarget(campaignId: string, targetId: string) {
    const t = await this.getTarget(campaignId, targetId);
    await t.deleteOne();
    await this.recountAndSave(new Types.ObjectId(campaignId));
    return { ok: true };
  }

  // ---------- Lifecycle ----------

  async start(id: string) {
    const c = await this.get(id);
    if (!c.deviceIds.length)
      throw new BadRequestException('Assign at least one device');

    const pending = await this.targets.countDocuments({ campaignId: c._id });
    if (!pending) throw new BadRequestException('Campaign has no targets');

    // refresh pacing from current global settings
    const s = await this.settings.get();
    c.sendIntervalMs = s.sendIntervalMs;
    c.jitterMs = s.jitterMs;
    c.minDelayMs = s.minDelayMs;
    c.maxDelayMs = s.maxDelayMs;
    c.maxPerHour = s.maxPerHour;

    if (!c.startedAt) c.startedAt = new Date();
    c.status = CampaignStatus.RUNNING;
    await c.save();
    await this.assignDevicesRoundRobin(c._id, c.deviceIds);

    this.runner.kick(c._id.toString());
    this.events.emit('campaign.progress', {
      campaignId: c._id.toString(),
      status: c.status,
    });
    return c;
  }

  async pause(id: string) {
    const c = await this.get(id);
    if (c.status !== CampaignStatus.RUNNING && c.status !== CampaignStatus.DRAFT) {
      return c;
    }
    c.status = CampaignStatus.PAUSED;
    await c.save();
    this.events.emit('campaign.progress', { campaignId: id, status: c.status });
    return c;
  }

  async resume(id: string) {
    const c = await this.get(id);
    if (c.status === CampaignStatus.RUNNING) return c;
    c.status = CampaignStatus.RUNNING;
    await c.save();
    this.runner.kick(id);
    this.events.emit('campaign.progress', { campaignId: id, status: c.status });
    return c;
  }

  async cancel(id: string) {
    const c = await this.get(id);
    c.status = CampaignStatus.CANCELLED;
    c.completedAt = new Date();
    await c.save();
    this.events.emit('campaign.progress', { campaignId: id, status: c.status });
    return c;
  }

  async stats(id: string) {
    const c = await this.get(id);
    const agg = await this.targets.aggregate([
      { $match: { campaignId: c._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const counts: Record<string, number> = Object.values(TargetStatus).reduce(
      (acc, s) => ((acc[s] = 0), acc),
      {} as Record<string, number>,
    );
    let total = 0;
    for (const row of agg) {
      counts[row._id] = row.count;
      total += row.count;
    }
    return { campaignId: id, status: c.status, total, counts };
  }

  // ---------- Internal ----------

  private validateModeConfig(
    mode: CampaignMode,
    commonMessage?: string,
    media?: any,
  ): void {
    if (mode === CampaignMode.COMMON_MESSAGE && !commonMessage?.trim()) {
      throw new BadRequestException('commonMessage is required for COMMON_MESSAGE mode');
    }
    if (mode === CampaignMode.COMMON_MESSAGE_MEDIA) {
      if (!commonMessage?.trim()) {
        throw new BadRequestException(
          'commonMessage is required for COMMON_MESSAGE_MEDIA mode',
        );
      }
      if (!media || (!media.url && !media.localPath && !media.filename)) {
        throw new BadRequestException(
          'media (url or upload) is required for COMMON_MESSAGE_MEDIA mode',
        );
      }
    }
    if (mode === CampaignMode.INDIVIDUAL_MESSAGE && commonMessage?.trim()) {
      // allow it as an optional fallback, but don't require
    }
  }

  private async recountAndSave(campaignId: Types.ObjectId): Promise<void> {
    const total = await this.targets.countDocuments({ campaignId });
    await this.campaigns.updateOne(
      { _id: campaignId },
      { $set: { totalTargets: total } },
    );
  }

  /**
   * Assign deviceIds round-robin to every target that doesn't have one yet.
   * Existing assignments are preserved so resumes are stable.
   */
  private async assignDevicesRoundRobin(
    campaignId: Types.ObjectId,
    deviceIds: Types.ObjectId[],
  ): Promise<void> {
    if (!deviceIds.length) return;
    const unassigned = await this.targets
      .find({ campaignId, deviceId: { $in: [null, undefined] } })
      .select('_id')
      .lean();
    let i = 0;
    for (const row of unassigned) {
      const device = deviceIds[i % deviceIds.length];
      await this.targets.updateOne(
        { _id: row._id },
        { $set: { deviceId: device } },
      );
      i++;
    }
  }
}
