import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { AuthenticatedRequest, Principal, sessionToken } from "./auth.types";
import { verifyCsrf } from "./password";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    context.switchToHttp().getResponse().setHeader("Cache-Control", "no-store");
    const token = sessionToken(request);
    request.principal = await this.auth.authenticate(token);
    if (
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      (!token || !verifyCsrf(token, request.get("x-csrf-token")))
    )
      throw new ForbiddenException(
        "La solicitud no pudo verificarse. Actualiza la sesión.",
      );
    return true;
  }
}
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().principal,
);
export function requireOperations(user: Principal): void {
  if (user.role !== "operations")
    throw new ForbiddenException("Esta vista corresponde a operación.");
}
export function requireSeller(user: Principal): string {
  if (user.role !== "seller" || !user.sellerId)
    throw new ForbiddenException(
      "Se requiere una cuenta vinculada a un seller.",
    );
  return user.sellerId;
}
