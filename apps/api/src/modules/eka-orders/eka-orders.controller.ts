import { Body,Controller,Get,Param,ParseUUIDPipe,Post,Put,UseGuards } from "@nestjs/common";
import { IsBoolean,IsInt,IsObject,Matches,Max,Min } from "class-validator";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard,CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { EkaOrdersService } from "./eka-orders.service";
class SettingsDto { @IsBoolean() enabled!:boolean;@IsInt() @Min(1) @Max(1440) intervalMinutes!:number;@IsInt() @Min(1) revision!:number; }
class PrepareDto { @IsObject() payload!:object; }
class ExecuteDto { @Matches(/^[A-Za-z0-9_-]{1,20}$/) confirmedReference!:string; }
@Controller("operations/eka-orders")
@UseGuards(LocalEnvironmentGuard,AuthGuard)
export class EkaOrdersController {
  constructor(private readonly eka:EkaOrdersService) {}
  @Get() overview(@CurrentPrincipal() user:Principal){return this.eka.overview(user);}
  @Put("settings") settings(@CurrentPrincipal() user:Principal,@Body() body:SettingsDto){return this.eka.configure(user,body);}
  @Get(":id") detail(@CurrentPrincipal() user:Principal,@Param("id",new ParseUUIDPipe()) id:string){return this.eka.detail(user,id);}
  @Post(":id/preview") prepare(@CurrentPrincipal() user:Principal,@Param("id",new ParseUUIDPipe()) id:string,@Body() body:PrepareDto){return this.eka.prepare(user,id,body.payload);}
  @Post(":id/create-qa") execute(@CurrentPrincipal() user:Principal,@Param("id",new ParseUUIDPipe()) id:string,@Body() body:ExecuteDto){return this.eka.execute(user,id,body.confirmedReference);}
  @Post(":id/refresh") refresh(@CurrentPrincipal() user:Principal,@Param("id",new ParseUUIDPipe()) id:string){return this.eka.refresh(user,id);}
}
