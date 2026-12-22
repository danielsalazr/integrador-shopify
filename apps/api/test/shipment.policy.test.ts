import { describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { validateShipmentLines } from "../src/modules/shipments/shipment.policy";
import {
  normalizeShipmentPhoto,
  MAX_PHOTO_BYTES,
} from "../src/modules/shipments/shipment.photo";
describe("Relación de despacho y fotografías", () => {
  const required = [
    { id: "1", quantity: 2 },
    { id: "2", quantity: 3 },
  ];
  it("permite borrador parcial y confirma solo cantidades completas", () => {
    const partial = [
      { lineId: "1", quantity: 1 },
      { lineId: "2", quantity: 0 },
    ];
    assert.doesNotThrow(() => validateShipmentLines(required, partial));
    assert.throws(() => validateShipmentLines(required, partial, true));
    assert.doesNotThrow(() =>
      validateShipmentLines(
        required,
        [
          { lineId: "2", quantity: 3 },
          { lineId: "1", quantity: 2 },
        ],
        true,
      ),
    );
  });
  it("rechaza líneas ajenas, duplicadas, faltantes y cantidades excesivas o fraccionarias", () => {
    for (const supplied of [
      [{ lineId: "1", quantity: 2 }],
      [
        { lineId: "1", quantity: 2 },
        { lineId: "1", quantity: 2 },
      ],
      [
        { lineId: "1", quantity: 2 },
        { lineId: "3", quantity: 3 },
      ],
      [
        { lineId: "1", quantity: 3 },
        { lineId: "2", quantity: 3 },
      ],
      [
        { lineId: "1", quantity: 1.5 },
        { lineId: "2", quantity: 3 },
      ],
    ])
      assert.throws(() => validateShipmentLines(required, supplied));
  });
  it("normaliza a JPEG limitado y elimina metadatos", async () => {
    const image = await sharp({
      create: { width: 2000, height: 20, channels: 3, background: "#004a8e" },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Artist: "Prueba ficticia" } } })
      .toBuffer();
    const output = await normalizeShipmentPhoto(image, "image/jpeg");
    const metadata = await sharp(output).metadata();
    assert.equal(metadata.format, "jpeg");
    assert.equal(metadata.width, 1600);
    assert.equal(metadata.exif, undefined);
  });
  it("rechaza contenido disfrazado, imagen dañada, mime no permitido y exceso de tamaño", async () => {
    await assert.rejects(() =>
      normalizeShipmentPhoto(Buffer.from("<svg/>"), "image/jpeg"),
    );
    await assert.rejects(() =>
      normalizeShipmentPhoto(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]),
        "image/png",
      ),
    );
    await assert.rejects(() =>
      normalizeShipmentPhoto(Buffer.from("text"), "text/plain"),
    );
    await assert.rejects(() =>
      normalizeShipmentPhoto(Buffer.alloc(MAX_PHOTO_BYTES + 1), "image/jpeg"),
    );
  });
});
