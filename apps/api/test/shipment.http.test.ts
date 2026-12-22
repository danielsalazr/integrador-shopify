import "reflect-metadata";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ShipmentController } from "../src/modules/shipments/shipment.controller";
import { ShipmentService } from "../src/modules/shipments/shipment.service";
import { AuthService } from "../src/modules/auth/auth.service";
import { SafeErrorFilter } from "../src/common/safe-error.filter";
import { csrfToken } from "../src/modules/auth/password";
describe("Rutas de despacho con proveedores simulados", () => {
  let app: INestApplication,
    origin: string,
    called = false;
  const token = "a".repeat(64),
    id = "11111111-1111-4111-8111-111111111111";
  const headers = {
    Cookie: `eka_session=${token}`,
    Origin: "http://127.0.0.1:4210",
    "X-CSRF-Token": csrfToken(token),
  };
  before(async () => {
    process.env.LOCAL_DEMO_MODE = "true";
    process.env.NODE_ENV = "test";
    const module = await Test.createTestingModule({
      controllers: [ShipmentController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            authenticate: async (value: string) => {
              if (value !== token) throw new UnauthorizedException();
              return {
                id: "user-test",
                role: "seller",
                sellerId: "seller-demo",
              };
            },
          },
        },
        {
          provide: ShipmentService,
          useValue: {
            detail: async () => ({ version: 1 }),
            save: async () => {
              called = true;
              return { version: 1 };
            },
            uploadPhoto: async () => {
              called = true;
              return { version: 2 };
            },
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
      }),
    );
    app.useGlobalFilters(new SafeErrorFilter());
    await app.listen(0, "127.0.0.1");
    origin = await app.getUrl();
  });
  after(async () => {
    await app?.close();
  });
  it("exige sesión y CSRF antes de procesar una fotografía", async () => {
    assert.equal(
      (await fetch(`${origin}/api/orders/${id}/shipment`)).status,
      401,
    );
    const body = new FormData();
    body.append("version", "1");
    body.append(
      "photo",
      new Blob(["fake"], { type: "image/jpeg" }),
      "fake.jpg",
    );
    assert.equal(
      (
        await fetch(`${origin}/api/orders/${id}/shipment/photo`, {
          method: "POST",
          headers: { Cookie: headers.Cookie, Origin: headers.Origin },
          body,
        })
      ).status,
      403,
    );
    assert.equal(called, false);
  });
  it("valida versión y líneas del borrador sin llamar al servicio", async () => {
    const response = await fetch(`${origin}/api/orders/${id}/shipment/draft`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ version: -1, lines: [], unexpected: true }),
    });
    assert.equal(response.status, 400);
    assert.equal(called, false);
  });
  it("rechaza multipart sin foto y límite de tamaño excedido", async () => {
    const empty = new FormData();
    empty.append("version", "1");
    assert.equal(
      (
        await fetch(`${origin}/api/orders/${id}/shipment/photo`, {
          method: "POST",
          headers,
          body: empty,
        })
      ).status,
      400,
    );
    const large = new FormData();
    large.append("version", "1");
    large.append(
      "photo",
      new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/jpeg" }),
      "large.jpg",
    );
    assert.equal(
      (
        await fetch(`${origin}/api/orders/${id}/shipment/photo`, {
          method: "POST",
          headers,
          body: large,
        })
      ).status,
      413,
    );
    assert.equal(called, false);
  });
});
