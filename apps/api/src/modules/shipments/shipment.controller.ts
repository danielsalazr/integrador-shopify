import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { Response } from "express";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { ShipmentService } from "./shipment.service";
import { SaveShipmentDto, ShipmentVersionDto } from "./shipment.dto";
import { MAX_PHOTO_BYTES } from "./shipment.photo";

@Controller("orders/:orderId/shipment")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class ShipmentController {
  constructor(private readonly shipments: ShipmentService) {}
  @Get()
  detail(
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @CurrentPrincipal() user: Principal,
  ) {
    return this.shipments.detail(orderId, user);
  }
  @Post("draft")
  @HttpCode(200)
  save(
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @CurrentPrincipal() user: Principal,
    @Body() input: SaveShipmentDto,
  ) {
    return this.shipments.save(orderId, user, input);
  }
  @Post("photo")
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor("photo", {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_PHOTO_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 32,
        parts: 2,
      },
    }),
  )
  upload(
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @CurrentPrincipal() user: Principal,
    @Body("version", new ParseIntPipe()) version: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file || version < 1)
      throw new BadRequestException(
        "Selecciona una fotografía y un borrador vigente.",
      );
    return this.shipments.uploadPhoto(
      orderId,
      user,
      version,
      file.buffer,
      file.mimetype,
    );
  }
  @Get("photo")
  async photo(
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @CurrentPrincipal() user: Principal,
    @Res() response: Response,
  ) {
    const image = await this.shipments.photo(orderId, user);
    response
      .set({
        "Content-Type": "image/jpeg",
        "Content-Disposition": 'inline; filename="shipment.jpg"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      })
      .send(image);
  }
  @Post("confirm")
  @HttpCode(200)
  confirm(
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @CurrentPrincipal() user: Principal,
    @Body() input: ShipmentVersionDto,
  ) {
    return this.shipments.confirm(orderId, user, input.version);
  }
}
