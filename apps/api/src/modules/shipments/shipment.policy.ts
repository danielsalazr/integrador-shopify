import { BadRequestException } from "@nestjs/common";
export interface RequiredShipmentLine {
  id: string;
  quantity: number;
}
export function shipmentRequirements() {
  const required = process.env.SHIPMENT_REQUIRE_EVIDENCE === "true";
  return { carrier: required, trackingNumber: required, photo: required };
}
export function validateShipmentLines(
  required: RequiredShipmentLine[],
  supplied: { lineId: string; quantity: number }[],
  complete = false,
): void {
  const requested = new Map(required.map((line) => [line.id, line.quantity]));
  if (
    required.length === 0 ||
    supplied.length !== requested.size ||
    new Set(supplied.map((line) => line.lineId)).size !== supplied.length
  )
    throw new BadRequestException(
      "La relación debe incluir cada línea del pedido una sola vez.",
    );
  for (const line of supplied) {
    const quantity = requested.get(line.lineId);
    if (
      quantity === undefined ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 0 ||
      line.quantity > quantity
    )
      throw new BadRequestException(
        "La relación contiene referencias o cantidades que no corresponden al pedido.",
      );
    if (complete && line.quantity !== quantity)
      throw new BadRequestException(
        "Este piloto confirma únicamente el despacho completo del pedido.",
      );
  }
}
