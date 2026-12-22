import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export async function normalizeShipmentPhoto(
  buffer: Buffer,
  mime: string,
): Promise<Buffer> {
  if (
    !buffer.length ||
    buffer.length > MAX_PHOTO_BYTES ||
    !["image/jpeg", "image/png", "image/webp"].includes(mime)
  )
    throw new BadRequestException(
      "Selecciona una fotografía JPG, PNG o WebP de máximo 5 MB.",
    );
  const looksLikeImage =
    (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP");
  if (!looksLikeImage)
    throw new BadRequestException(
      "El archivo no contiene una fotografía válida.",
    );
  try {
    const input = sharp(buffer, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const metadata = await input.metadata();
    if (
      !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error("Formato no admitido");
    // Re-encode sin EXIF/GPS; nunca se utiliza el nombre del archivo enviado.
    const normalized = await input
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer();
    if (normalized.length > MAX_PHOTO_BYTES) throw new Error("Tamaño excedido");
    return normalized;
  } catch {
    throw new BadRequestException(
      "No se pudo leer la fotografía. Usa JPG, PNG o WebP de hasta 16 megapíxeles.",
    );
  }
}
