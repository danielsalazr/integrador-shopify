import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class DemoOrderLineDto {
  @IsString() @Matches(/^[A-Z0-9_-]{1,64}$/) sku!: string;
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
  @IsInt() @Min(1) @Max(100000) quantity!: number;
}

export class CreateDemoOrderDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,64}$/) externalId!: string;
  @IsString() @Matches(/^DEMO-[A-Za-z0-9_-]{1,40}$/) number!: string;
  @IsString() @Matches(/\S/) @MaxLength(80) city!: string;
  @IsInt() @Min(0) @Max(9000000000000) totalCop!: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((line: DemoOrderLineDto | undefined) => line?.sku)
  @ValidateNested({ each: true })
  @Type(() => DemoOrderLineDto)
  lines!: DemoOrderLineDto[];
}
