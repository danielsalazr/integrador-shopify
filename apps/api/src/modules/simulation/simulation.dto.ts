import { Transform } from "class-transformer";
import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
export class CreateReferenceMappingDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(100) sku!: string;
  @IsInt() @Min(1) @Max(2147483647) itemId!: number;
  @IsString() @MaxLength(60) @Matches(/^\S*$/) extension1Code!: string;
  @IsString() @MaxLength(60) @Matches(/^\S*$/) extension2Code!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) @Matches(/^\S+$/) unitCode?: string;
}
export class SimulateCandidateDto {
  @IsUUID() orderId!: string;
  @IsString() @MinLength(1) @MaxLength(100) sellerId!: string;
  @IsOptional() @IsUUID() historyId?: string;
}
