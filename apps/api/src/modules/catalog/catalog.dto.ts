import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from "class-validator";
export class PreviewCatalogDto {
  @IsUUID() registrationId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique()
  @IsInt({ each: true }) @Min(1, { each: true }) @Max(2147483647, { each: true }) itemIds!: number[];
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,20}$/) priceList!: string;
  @IsOptional() @IsIn(['create', 'identity_upgrade']) operation?: 'create' | 'identity_upgrade';
}
export class ExecuteCatalogDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true }) entryIds!: string[];
  @IsString() confirmedDomain!: string;
}
