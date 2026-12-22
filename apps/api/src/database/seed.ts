import "reflect-metadata";
import { Database } from "./database";
import { DispatchService } from "../modules/dispatch/dispatch.service";
import { assertLocalDemo } from "../config";

export async function seedSellers(db: Database): Promise<void> {
  await db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(42103010)");
    for (const [id, name] of [
      ["seller-demo", "Mayorista Demo"],
      ["seller-b", "Mayorista Ejemplo B"],
      ["seller-c", "Mayorista Ejemplo C"],
    ]) {
      await client.query(
        "INSERT INTO sellers(id,name) VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name",
        [id, name],
      );
      for (const reference of ["DEMO-001", "DEMO-002", "DEMO-003"]) {
        await client.query(
          "INSERT INTO seller_purchase_references(seller_id,reference_key) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [id, reference],
        );
      }
    }
  });
}

async function seed(): Promise<void> {
  assertLocalDemo();
  const db = new Database();
  try {
    await seedSellers(db);
    const dispatch = new DispatchService(db);
    for (let index = 1; index <= 4; index++) {
      await dispatch.createDemoOrder({
        externalId: `seed-${index}`,
        number: `DEMO-${100 + index}`,
        city: ["Bogotá", "Medellín", "Cali", "Barranquilla"][index - 1],
        totalCop: index * 96000,
        lines: [
          { sku: "DEMO-001", name: "Referencia ficticia A", quantity: 2 },
          { sku: "DEMO-002", name: "Referencia ficticia B", quantity: index },
        ],
      });
    }
    console.log(
      "Sellers y pedidos ficticios preparados. Repetir el comando conserva asignaciones y plazos.",
    );
  } finally {
    await db.close();
  }
}

if (require.main === module)
  void seed().catch(() => {
    console.error("No fue posible cargar los datos ficticios.");
    process.exitCode = 1;
  });
