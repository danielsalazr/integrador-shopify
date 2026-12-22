import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Request } from "express";
import {
  hashPassword,
  verifyPassword,
  csrfToken,
  verifyCsrf,
  tokenHash,
} from "../src/modules/auth/password";
import { sessionToken } from "../src/modules/auth/auth.types";
import { needsPasswordUpgrade } from "../src/modules/auth/password";
describe("Protección de credenciales y sesiones", () => {
  it("usa salts únicos y verifica contraseñas sin guardarlas en claro", async () => {
    const password = "Clave-ficticia-solo-prueba";
    const first = await hashPassword(password),
      second = await hashPassword(password);
    assert.ok(first !== second && !first.includes(password));
    assert.equal(await verifyPassword(password, first), true);
    assert.equal(await verifyPassword("incorrecta", first), false);
    assert.equal(await verifyPassword(password, "malformado"), false);
  });
  it("vincula CSRF a una sesión concreta y no acepta valores malformados", () => {
    const a = "a".repeat(64),
      b = "b".repeat(64);
    assert.equal(verifyCsrf(a, csrfToken(a)), true);
    assert.equal(verifyCsrf(a, csrfToken(b)), false);
    assert.equal(verifyCsrf(a, "x"), false);
    assert.notEqual(tokenHash(a), a);
  });
  it("acepta el vector BCrypt público de Spring y su prefijo DelegatingPasswordEncoder", async () => {
    // Vector público, no una credencial real. Fuente: documentación de Spring Security.
    const vector =
      "$2a$10$dXJ3SW6G7P50lGmMkkmwe.20cQQubK3.HZWzG3YB1tlRy.fqvM/BG";
    assert.equal(await verifyPassword("password", vector), true);
    assert.equal(await verifyPassword("password", `{bcrypt}${vector}`), true);
    assert.equal(needsPasswordUpgrade(vector), true);
  });
  it("no acepta truncamiento silencioso de contraseñas BCrypt", async () => {
    await assert.rejects(() => hashPassword("á".repeat(37)));
    const hash = await hashPassword("a".repeat(72));
    assert.equal(await verifyPassword("a".repeat(72) + "b", hash), false);
    assert.equal(needsPasswordUpgrade(hash), false);
  });
  it("solo acepta una cookie de sesión válida y nunca headers de identidad demo", () => {
    const token = "a".repeat(64);
    const request = (cookie: string) => ({ headers: { cookie } }) as Request;
    assert.equal(sessionToken(request(`other=x; eka_session=${token}`)), token);
    assert.equal(
      sessionToken(request(`eka_session=${token}; eka_session=${token}`)),
      null,
    );
    assert.equal(sessionToken(request("eka_session=invalid")), null);
  });
});
