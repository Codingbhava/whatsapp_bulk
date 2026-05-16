import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { MessagesModule } from '../messages/messages.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { Campaign, CampaignSchema } from './schemas/campaign.schema';
import {
  CampaignTarget,
  CampaignTargetSchema,
} from './schemas/target.schema';
import { CampaignsService } from './campaigns.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignRunnerService } from './campaign-runner.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Campaign.name, schema: CampaignSchema },
      { name: CampaignTarget.name, schema: CampaignTargetSchema },
    ]),
    AuthModule,
    SettingsModule,
    MessagesModule,
    forwardRef(() => WhatsappModule),
  ],
  controllers: [CampaignsController],
  providers: [CampaignsService, CampaignRunnerService],
  exports: [CampaignsService, MongooseModule, CampaignRunnerService],
})
export class CampaignsModule {}
