import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { Device, DeviceDocument, DeviceStatus } from './schemas/device.schema';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { normalizePhone } from '../common/utils/phone';

@Injectable()
export class DevicesService {
  constructor(
    @InjectModel(Device.name) private readonly model: Model<DeviceDocument>,
  ) {}

  async create(dto: CreateDeviceDto): Promise<DeviceDocument> {
    const phone = normalizePhone(dto.phoneNumber);
    if (!phone) throw new BadRequestException('Invalid phone number');
    return this.model.create({
      name: dto.name.trim(),
      phoneNumber: phone,
      description: dto.description?.trim(),
      status: DeviceStatus.DISCONNECTED,
    });
  }

  async list(): Promise<DeviceDocument[]> {
    return this.model.find().sort({ createdAt: -1 }).exec();
  }

  async getById(id: string): Promise<DeviceDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('Device not found');
    const dev = await this.model.findById(id).exec();
    if (!dev) throw new NotFoundException('Device not found');
    return dev;
  }

  async update(id: string, dto: UpdateDeviceDto): Promise<DeviceDocument> {
    const dev = await this.getById(id);
    if (dto.name !== undefined) dev.name = dto.name.trim();
    if (dto.description !== undefined) dev.description = dto.description.trim();
    if (dto.autoConnect !== undefined) dev.autoConnect = dto.autoConnect;
    await dev.save();
    return dev;
  }

  async remove(id: string): Promise<{ ok: true }> {
    const dev = await this.getById(id);
    await dev.deleteOne();
    return { ok: true };
  }

  async setStatus(
    id: string,
    patch: Partial<Pick<Device, 'status' | 'qr' | 'waNumber' | 'waName' | 'lastError' | 'lastConnectedAt' | 'lastDisconnectedAt'>>,
  ): Promise<DeviceDocument | null> {
    if (!isValidObjectId(id)) return null;
    return this.model
      .findByIdAndUpdate(new Types.ObjectId(id), { $set: patch }, { new: true })
      .exec();
  }

  async listAutoConnect(): Promise<DeviceDocument[]> {
    return this.model.find({ autoConnect: true }).exec();
  }
}
