import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { AlertType, NotificationChannel } from '@prisma/client';

export class CreateNotificationDto {
  @IsOptional()
  @IsEnum(AlertType)
  type?: AlertType;

  @IsString()
  title: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsDateString()
  scheduledFor?: string;

  @IsOptional()
  @IsEnum(NotificationChannel)
  channel?: NotificationChannel;
}
