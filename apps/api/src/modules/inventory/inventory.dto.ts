import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';
export class InventorySettingsDto {
  @IsInt() @Min(1) revision!:number;
  @Matches(/^[A-Za-z0-9_-]{1,20}$/) warehouseGroup!:string;
  @IsOptional() @Matches(/^gid:\/\/shopify\/Location\/\d+$/) locationId?:string;
  @IsIn(['pending','stock_minus_committed']) quantityRule!:'pending'|'stock_minus_committed';
  @IsBoolean() undConfirmed!:boolean;
  @IsBoolean() missingAsZero!:boolean;
  @IsBoolean() enabled!:boolean;
  @IsInt() @Min(5) @Max(1440) intervalMinutes!:number;
}
export class InventoryPreviewDto { @IsUUID() registrationId!:string; }
export class InventoryExecuteDto { @IsString() confirmedDomain!:string; }
