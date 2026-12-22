import { scrypt, timingSafeEqual, createHash, createHmac } from "node:crypto";
import * as bcrypt from "bcryptjs";

// Lectura transitoria del formato local inicial. Las altas nuevas usan BCrypt.
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > 72)
    throw new Error(
      "La contraseña supera la longitud permitida; no se trunca.",
    );
  return bcrypt.hash(password, 12);
}
export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  const encoded = hash.startsWith("{bcrypt}") ? hash.slice(8) : hash;
  const bcryptMatch = /^\$2[aby]\$(\d{2})\$[./A-Za-z0-9]{53}$/.exec(encoded);
  if (bcryptMatch) {
    if (
      Buffer.byteLength(password, "utf8") > 72 ||
      Number(bcryptMatch[1]) < 4 ||
      Number(bcryptMatch[1]) > 16
    )
      return false;
    return bcrypt.compare(password, encoded);
  }
  const match = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(
    hash,
  );
  if (!match || password.length > 128) return false;
  return timingSafeEqual(
    await derive(password, match[1]),
    Buffer.from(match[2], "hex"),
  );
}
export function needsPasswordUpgrade(hash: string): boolean {
  const encoded = hash.startsWith("{bcrypt}") ? hash.slice(8) : hash;
  return (
    hash.startsWith("scrypt$") ||
    (/^\$2[aby]\$\d{2}\$/.test(encoded) && Number(encoded.slice(4, 6)) < 12)
  );
}
export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
export function csrfToken(token: string): string {
  return createHmac("sha256", token)
    .update("eka-session-csrf-v1")
    .digest("hex");
}
export function verifyCsrf(
  token: string,
  supplied: string | undefined,
): boolean {
  return (
    !!supplied &&
    /^[a-f0-9]{64}$/.test(supplied) &&
    timingSafeEqual(
      Buffer.from(csrfToken(token), "hex"),
      Buffer.from(supplied, "hex"),
    )
  );
}
