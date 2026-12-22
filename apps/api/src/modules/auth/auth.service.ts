import {
  HttpException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { Database } from "../../database/database";
import { Principal, SESSION_DURATION_MS } from "./auth.types";
import {
  csrfToken,
  hashPassword,
  needsPasswordUpgrade,
  tokenHash,
  verifyPassword,
} from "./password";

const PRINCIPAL_SELECT = `SELECT u.id,u.display_name,u.role,m.seller_id,s.name AS seller_name
  FROM auth_users u LEFT JOIN auth_seller_memberships m ON m.user_id=u.id AND m.active
  LEFT JOIN sellers s ON s.id=m.seller_id AND s.active
  WHERE u.enabled AND (u.role='operations' OR (u.role='seller' AND s.id IS NOT NULL))`;
function principal(row: Record<string, unknown>): Principal {
  return {
    id: row.id as string,
    displayName: row.display_name as string,
    role: row.role as Principal["role"],
    sellerId: row.role === "seller" ? (row.seller_id as string) : null,
    sellerName: row.role === "seller" ? (row.seller_name as string) : null,
  };
}

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomBytes(32).toString("hex"));
  constructor(private readonly db: Database) {}

  private async rateLimit(email: string, address: string): Promise<void> {
    for (const [key, max] of [
      [`ip:${address}`, 60],
      [`account:${email}`, 10],
    ] as const) {
      const result = await this.db.pool.query(
        `INSERT INTO auth_login_limits(bucket,attempts) VALUES ($1,1)
        ON CONFLICT(bucket) DO UPDATE SET
        attempts=CASE WHEN auth_login_limits.window_started_at<=clock_timestamp()-interval '15 minutes' THEN 1 ELSE auth_login_limits.attempts+1 END,
        window_started_at=CASE WHEN auth_login_limits.window_started_at<=clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE auth_login_limits.window_started_at END
        RETURNING attempts`,
        [tokenHash(key)],
      );
      if (result.rows[0].attempts > max)
        throw new HttpException(
          "Demasiados intentos. Intenta de nuevo en 15 minutos.",
          429,
        );
    }
  }

  async login(
    email: string,
    password: string,
    address: string,
    previousToken: string | null,
  ) {
    const normalized = email.trim().toLowerCase();
    await this.rateLimit(normalized, address);
    const account = (
      await this.db.pool.query(
        "SELECT u.id,c.password_hash FROM auth_users u JOIN auth_credentials c ON c.user_id=u.id WHERE u.email=$1",
        [normalized],
      )
    ).rows[0];
    const matches = await verifyPassword(
      password,
      account?.password_hash ?? (await this.dummyHash),
    );
    if (!matches || !account)
      throw new UnauthorizedException("Correo o contraseña incorrectos.");
    const upgradedHash =
      needsPasswordUpgrade(account.password_hash) &&
      Buffer.byteLength(password, "utf8") <= 72
        ? await hashPassword(password)
        : null;
    return this.db.transaction(async (client) => {
      await client.query("SELECT id FROM auth_users WHERE id=$1 FOR UPDATE", [
        account.id,
      ]);
      const current = (
        await client.query(
          `${PRINCIPAL_SELECT} AND u.id=$1 AND EXISTS(SELECT 1 FROM auth_credentials c WHERE c.user_id=u.id AND c.password_hash=$2)`,
          [account.id, account.password_hash],
        )
      ).rows[0];
      if (!current)
        throw new UnauthorizedException("Correo o contraseña incorrectos.");
      if (upgradedHash)
        await client.query(
          "UPDATE auth_credentials SET password_hash=$2,updated_at=clock_timestamp() WHERE user_id=$1",
          [account.id, upgradedHash],
        );
      const token = randomBytes(32).toString("hex");
      if (previousToken)
        await client.query("DELETE FROM auth_sessions WHERE token_hash=$1", [
          tokenHash(previousToken),
        ]);
      await client.query(
        "DELETE FROM auth_sessions WHERE expires_at<=clock_timestamp()",
      );
      // Hora de PostgreSQL; el navegador no decide la vigencia de sesión.
      await client.query(
        "INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,clock_timestamp()+interval '8 hours')",
        [tokenHash(token), account.id],
      );
      return { token, user: principal(current), csrfToken: csrfToken(token) };
    });
  }

  async authenticate(token: string | null): Promise<Principal> {
    if (!token)
      throw new UnauthorizedException("Inicia sesión para continuar.");
    const result = await this.db.pool.query(
      `${PRINCIPAL_SELECT} AND EXISTS(SELECT 1 FROM auth_sessions a WHERE a.user_id=u.id AND a.token_hash=$1 AND a.expires_at>clock_timestamp())`,
      [tokenHash(token)],
    );
    if (!result.rowCount)
      throw new UnauthorizedException(
        "La sesión terminó. Inicia sesión de nuevo.",
      );
    return principal(result.rows[0]);
  }

  async logout(token: string): Promise<void> {
    await this.db.pool.query("DELETE FROM auth_sessions WHERE token_hash=$1", [
      tokenHash(token),
    ]);
  }

  // Solo CLI de preparación y pruebas. No hay endpoint de autorregistro.
  async createLocalAccount(input: {
    email: string;
    displayName: string;
    password: string;
    role: Principal["role"];
    sellerId?: string;
  }): Promise<boolean> {
    if (
      input.password.length < 15 ||
      Buffer.byteLength(input.password, "utf8") > 72
    )
      throw new Error("La contraseña no cumple la longitud permitida.");
    const hash = await hashPassword(input.password);
    return this.db.transaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(42103012)");
      if (
        input.role === "seller" &&
        !(
          await client.query("SELECT id FROM sellers WHERE id=$1 AND active", [
            input.sellerId,
          ])
        ).rowCount
      )
        throw new Error("Seller no disponible.");
      const result = await client.query(
        "INSERT INTO auth_users(email,display_name,role) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id",
        [input.email.trim().toLowerCase(), input.displayName, input.role],
      );
      if (!result.rowCount) return false;
      const userId = result.rows[0].id;
      await client.query(
        "INSERT INTO auth_credentials(user_id,password_hash) VALUES ($1,$2)",
        [userId, hash],
      );
      await client.query(
        "INSERT INTO auth_identities(provider,subject,user_id) VALUES ('local',$1::text,$1::uuid)",
        [userId],
      );
      if (input.role === "seller")
        await client.query(
          "INSERT INTO auth_seller_memberships(user_id,seller_id) VALUES ($1,$2)",
          [userId, input.sellerId],
        );
      return true;
    });
  }
}
