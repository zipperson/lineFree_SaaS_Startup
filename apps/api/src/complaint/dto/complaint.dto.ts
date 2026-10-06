import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateComplaintDto {
  @IsString()
  @IsNotEmpty()
  businessId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  subject!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message!: string;
}

export class ReplyComplaintDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reply!: string;
}
