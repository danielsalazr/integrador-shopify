export function orderWarehouse(): string {
  const warehouse = process.env.SIESA_ORDER_WAREHOUSE ?? "104";
  if (!/^[A-Za-z0-9]{1,5}$/.test(warehouse)) throw new Error("Bodega de pedidos Siesa inválida.");
  return warehouse;
}

export function applyOrderWarehouse(input: unknown): unknown {
  const warehouse = orderWarehouse();
  const copy = structuredClone(input) as Record<string, unknown> | null;
  const lines = copy?.["Movto Pedidos comercial"];
  if (!Array.isArray(lines)) throw new Error("Faltan los movimientos del pedido.");
  for (const line of lines) {
    if (!line || typeof line !== "object" || Array.isArray(line)) throw new Error("Movimiento inválido.");
    line.f431_id_bodega = warehouse;
  }
  return copy;
}
