import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Settings, SettingsDocument } from './schemas/settings.schema';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@Injectable()
export class SettingsService implements OnModuleInit {
  constructor(
    @InjectModel(Settings.name) private readonly model: Model<SettingsDocument>,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensure();
  }

  private async ensure(): Promise<SettingsDocument> {
    let s = await this.model.findOne({ key: 'global' });
    if (!s) {
      s = await this.model.create({
        key: 'global',
        sendIntervalMs: Number(this.config.get('DEFAULT_SEND_INTERVAL_MS', 15000)),
        jitterMs: Number(this.config.get('DEFAULT_SEND_JITTER_MS', 5000)),
        minDelayMs: Number(this.config.get('DEFAULT_MIN_DELAY_MS', 30000)),
        maxDelayMs: Number(this.config.get('DEFAULT_MAX_DELAY_MS', 45000)),
        maxPerHour: Number(this.config.get('DEFAULT_MAX_PER_HOUR', 80)),
        greetings: ['Hi', 'Hello', 'Hey', 'Hi there'],
        noReplyTimeoutMinutes: 0,
      });
    } else {
      // Backfill new fields for existing docs created before the range model
      const patch: Partial<Settings> = {};
      if (s.minDelayMs == null) patch.minDelayMs = 30000;
      if (s.maxDelayMs == null) patch.maxDelayMs = 45000;
      if (Object.keys(patch).length) {
        s = (await this.model.findOneAndUpdate(
          { key: 'global' },
          { $set: patch },
          { new: true },
        ))!;
      }
    }
    return s;
  }

  async get(): Promise<SettingsDocument> {
    return this.ensure();
  }

  async update(dto: UpdateSettingsDto): Promise<SettingsDocument> {
    const current = await this.ensure();
    const nextMin = dto.minDelayMs ?? current.minDelayMs;
    const nextMax = dto.maxDelayMs ?? current.maxDelayMs;
    if (nextMin > nextMax) {
      throw new BadRequestException('minDelayMs must be <= maxDelayMs');
    }
    const updated = await this.model.findOneAndUpdate(
      { key: 'global' },
      { $set: dto },
      { new: true },
    );
    return updated!;
  }
}
