import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { IsBoolean, IsIn, IsObject, IsUUID, Matches } from "class-validator";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { OutboundStage } from "./outbound.policy";
import { OutboundService } from "./outbound.service";
class PreviewDto {
  @IsUUID() saleAttemptId!: string;
  @IsIn(["commitment","remission","invoice"]) stage!: OutboundStage;
  @IsObject() source!: object;
  @IsBoolean() confirmedSource!: boolean;
}
class ExecuteDto { @Matches(/^[A-Za-z0-9]{1,3}-[A-Za-z0-9]{1,3}-[1-9]\d{0,7}$/) confirmedOrderDocument!: string; }
class VerifyDto {
  @Matches(/^[A-Za-z0-9]{1,3}-[A-Za-z0-9]{1,3}-[1-9]\d{0,7}$/) document!: string;
  @IsBoolean() confirmedErpState!: boolean;
}
class ReviseDto { @IsObject() source!: object; @IsBoolean() confirmedNoEffect!: boolean; }
class CompleteDto { @IsUUID() saleAttemptId!: string; @IsObject() source!: any; @IsBoolean() confirmedSource!: boolean; }
class InvoiceTransportDto { @IsObject() transport!: any; @IsBoolean() confirmedNoEffect!: boolean; }
@Controller("operations/siesa-outbound")
@UseGuards(LocalEnvironmentGuard,AuthGuard)
export class OutboundController {
  constructor(private readonly outbound: OutboundService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.outbound.overview(user); }
  @Post("remit-and-invoice-qa") complete(@CurrentPrincipal() user: Principal,@Body() body: CompleteDto) { return this.outbound.remitAndInvoice(user,body.saleAttemptId,body.source,body.confirmedSource); }
  @Post("preview") preview(@CurrentPrincipal() user: Principal,@Body() body: PreviewDto) { return this.outbound.preview(user,body.saleAttemptId,body.stage,body.source,body.confirmedSource); }
  @Get(":id") detail(@CurrentPrincipal() user: Principal,@Param("id",new ParseUUIDPipe()) id: string) { return this.outbound.detail(user,id); }
  @Post(":id/execute-qa") execute(@CurrentPrincipal() user: Principal,@Param("id",new ParseUUIDPipe()) id: string,@Body() body: ExecuteDto) { return this.outbound.execute(user,id,body.confirmedOrderDocument); }
  @Post(":id/verify") verify(@CurrentPrincipal() user: Principal,@Param("id",new ParseUUIDPipe()) id: string,@Body() body: VerifyDto) { return this.outbound.verify(user,id,body.document,body.confirmedErpState); }
  @Post(":id/revise-qa") revise(@CurrentPrincipal() user: Principal,@Param("id",new ParseUUIDPipe()) id: string,@Body() body: ReviseDto) { return this.outbound.reviseCommitment(user,id,body.source,body.confirmedNoEffect); }
  @Post(":id/revise-invoice-transport-qa") reviseInvoice(@CurrentPrincipal() user: Principal,@Param("id",new ParseUUIDPipe()) id: string,@Body() body: InvoiceTransportDto) { return this.outbound.reviseInvoiceTransport(user,id,body.transport,body.confirmedNoEffect); }
}
