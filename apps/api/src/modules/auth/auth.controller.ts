import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Request, Response } from "express";
import { LocalEnvironmentGuard } from "../../common/local-environment.guard";
import { AuthGuard, CurrentPrincipal } from "./auth.guard";
import { AuthService } from "./auth.service";
import {
  Principal,
  SESSION_COOKIE,
  SESSION_DURATION_MS,
  sessionToken,
} from "./auth.types";
import { LoginDto } from "./login.dto";
import { csrfToken } from "./password";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: false,
  path: "/api",
};
@Controller("auth")
@UseGuards(LocalEnvironmentGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post("login")
  @HttpCode(200)
  async login(
    @Body() input: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    const result = await this.auth.login(
      input.email,
      input.password,
      request.socket.remoteAddress ?? "",
      sessionToken(request),
    );
    response.cookie(SESSION_COOKIE, result.token, {
      ...COOKIE_OPTIONS,
      maxAge: SESSION_DURATION_MS,
    });
    return { user: result.user, csrfToken: result.csrfToken };
  }
  @Get("session")
  @UseGuards(AuthGuard)
  session(
    @CurrentPrincipal() user: Principal,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return { user, csrfToken: csrfToken(sessionToken(request)!) };
  }
  @Post("logout")
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    await this.auth.logout(sessionToken(request)!);
    response.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
  }
}
