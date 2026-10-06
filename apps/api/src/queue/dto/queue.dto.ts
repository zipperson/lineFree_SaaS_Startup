import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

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
