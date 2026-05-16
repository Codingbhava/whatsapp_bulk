import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { CampaignsService } from '../campaigns/campaigns.service';
import { TargetStatus } from '../campaigns/schemas/target.schema';
import { normalizePhone } from '../common/utils/phone';

export const TEMPLATE_COLUMNS = [
  { header: 'phoneNumber', key: 'phoneNumber', width: 22 },
  { header: 'name', key: 'name', width: 24 },
  { header: 'message', key: 'message', width: 64 },
];

@Injectable()
export class ExcelService {
  constructor(private readonly campaigns: CampaignsService) {}

  async buildTemplate(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'WhatsApp Bulk';
    const sheet = wb.addWorksheet('Targets');
    sheet.columns = TEMPLATE_COLUMNS as any;

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' },
    };

    // Example rows so users can see the format
    sheet.addRow({ phoneNumber: '+919876543210', name: 'John', message: 'Hello John' });
    sheet.addRow({ phoneNumber: '+919812345678', name: 'Jane', message: 'Hi Jane!' });

    const noteSheet = wb.addWorksheet('README');
    noteSheet.addRow(['Column', 'Required?', 'Description']);
    noteSheet.addRow(['phoneNumber', 'Yes', 'E.164 or 10/12-digit phone (country code recommended)']);
    noteSheet.addRow(['name', 'No', 'Optional contact name shown in reports']);
    noteSheet.addRow([
      'message',
      'Required for INDIVIDUAL_MESSAGE campaigns',
      'Per-row body. Ignored when campaign uses a common message.',
    ]);
    noteSheet.getRow(1).font = { bold: true };

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async importRows(
    campaignId: string,
    fileBuffer: Buffer,
  ): Promise<{ inserted: number; duplicates: number; invalid: number; total: number }> {
    if (!fileBuffer?.length) throw new BadRequestException('Empty file');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fileBuffer as unknown as ExcelJS.Buffer);
    const sheet = wb.worksheets[0];
    if (!sheet) throw new BadRequestException('Workbook has no sheets');

    // Header row → column indices
    const headerRow = sheet.getRow(1);
    const headerMap: Record<string, number> = {};
    headerRow.eachCell((cell, col) => {
      const key = String(cell.value ?? '').trim();
      if (key) headerMap[key.toLowerCase()] = col;
    });
    const phoneIdx = headerMap['phonenumber'] ?? headerMap['phone'];
    if (!phoneIdx) {
      throw new BadRequestException('Excel must have a "phoneNumber" column');
    }
    const nameIdx = headerMap['name'];
    const messageIdx = headerMap['message'];

    const rows: any[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const phoneRaw = row.getCell(phoneIdx).text?.toString().trim();
      if (!phoneRaw) return;
      const phone = normalizePhone(phoneRaw);
      if (!phone) return;
      const name = nameIdx ? row.getCell(nameIdx).text?.toString().trim() : undefined;
      const message = messageIdx
        ? row.getCell(messageIdx).text?.toString().trim()
        : undefined;
      const extra: Record<string, any> = {};
      for (const [key, idx] of Object.entries(headerMap)) {
        if (idx === phoneIdx || idx === nameIdx || idx === messageIdx) continue;
        const v = row.getCell(idx).text?.toString().trim();
        if (v) extra[key] = v;
      }
      rows.push({ phoneNumber: phone, name, message, extra });
    });

    if (!rows.length) {
      return { inserted: 0, duplicates: 0, invalid: 0, total: 0 };
    }

    const res = await this.campaigns.addTargetsBulk(campaignId, { rows });
    return { ...res, total: rows.length };
  }

  async exportCampaign(
    campaignId: string,
    status?: TargetStatus,
  ): Promise<Buffer> {
    // Pull all targets (we paginate to avoid huge memory spikes)
    const allRows: any[] = [];
    const pageSize = 500;
    let skip = 0;
    while (true) {
      const { items, total } = await this.campaigns.listTargets(campaignId, {
        status,
        limit: pageSize,
        skip,
      });
      allRows.push(...items);
      if (items.length < pageSize || allRows.length >= total) break;
      skip += pageSize;
    }

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Targets');
    sheet.columns = [
      { header: 'phoneNumber', key: 'phoneNumber', width: 22 },
      { header: 'name', key: 'name', width: 22 },
      { header: 'message', key: 'message', width: 60 },
      { header: 'status', key: 'status', width: 18 },
      { header: 'greetingText', key: 'greetingText', width: 22 },
      { header: 'greetingSentAt', key: 'greetingSentAt', width: 22 },
      { header: 'replyText', key: 'replyText', width: 30 },
      { header: 'repliedAt', key: 'repliedAt', width: 22 },
      { header: 'actualSentAt', key: 'actualSentAt', width: 22 },
      { header: 'retries', key: 'retries', width: 10 },
      { header: 'lastError', key: 'lastError', width: 40 },
    ] as any;
    sheet.getRow(1).font = { bold: true };

    for (const t of allRows) {
      sheet.addRow({
        phoneNumber: t.phoneNumber,
        name: t.name,
        message: t.message,
        status: t.status,
        greetingText: t.greetingText,
        greetingSentAt: t.greetingSentAt?.toISOString?.() ?? '',
        replyText: t.replyText,
        repliedAt: t.repliedAt?.toISOString?.() ?? '',
        actualSentAt: t.actualSentAt?.toISOString?.() ?? '',
        retries: t.retries ?? 0,
        lastError: t.lastError ?? '',
      });
    }

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
