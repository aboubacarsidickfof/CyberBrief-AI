/**
 * Lecture bornée du corps brut d'une requête webhook.
 *
 * Le corps est lu en flux et interrompu dès que la limite est dépassée, afin
 * qu'un appelant malveillant ne puisse pas saturer la mémoire du serveur.
 */
export type LimitedBodyResult =
  { ok: true; body: string } | { ok: false; reason: "too_large" | "unreadable" };

export async function readLimitedBody(
  request: Request,
  maxBytes: number,
): Promise<LimitedBodyResult> {
  const contentLength = request.headers.get("content-length");

  if (contentLength) {
    const declared = Number(contentLength);

    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, reason: "too_large" };
    }
  }

  if (!request.body) {
    return { ok: true, body: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      if (!value) {
        continue;
      }

      total += value.byteLength;

      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Flux déjà fermé.
        }

        return { ok: false, reason: "too_large" };
      }

      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "unreadable" };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, body };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}
