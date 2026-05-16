import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import { ExcelService } from './excel.service';
import { TargetStatus } from '../campaigns/schemas/target.schema';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@UseGuards(AuthGuard('jwt'))
@Controller('excel')
export class ExcelController {
  constructor(private readonly excel: ExcelService) {}

  @Get('template')
  async template(@Res() res: Response) {
    const buf = await this.excel.buildTemplate();
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="targets-template.xlsx"',
    );
    res.send(buf);
  }

  @Post('campaigns/:id/import')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  async import(
    @Param('id') id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file?.buffer) throw new BadRequestException('file is required');
    return this.excel.importRows(id, file.buffer);
  }

  @Get('campaigns/:id/export')
  async export(
    @Param('id') id: string,
    @Res() res: Response,
    @Query('status') status?: TargetStatus,
  ) {
    const buf = await this.excel.exportCampaign(id, status);
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="campaign-${id}.xlsx"`,
    );
    res.send(buf);
  }
}
