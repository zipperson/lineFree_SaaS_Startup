import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class StaffLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class RequestOtpDto {
  // Loose phone validation for MVP: E.164-ish, allows leading + and digits.
  @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, {
    message: 'phone must be 7-15 digits, optional leading +',
  })
  phone!: string;
}

export class VerifyOtpDto {
  @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, {
    message: 'phone must be 7-15 digits, optional leading +',
  })
  phone!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  // Optional display name captured on first verify (signup).
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;
}
