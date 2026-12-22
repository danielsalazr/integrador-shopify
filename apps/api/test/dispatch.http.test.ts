import "reflect-metadata";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { DispatchController } from "../src/modules/dispatch/dispatch.controller";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { AuthService } from "../src/modules/auth/auth.service";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
import { csrfToken } from "../src/modules/auth/password";
describe("API con identidad y servicio simulados", () => {
  let app: INestApplication, origin: string;
  let called = false;
  const sellerToken = "a".repeat(64),
    opsToken = "b".repeat(64);
  const headers = (token: string) => ({
    Cookie: `eka_session=${token}`,
    Origin: "http://127.0.0.1:4210",
    "X-CSRF-Token": csrfToken(token),
    "Content-Type": "application/json",
  });
  before(async () => {
    process.env.LOCAL_DEMO_MODE = "true";
    process.env.NODE_ENV = "test";
    const module = await Test.createTestingModule({
      controllers: [DispatchController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            authenticate: async (token: string | null) => {
              if (![sellerToken, opsToken].includes(token ?? ""))
                throw new UnauthorizedException();
              return {
                id: "user-test",
                displayName: "Usuario ficticio",
                role: token === opsToken ? "operations" : "seller",
                sellerId: token === sellerToken ? "seller-b" : null,
                sellerName: "Seller ficticio",
              };
            },
          },
        },
        {
          provide: DispatchService,
          useValue: {
            snapshot: async (sellerId?: string) => ({
              serverNow: 1,
              orders: [{ sellerId: sellerId ?? "all" }],
            }),
            createDemoOrder: async () => {
              called = true;
              return { orderId: "fake" };
            },
            acceptOffer: async () => ({ accepted: false, replayed: false }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        validationError: { target: false, value: false },
      }),
    );
    app.useGlobalFilters(new SafeErrorFilter());
    await app.listen(0, "127.0.0.1");
    origin = await app.getUrl();
  });
  after(async () => {
    await app?.close();
  });
  it("exige sesión y no permite utilizar X-Demo-Actor como acceso", async () => {
    assert.equal(
      (
        await fetch(`${origin}/api/seller/orders`, {
          headers: { "X-Demo-Actor": "seller-demo" },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(`${origin}/api/operations/orders`, {
          headers: headers(sellerToken),
        })
      ).status,
      403,
    );
  });
  it("usa el seller de la sesión e ignora la identidad del navegador", async () => {
    const response = await fetch(`${origin}/api/seller/orders`, {
      headers: { ...headers(sellerToken), "X-Demo-Actor": "operations" },
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).orders[0].sellerId, "seller-b");
  });
  it("valida campos inesperados y referencias duplicadas antes de crear", async () => {
    const line = { sku: "DEMO-001", name: "Referencia ficticia", quantity: 1 };
    for (const extra of [
      { lines: [], unexpected: "x" },
      { lines: [line, line] },
    ]) {
      const response = await fetch(`${origin}/api/demo/orders`, {
        method: "POST",
        headers: headers(opsToken),
        body: JSON.stringify({
          externalId: "test",
          number: "DEMO-1",
          city: "Ciudad ficticia",
          totalCop: 1,
          ...extra,
        }),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(called, false);
  });
  it("rechaza la escritura sin CSRF y devuelve conflicto si la oferta ya no aplica", async () => {
    const url = `${origin}/api/seller/offers/11111111-1111-4111-8111-111111111111/accept`;
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers: {
            Cookie: `eka_session=${sellerToken}`,
            Origin: "http://127.0.0.1:4210",
          },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(url, { method: "POST", headers: headers(sellerToken) }))
        .status,
      409,
    );
  });
  it("rechaza orígenes externos aun con una sesión válida", async () => {
    const response = await fetch(`${origin}/api/seller/orders`, {
      headers: { ...headers(sellerToken), Origin: "https://untrusted.example" },
    });
    assert.equal(response.status, 403);
  });
});
