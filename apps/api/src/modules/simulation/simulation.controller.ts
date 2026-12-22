import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal, requireOperations } from "../auth/auth.guard";
import { Principal } from "../auth/auth.types";
import { SimulationService } from "./simulation.service";
import { CreateReferenceMappingDto, SimulateCandidateDto } from "./simulation.dto";
@Controller("operations/simulation")
@UseGuards(LocalEnvironmentGuard, AuthGuard)
export class SimulationController {
  constructor(private readonly simulation: SimulationService) {}
  @Get() overview(@CurrentPrincipal() user: Principal) { return this.simulation.overview(user); }
  @Get("evaluations/:id") detail(@CurrentPrincipal() user: Principal, @Param("id", new ParseUUIDPipe()) id: string) { return this.simulation.detail(user, id); }
  @Post("mappings") map(@CurrentPrincipal() user: Principal, @Body() input: CreateReferenceMappingDto) { return this.simulation.map(user, input); }
  @Post("histories/:sellerId") @HttpCode(200)
  @UseInterceptors(FileInterceptor("history", { storage: memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0, parts: 1 } }))
  upload(@CurrentPrincipal() user: Principal, @Param("sellerId") sellerId: string, @UploadedFile() file?: Express.Multer.File) {
    requireOperations(user);
    if (!file) throw new BadRequestException("Selecciona el JSON del histórico.");
    return this.simulation.importHistory(user, sellerId, file.buffer);
  }
  @Post("evaluate") @HttpCode(200)
  evaluate(@CurrentPrincipal() user: Principal, @Body() input: SimulateCandidateDto) { return this.simulation.simulate(user, input); }
}
