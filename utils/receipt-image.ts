/** Error con un mensaje listo para mostrar al participante. */
export class ReceiptImageError extends Error {}

const MAX_BYTES = 10 * 1024 * 1024;

const UNREADABLE =
  "No pudimos abrir esa imagen. Si está en la nube, descárgala primero, o haz una captura de pantalla del comprobante y súbela.";

/** Tipo real según los primeros bytes: el celular a veces nombra .jpg a un HEIC. */
function detectType(bytes: Uint8Array) {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && /^(hei|hev|mif1|msf1)/.test(ascii(8, 12))) return "image/heic";
  return null;
}

async function assertDecodes(file: File) {
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve();
      image.onerror = () => reject(new ReceiptImageError(UNREADABLE));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Valida el comprobante y devuelve una copia en memoria. En Android el archivo
 * elegido es una referencia a la galería que puede dejar de estar disponible
 * antes del envío; con la copia, lo que se ve en la vista previa es lo que se sube.
 */
export async function readReceiptImage(source: File): Promise<File> {
  if (source.size > MAX_BYTES) {
    throw new ReceiptImageError("La imagen debe pesar 10 MB o menos.");
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await source.arrayBuffer();
  } catch {
    throw new ReceiptImageError(UNREADABLE);
  }
  if (buffer.byteLength === 0) throw new ReceiptImageError(UNREADABLE);

  const type = detectType(new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)));
  if (type === "image/heic") {
    throw new ReceiptImageError(
      "Esa foto está en formato HEIC y no se puede subir. Haz una captura de pantalla del comprobante y sube la captura.",
    );
  }
  if (!type) throw new ReceiptImageError("Elige una imagen JPG, PNG o WebP.");

  const file = new File([buffer], source.name, { type });
  await assertDecodes(file);
  return file;
}
