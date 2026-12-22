import { Transform } from "class-transformer";
import { IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
export class LinkSellerCustomerDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9.-]{2,29}$/, { message: "Indica el NIT tal como está registrado en Siesa, sin espacios." })
  customerNit!: string;
}
export class CreateSellerDto extends LinkSellerCustomerDto {
  @IsUUID() registrationId!: string;
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
}
export class CheckSellerHistoryDto {
  @IsInt() @Min(1) @Max(2147483647) itemId!: number;
}
