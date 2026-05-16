import { ArrayMinSize, IsArray, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(1000)
  sendIntervalMs?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  jitterMs?: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  minDelayMs?: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  maxDelayMs?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxPerHour?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  greetings?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  noReplyTimeoutMinutes?: number;
}
