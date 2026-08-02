import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import { DocumentsService } from './documents.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { UploadDocumentDto } from './documents.dto';

@Controller('documents')
export class DocumentsController {
  constructor(private documents: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('type') type?: string, @Query('q') q?: string) {
    return this.documents.list(user, type, q);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadDocumentDto,
  ) {
    return this.documents.upload(user, file, dto);
  }

  @Get(':id/download')
  download(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documents.download(user, id);
  }

  @Get(':id/raw')
  raw(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    return this.documents.raw(user, id, res);
  }

  @Post(':id/version')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  addVersion(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.documents.addVersion(user, id, file);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documents.remove(user, id);
  }
}
