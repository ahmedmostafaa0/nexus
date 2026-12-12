import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'fs/promises';
import { join, resolve } from 'path';

/**
 * File storage abstraction (ADR-006, ADR-007, ADR-008).
 *
 * Drivers:
 * - `local` (default, development): files under UPLOAD_DIR with generated keys.
 * - `cloudinary`: Cloudinary cloud storage. Files are uploaded as `raw`
 *   resources under their generated key (`<workspaceId>/<uuid>-<safeName>`),
 *   which becomes the Cloudinary public_id (folders included). Downloads are
 *   fetched server-side from the delivery URL and proxied through the API
 *   after the membership check in FilesController, so the raw URL is never
 *   handed to clients. Requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
 *   CLOUDINARY_API_SECRET; misconfiguration fails fast at construction
 *   instead of silently falling back to local disk.
 *
 * Keys are always generated server-side, so user-supplied filenames never
 * influence the storage path.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly baseDir: string;
  private readonly driver: string;
  private cloudinaryReady = false;

  constructor(private readonly config: ConfigService) {
    this.baseDir = resolve(this.config.get<string>('UPLOAD_DIR') ?? './uploads');
    this.driver = this.config.get<string>('STORAGE_DRIVER') ?? 'local';
    if (this.driver === 'cloudinary') {
      const required = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
      const missing = required.filter((k) => !this.config.get<string>(k));
      if (missing.length > 0) {
        throw new Error(`STORAGE_DRIVER=cloudinary requires ${missing.join(', ')} to be set`);
      }
    }
    if (this.driver !== 'local' && this.driver !== 'cloudinary') {
      throw new Error(`Unknown STORAGE_DRIVER "${this.driver}" (expected "local" or "cloudinary")`);
    }
  }

  private getCloudinary(): typeof cloudinary {
    if (!this.cloudinaryReady) {
      cloudinary.config({
        cloud_name: this.config.get<string>('CLOUDINARY_CLOUD_NAME'),
        api_key: this.config.get<string>('CLOUDINARY_API_KEY'),
        api_secret: this.config.get<string>('CLOUDINARY_API_SECRET'),
        secure: true,
      });
      this.cloudinaryReady = true;
      this.logger.log(
        `Cloudinary storage driver initialized (cloud=${this.config.get<string>('CLOUDINARY_CLOUD_NAME')})`,
      );
    }
    return cloudinary;
  }

  generateKey(workspaceId: string, originalName: string): string {
    const safe = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'file';
    return `${workspaceId}/${randomUUID()}-${safe}`;
  }

  async save(key: string, buffer: Buffer): Promise<void> {
    if (this.driver === 'cloudinary') {
      const cld = this.getCloudinary();
      await new Promise<void>((resolvePromise, rejectPromise) => {
        const stream = cld.uploader.upload_stream(
          { resource_type: 'raw', public_id: key },
          (error) => (error ? rejectPromise(error) : resolvePromise()),
        );
        stream.end(buffer);
      });
      return;
    }
    const full = join(this.baseDir, key);
    await mkdir(join(full, '..'), { recursive: true });
    await writeFile(full, buffer);
  }

  async read(key: string): Promise<Buffer> {
    if (this.driver === 'cloudinary') {
      const cld = this.getCloudinary();
      const url = cld.url(key, { resource_type: 'raw', secure: true });
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Cloudinary delivery failed (${res.status}) for ${key}`);
      return Buffer.from(await res.arrayBuffer());
    }
    return readFile(join(this.baseDir, key));
  }

  async delete(key: string): Promise<void> {
    if (this.driver === 'cloudinary') {
      try {
        await this.getCloudinary().uploader.destroy(key, { resource_type: 'raw' });
      } catch (err) {
        this.logger.warn(`Failed to delete Cloudinary resource ${key}: ${(err as Error).message}`);
      }
      return;
    }
    try { await unlink(join(this.baseDir, key)); } catch { /* already gone */ }
  }

  async exists(key: string): Promise<boolean> {
    if (this.driver === 'cloudinary') {
      try {
        await this.getCloudinary().api.resource(key, { resource_type: 'raw' });
        return true;
      } catch { return false; }
    }
    try { await stat(join(this.baseDir, key)); return true; } catch { return false; }
  }
}
