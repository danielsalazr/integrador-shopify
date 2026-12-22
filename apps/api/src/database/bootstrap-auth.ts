import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Database } from "./database";
import { seedSellers } from "./seed";
import { AuthService } from "../modules/auth/auth.service";
import { Principal } from "../modules/auth/auth.types";
import { assertLocalDemo } from "../config";

async function bootstrap(): Promise<void> {
  assertLocalDemo();
  const db = new Database();
  const file = ".local-accounts.json";
  try {
    await seedSellers(db);
    const auth = new AuthService(db);
    let credentials: object[] = [];
    try {
      credentials = JSON.parse(await readFile(file, "utf8")) as object[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const accounts: {
      email: string;
      displayName: string;
      role: Principal["role"];
      sellerId?: string;
    }[] = [
      {
        email: "operacion@example.test",
        displayName: "Operación local",
        role: "operations",
      },
      {
        email: "seller-a@example.test",
        displayName: "Seller A local",
        role: "seller",
        sellerId: "seller-demo",
      },
      {
        email: "seller-b@example.test",
        displayName: "Seller B local",
        role: "seller",
        sellerId: "seller-b",
      },
      {
        email: "seller-c@example.test",
        displayName: "Seller C local",
        role: "seller",
        sellerId: "seller-c",
      },
    ];
    for (const account of accounts) {
      const password = randomBytes(24).toString("base64url");
      if (await auth.createLocalAccount({ ...account, password })) {
        credentials.push({ ...account, password });
        // Archivo local excluido de Git; nunca imprimir contraseñas en consola.
        await writeFile(file, JSON.stringify(credentials, null, 2), "utf8");
      }
    }
    console.log(
      "Cuentas locales preparadas. Consultar apps/api/.local-accounts.json; no se imprimen contraseñas. Las cuentas existentes no se modifican.",
    );
  } finally {
    await db.close();
  }
}
void bootstrap().catch(() => {
  console.error(
    "No se pudieron preparar las cuentas locales. Comprobar migraciones y servicios.",
  );
  process.exitCode = 1;
});
