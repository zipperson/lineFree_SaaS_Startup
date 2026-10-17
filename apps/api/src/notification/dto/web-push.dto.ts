import { IsNotEmpty, IsString } from 'class-validator';

export class WebPushSubscribeDto {
  @IsString()
  @IsNotEmpty()
  endpoint!: string;

  @IsString()
  @IsNotEmpty()
  p256dh!: string;

  @IsString()
  @IsNotEmpty()
  auth!: string;
}

export class WebPushUnsubscribeDto {
  @IsString()
  @IsNotEmpty()
  endpoint!: string;
}
