import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentType } from '@prisma/client';
import { Response } from 'express';
import * as fs from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { StorageService } from './storage.service';
import { UploadDocumentDto } from './documents.dto';

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  list(user: AuthUser, type?: string, q?: string) {
    const typeFilter =
      type && (Object.values(DocumentType) as string[]).includes(type)
        ? { type: type as DocumentType }
        : {};
    return this.prisma.document.findMany({
      where: {
        userId: user.id,
        ...typeFilter,
        ...(q
          ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { tags: { has: q } }] }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async upload(user: AuthUser, file: Express.Multer.File, dto: UploadDocumentDto) {
    if (!file) throw new BadRequestException('file is required');
    const s3Key = await this.storage.upload(user.id, file.originalname, file.buffer, file.mimetype);
    return this.prisma.document.create({
      data: {
        userId: user.id,
        name: dto.name,
        type: dto.type,
        tags: this.parseTags(dto.tags),
        s3Key,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      },
    });
  }

  async download(user: AuthUser, id: string) {
    const doc = await this.ensureOwned(user, id);
    if (this.storage.isLocal(doc.s3Key)) {
      const base = process.env.API_SELF_URL ?? 'http://localhost:4000';
      return { url: `${base}/api/documents/${doc.id}/raw` };
    }
    return { url: await this.storage.presignedUrl(doc.s3Key) };
  }

  /** Streams a locally stored file (fallback storage) to the response. */
  async raw(user: AuthUser, id: string, res: Response) {
    const doc = await this.ensureOwned(user, id);
    if (!this.storage.isLocal(doc.s3Key)) throw new NotFoundException('Document is not stored locally');
    const filePath = this.storage.localPath(doc.s3Key);
    if (!fs.existsSync(filePath)) throw new NotFoundException('File not found on disk');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.name)}"`);
    fs.createReadStream(filePath).pipe(res);
  }

  async addVersion(user: AuthUser, id: string, file: Express.Multer.File) {
    const doc = await this.ensureOwned(user, id);
    if (!file) throw new BadRequestException('file is required');
    const s3Key = await this.storage.upload(user.id, file.originalname, file.buffer, file.mimetype);
    await this.storage.remove(doc.s3Key);
    return this.prisma.document.update({
      where: { id: doc.id },
      data: { s3Key, mimeType: file.mimetype, sizeBytes: file.size, version: doc.version + 1 },
    });
  }

  async remove(user: AuthUser, id: string) {
    const doc = await this.ensureOwned(user, id);
    await this.storage.remove(doc.s3Key); // best-effort
    await this.prisma.document.delete({ where: { id: doc.id } });
    return { deleted: true };
  }

  private parseTags(tags?: string): string[] {
    if (!tags) return [];
    return tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  private async ensureOwned(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, userId: user.id } });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }
}
