import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CampaignsService } from './campaigns.service';
import {
  AddTargetDto,
  AddTargetsBulkDto,
  CreateCampaignDto,
  UpdateCampaignDto,
  UpdateTargetDto,
} from './dto/create-campaign.dto';
import { TargetStatus } from './schemas/target.schema';

@UseGuards(AuthGuard('jwt'))
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly svc: CampaignsService) {}

  @Post()
  create(@Body() dto: CreateCampaignDto) {
    return this.svc.create(dto);
  }

  @Get()
  list() {
    return this.svc.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.svc.get(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCampaignDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.svc.remove(id);
  }

  // -- targets -----------------------------------------------------------------

  @Get(':id/targets')
  listTargets(
    @Param('id') id: string,
    @Query('status') status?: TargetStatus,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
    @Query('q') q?: string,
  ) {
    return this.svc.listTargets(id, {
      status,
      q,
      limit: limit ? Number(limit) : undefined,
      skip: skip ? Number(skip) : undefined,
    });
  }

  @Post(':id/targets')
  addTarget(@Param('id') id: string, @Body() dto: AddTargetDto) {
    return this.svc.addTarget(id, dto);
  }

  @Post(':id/targets/bulk')
  addBulk(@Param('id') id: string, @Body() dto: AddTargetsBulkDto) {
    return this.svc.addTargetsBulk(id, dto);
  }

  @Patch(':id/targets/:targetId')
  updateTarget(
    @Param('id') id: string,
    @Param('targetId') targetId: string,
    @Body() dto: UpdateTargetDto,
  ) {
    return this.svc.updateTarget(id, targetId, dto);
  }

  @Delete(':id/targets/:targetId')
  removeTarget(@Param('id') id: string, @Param('targetId') targetId: string) {
    return this.svc.removeTarget(id, targetId);
  }

  // -- lifecycle ---------------------------------------------------------------

  @Post(':id/start')
  start(@Param('id') id: string) {
    return this.svc.start(id);
  }

  @Post(':id/pause')
  pause(@Param('id') id: string) {
    return this.svc.pause(id);
  }

  @Post(':id/resume')
  resume(@Param('id') id: string) {
    return this.svc.resume(id);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.svc.cancel(id);
  }

  @Get(':id/stats')
  stats(@Param('id') id: string) {
    return this.svc.stats(id);
  }
}
