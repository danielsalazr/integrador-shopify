import { Request } from "express";
export interface Principal {
  id: string;
  displayName: string;
  role: "seller" | "operations";
  sellerId: string | null;
  sellerName: string | null;
}
export interface AuthenticatedRequest extends Request {
  principal: Principal;
}
export const SESSION_COOKIE = "eka_session";
export const SESSION_DURATION_MS = 8 * 60 * 60_000;
export function sessionToken(request: Request): string | null {
  const values = (request.headers.cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (values.length !== 1) return null;
  const token = values[0].slice(SESSION_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
