import { Injectable, Logger } from '@nestjs/common';
import {
  S3Client,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Wraps S3/MinIO object storage. Falls back to the local `uploads/` directory
 * when S3 is unreachable — locally stored keys are prefixed with `local:`.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3: S3Client | null = null;
  private readonly bucket = process.env.S3_BUCKET ?? 'wealthpilot-documents';
  private bucketReady = false;

  private client(): S3Client {
    if (!this.s3) {
      this.s3 = new S3Client({
        endpoint: process.env.S3_ENDPOINT,
        forcePathStyle: true,
        region: process.env.S3_REGION || 'us-east-1',
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY ?? '',
          secretAccessKey: process.env.S3_SECRET_KEY ?? '',
        },
      });
    }
    return this.s3;
  }

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    try {
      await this.client().send(new CreateBucketCommand({ Bucket: this.bucket }));
    } catch (err: any) {
      const code = err?.name ?? err?.Code ?? '';
      if (code !== 'BucketAlreadyOwnedByYou' && code !== 'BucketAlreadyExists') throw err;
    }
    this.bucketReady = true;
  }

  /** Uploads a buffer; returns the stored s3Key (prefixed with `local:` on fallback). */
  async upload(userId: string, filename: string, buffer: Buffer, mimeType: string): Promise<string> {
    const safeName = filename.replace(/[^\w.-]+/g, '_');
    const key = `${userId}/${Date.now()}-${safeName}`;
    try {
      await this.ensureBucket();
      await this.client().send(
        new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: mimeType }),
      );
      return key;
    } catch (err) {
      this.logger.warn(`S3 unreachable (${(err as Error)?.message}); storing locally under uploads/`);
      const localKey = `local:${key}`;
      const filePath = this.localPath(localKey);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, buffer);
      return localKey;
    }
  }

  isLocal(key: string): boolean {
    return key.startsWith('local:');
  }

  /** Absolute filesystem path for a `local:`-prefixed key. */
  localPath(key: string): string {
    const rel = key.replace(/^local:/, '');
    return path.join(process.cwd(), 'uploads', rel);
  }

  /** Presigned GET url (15 minutes). */
  async presignedUrl(key: string): Promise<string> {
    return getSignedUrl(this.client(), new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: 900,
    });
  }

  /** Best-effort removal of the stored object (S3 or local). */
  async remove(key: string): Promise<void> {
    try {
      if (this.isLocal(key)) {
        fs.unlinkSync(this.localPath(key));
      } else {
        await this.client().send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      }
    } catch (err) {
      this.logger.warn(`Failed to remove object ${key}: ${(err as Error)?.message}`);
    }
  }
}
