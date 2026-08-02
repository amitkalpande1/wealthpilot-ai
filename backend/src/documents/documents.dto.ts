import { IsEnum, IsOptional, IsString } from 'class-validator';
import { DocumentType } from '@prisma/client';

export class UploadDocumentDto {
  @IsString()
  name: string;

  @IsEnum(DocumentType)
  type: DocumentType;

  /** Comma-separated tags, e.g. "tax,fy-2025,form16". */
  @IsOptional()
  @IsString()
  tags?: string;
}
