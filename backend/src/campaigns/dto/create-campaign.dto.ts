import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CampaignMode } from '../schemas/campaign.schema';

export class CampaignMediaDto {
  @IsIn(['image', 'video', 'document', 'audio'])
  type: 'image' | 'video' | 'document' | 'audio';

  @IsIn(['url', 'upload'])
  source: 'url' | 'upload';

  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  filename?: string;

  @IsOptional()
  @IsString()
  localPath?: string;

  @IsOptional()
  @IsString()
  mimetype?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  caption?: string;
}

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsEnum(CampaignMode)
  mode: CampaignMode;

  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  deviceIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  commonMessage?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CampaignMediaDto)
  @IsObject()
  media?: CampaignMediaDto;
}

export class UpdateCampaignDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  deviceIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  commonMessage?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CampaignMediaDto)
  media?: CampaignMediaDto;
}

export class AddTargetDto {
  @IsString()
  @IsNotEmpty()
  phoneNumber: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  message?: string;

  @IsOptional()
  @IsObject()
  extra?: Record<string, any>;
}

export class UpdateTargetDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  message?: string;
}

export class AddTargetsBulkDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddTargetDto)
  rows: AddTargetDto[];
}
