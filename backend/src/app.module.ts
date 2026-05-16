import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';

import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { SettingsModule } from './settings/settings.module';
import { DevicesModule } from './devices/devices.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { MessagesModule } from './messages/messages.module';
import { ExcelModule } from './excel/excel.module';
import { MediaModule } from './media/media.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('MONGODB_URI', 'mongodb://127.0.0.1:27017/whatsapp_bulk'),
      }),
    }),
    EventEmitterModule.forRoot({ wildcard: true, maxListeners: 100 }),
    ServeStaticModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => [
        {
          rootPath: join(process.cwd(), cfg.get<string>('UPLOADS_DIR', './uploads')),
          serveRoot: '/uploads',
        },
      ],
    }),
    AdminModule,
    AuthModule,
    SettingsModule,
    DevicesModule,
    WhatsappModule,
    MessagesModule,
    CampaignsModule,
    ExcelModule,
    MediaModule,
  ],
})
export class AppModule {}
