import {
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AiMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MaxLength(4000)
  content!: string;
}

export class AiChatDto {
  @IsString()
  @MaxLength(2000)
  message!: string;

  // Prior turns of the conversation (optional; capped server-side).
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AiMessageDto)
  history?: AiMessageDto[];
}

/// Confirm (execute) a previously-proposed AI action.
export class AiConfirmDto {
  @IsString()
  tool!: string;

  // Arguments the model chose for the tool (opaque key/value map).
  @IsObject()
  args!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  summary?: string;
}
