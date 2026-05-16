import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { MessagesService } from './messages.service';
import { MessageDirection, MessageKind } from './schemas/message-log.schema';

@UseGuards(AuthGuard('jwt'))
@Controller('messages')
export class MessagesController {
  constructor(private readonly svc: MessagesService) {}

  @Get()
  async list(
    @Query('deviceId') deviceId?: string,
    @Query('campaignId') campaignId?: string,
    @Query('targetId') targetId?: string,
    @Query('kind') kind?: MessageKind,
    @Query('direction') direction?: MessageDirection,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
  ) {
    return this.svc.list({
      deviceId,
      campaignId,
      targetId,
      kind,
      direction,
      limit: limit ? Number(limit) : undefined,
      skip: skip ? Number(skip) : undefined,
    });
  }
}
