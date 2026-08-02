import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AlertType, NotificationChannel } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CreateNotificationDto } from './notifications.dto';

export interface NotifyPayload {
  type?: AlertType;
  title: string;
  message: string;
  channel?: NotificationChannel;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private transporter: nodemailer.Transporter | null = null;
  private transporterInitialized = false;

  constructor(private prisma: PrismaService) {}

  async list(user: AuthUser, unread?: string) {
    return this.prisma.notification.findMany({
      where: {
        userId: user.id,
        ...(unread === 'true' ? { read: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(user: AuthUser, id: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId: user.id },
    });
    if (!notification) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({ where: { id }, data: { read: true } });
  }

  async readAll(user: AuthUser) {
    const result = await this.prisma.notification.updateMany({
      where: { userId: user.id, read: false },
      data: { read: true },
    });
    return { updated: result.count };
  }

  async create(user: AuthUser, dto: CreateNotificationDto) {
    if (dto.scheduledFor) {
      return this.prisma.notification.create({
        data: {
          userId: user.id,
          type: dto.type ?? AlertType.CUSTOM,
          title: dto.title,
          message: dto.message,
          channel: dto.channel ?? NotificationChannel.IN_APP,
          scheduledFor: new Date(dto.scheduledFor),
        },
      });
    }
    return this.notify(user.id, {
      type: dto.type,
      title: dto.title,
      message: dto.message,
      channel: dto.channel,
    });
  }

  /** Creates a notification row (sentAt=now) and best-effort emails it when channel is EMAIL. */
  async notify(userId: string, payload: NotifyPayload) {
    const channel = payload.channel ?? NotificationChannel.IN_APP;
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        type: payload.type ?? AlertType.CUSTOM,
        title: payload.title,
        message: payload.message,
        channel,
        sentAt: new Date(),
      },
    });

    if (channel === NotificationChannel.EMAIL) {
      await this.sendEmail(userId, payload.title, payload.message);
    }
    return notification;
  }

  /** Email delivery must never crash the app — log and continue on any failure. */
  private async sendEmail(userId: string, subject: string, body: string) {
    try {
      if (!process.env.SMTP_HOST) return; // SMTP not configured — skip silently
      const transporter = this.getTransporter();
      if (!transporter) return;
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (!user?.email) return;
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: user.email,
        subject,
        text: body,
      });
    } catch (err) {
      this.logger.warn(`Failed to send notification email: ${(err as Error)?.message ?? err}`);
    }
  }

  /** Lazily create the nodemailer transporter once. */
  private getTransporter(): nodemailer.Transporter | null {
    if (!this.transporterInitialized) {
      this.transporterInitialized = true;
      try {
        this.transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: parseInt(process.env.SMTP_PORT || '587', 10),
          secure: process.env.SMTP_PORT === '465',
          auth: process.env.SMTP_USER
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
            : undefined,
        });
      } catch (err) {
        this.logger.warn(`Failed to create SMTP transporter: ${(err as Error)?.message ?? err}`);
        this.transporter = null;
      }
    }
    return this.transporter;
  }
}
