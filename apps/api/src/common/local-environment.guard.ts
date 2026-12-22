import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Request } from "express";
const ORIGINS = new Set(["http://127.0.0.1:4210", "http://localhost:4210"]);
// Restricción de entorno del piloto. La autenticación se resuelve en AuthGuard.
@Injectable()
export class LocalEnvironmentGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      process.env.LOCAL_DEMO_MODE !== "true" ||
      process.env.NODE_ENV === "production" ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        request.socket.remoteAddress ?? "",
      )
    )
      throw new ForbiddenException("Esta fase solo admite ejecución local.");
    const origin = request.get("origin");
    if (
      (origin && !ORIGINS.has(origin)) ||
      request.get("sec-fetch-site") === "cross-site" ||
      (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !origin)
    )
      throw new ForbiddenException("Origen no permitido.");
    return true;
  }
}
