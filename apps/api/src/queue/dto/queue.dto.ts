import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class JoinQueueDto {
  @IsString()
  @IsNotEmpty()
  queueId!: string;

  // Optional: the service the customer is queueing for.
  @IsOptional()
  @IsString()
  serviceId?: string;
}

export class AddWalkInDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  // Optional: the service the walk-in is requesting.
  @IsOptional()
  @IsString()
  serviceId?: string;
}

export class UpdateTicketNotesDto {
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateQueueDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  // Optional default service this queue serves.
  @IsOptional()
  @IsString()
  serviceId?: string;
}

export class UpdateQueueDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  serviceId?: string;

  // Pause/resume a queue (inactive queues can't be joined).
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
