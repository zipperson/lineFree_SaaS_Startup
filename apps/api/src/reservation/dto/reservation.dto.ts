import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class AvailableSlotsQueryDto {
  // Calendar date to compute slots for, as YYYY-MM-DD.
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;
}

export class CreateReservationDto {
  @IsString()
  @IsNotEmpty()
  resourceId!: string;

  // Slot start as an ISO-8601 timestamp (must match an available slot start).
  @IsISO8601()
  startTime!: string;

  // Optional free-text notes from the customer.
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateStaffReservationDto {
  @IsString()
  @IsNotEmpty()
  resourceId!: string;

  // A single slot (back-compat) …
  @IsOptional()
  @IsISO8601()
  startTime?: string;

  // … or multiple consecutive slots (multi-hour booking).
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(24)
  @IsISO8601({}, { each: true })
  startTimes?: string[];

  // Name of the walk-in / phone customer (no account required).
  @IsString()
  @IsNotEmpty()
  customerName!: string;

  // Staff override: book even when the business is currently closed
  // (e.g. a phone booking taken after hours). Defaults to false.
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
