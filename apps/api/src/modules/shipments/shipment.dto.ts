import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
export class ShipmentVersionDto {
  @IsInt() @Min(0) @Max(2147483646) version!: number;
}
export class ShipmentLineDto {
  @IsString() @Matches(/^[1-9][0-9]{0,18}$/) lineId!: string;
  @IsInt() @Min(0) @Max(100000) quantity!: number;
}
export class SaveShipmentDto extends ShipmentVersionDto {
  @IsOptional() @IsString() @MaxLength(80) carrier?: string | null;
  @IsOptional() @IsString() @MaxLength(100) trackingNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string | null;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((line: ShipmentLineDto | undefined) => line?.lineId)
  @ValidateNested({ each: true })
  @Type(() => ShipmentLineDto)
  lines!: ShipmentLineDto[];
}
