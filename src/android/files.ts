/** A picker the page opens itself; Android shows its own file screen for it. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.hidden = true;
    const finish = (file: File | null) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener("change", () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener("cancel", () => finish(null), { once: true });
    // an input outside the document may be collected before the picker answers
    document.body.append(input);
    input.click();
  });
}

const MAX_COVER_BYTES = 20 * 1024 * 1024;

export type CoverRead = { ok: true; bytes: Uint8Array; mime: string } | { ok: false; error: "too_large" | "format" | "damaged" };

export async function readCover(file: File): Promise<CoverRead> {
  if (file.size > MAX_COVER_BYTES) return { ok: false, error: "too_large" };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, error: "damaged" };
  }
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return { ok: true, bytes, mime: "image/png" };
  if (head.startsWith("\xff\xd8\xff")) return { ok: true, bytes, mime: "image/jpeg" };
  if (head.startsWith("RIFF") && head.slice(8) === "WEBP") return { ok: true, bytes, mime: "image/webp" };
  return { ok: false, error: "format" };
}

export const MAX_THEME_BYTES = 48 * 1024;

export async function readTheme(file: File): Promise<{ ok: true; text: string } | { ok: false; error: "theme_size" | "theme_encoding" }> {
  if (file.size > MAX_THEME_BYTES) return { ok: false, error: "theme_size" };
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()) };
  } catch {
    return { ok: false, error: "theme_encoding" };
  }
}
