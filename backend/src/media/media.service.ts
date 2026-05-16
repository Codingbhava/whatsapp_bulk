import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly root: string;

  constructor(private readonly config: ConfigService) {
    this.root = path.resolve(
      process.cwd(),
      this.config.get<string>('UPLOADS_DIR', './uploads'),
    );
    fs.mkdirSync(this.root, { recursive: true });
  }

  uploadDir(): string {
    return this.root;
  }

  publicUrl(filename: string): string {
    return `/uploads/${encodeURIComponent(filename)}`;
  }

  resolveLocalPath(filename: string): string {
    return path.join(this.root, path.basename(filename));
  }

  remove(filename: string): void {
    try {
      fs.unlinkSync(this.resolveLocalPath(filename));
    } catch (e) {
      this.logger.warn(`remove ${filename}: ${(e as Error).message}`);
    }
  }
}
