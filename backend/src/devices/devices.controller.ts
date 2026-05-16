import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DevicesService } from './devices.service';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { WhatsappService } from '../whatsapp/whatsapp.service';

@UseGuards(AuthGuard('jwt'))
@Controller('devices')
export class DevicesController {
  constructor(
    private readonly devices: DevicesService,
    private readonly wa: WhatsappService,
  ) {}

  @Post()
  async create(@Body() dto: CreateDeviceDto) {
    const device = await this.devices.create(dto);
    return device;
  }

  @Get()
  async list() {
    return this.devices.list();
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return this.devices.getById(id);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateDeviceDto) {
    return this.devices.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.wa.logoutAndStop(id).catch(() => undefined);
    return this.devices.remove(id);
  }

  /** Start (or restart) a Baileys session: emits QR via socket, then status updates */
  @Post(':id/connect')
  async connect(@Param('id') id: string) {
    return this.wa.startSession(id);
  }

  /** Disconnect without removing credentials */
  @Post(':id/disconnect')
  async disconnect(@Param('id') id: string) {
    return this.wa.stopSession(id);
  }

  /** Logout — wipes Baileys auth state for this device */
  @Post(':id/logout')
  async logout(@Param('id') id: string) {
    return this.wa.logoutAndStop(id);
  }

  /** Latest QR (returned synchronously if present) */
  @Get(':id/qr')
  async qr(@Param('id') id: string) {
    const dev = await this.devices.getById(id);
    return { qr: dev.qr ?? null, status: dev.status };
  }
}
