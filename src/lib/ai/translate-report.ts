import { claudeClient, messageText, parseJsonText, resolveModel, claudeConfigured } from "@/lib/ai/claude";

const DEFAULT_MODEL = "claude-haiku-4-5";
const MAX_CHARS = 3500;
const CONCURRENCY = 3;
const PART_MARK = "\u001f";

export type TranslateReportResult = {
  values: Record<string, string>;
  ok: boolean;
};

function splitValue(value: string): string[] {
  if (value.length <= MAX_CHARS) return [value];
  const parts: string[] = [];
  let rest = value;
  while (rest.length > MAX_CHARS) {
    let cut = rest.lastIndexOf("\n", MAX_CHARS);
    if (cut < MAX_CHARS / 2) cut = rest.lastIndexOf(" ", MAX_CHARS);
    if (cut < MAX_CHARS / 2) cut = MAX_CHARS;
    const piece = rest.slice(0, cut).trim();
    if (piece) parts.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.length ? parts : [value];
}

export function expandTranslationEntries(parts: Record<string, string>): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(parts)) {
    const text = value.trim();
    if (!text) continue;
    const pieces = splitValue(text);
    if (pieces.length === 1) {
      entries.push([key, pieces[0]]);
      continue;
    }
    pieces.forEach((piece, index) => {
      entries.push([`${key}${PART_MARK}${index}`, piece]);
    });
  }
  return entries;
}

export function collapseTranslationEntries(
  original: Record<string, string>,
  translated: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(original)) {
    if (!value.trim()) continue;
    const pieces = splitValue(value.trim());
    if (pieces.length === 1) {
      out[key] = translated[key] || value;
      continue;
    }
    const joined = pieces
      .map((_, index) => translated[`${key}${PART_MARK}${index}`] || pieces[index])
      .join("\n");
    out[key] = joined.trim() || value;
  }
  return out;
}

function chunkEntries(entries: Array<[string, string]>): Array<Array<[string, string]>> {
  const chunks: Array<Array<[string, string]>> = [];
  let current: Array<[string, string]> = [];
  let size = 0;
  for (const entry of entries) {
    const next = entry[1].length;
    if (current.length && size + next > MAX_CHARS) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(entry);
    size += next;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return out;
}

function readTranslatedJson(text: string): Record<string, unknown> {
  try {
    return parseJsonText<Record<string, unknown>>(text);
  } catch {
    const compact = text.replace(/,\s*([}\]])/g, "$1");
    return parseJsonText<Record<string, unknown>>(compact);
  }
}

async function translateChunk(entries: Array<[string, string]>): Promise<Record<string, string>> {
  const client = claudeClient("report translation");
  const model = resolveModel("ANTHROPIC_TRANSLATE_MODEL", DEFAULT_MODEL);
  const message = await client.messages.create({
    model,
    max_tokens: 8192,
    system: `Translate each value into Latin American Spanish for an insurance client.
Use usted. Keep names, addresses, claim numbers, policy numbers, dates, and dollar amounts unchanged.
Keep every JSON key exactly as given. Do not translate the keys.
Do not add facts. Do not omit facts. Return ONLY a JSON object with the same keys.`,
    messages: [
      {
        role: "user",
        content: JSON.stringify(Object.fromEntries(entries)),
      },
    ],
  });

  if (message.stop_reason === "max_tokens") {
    throw new Error("translation truncated");
  }

  const parsed = readTranslatedJson(messageText(message));
  const out: Record<string, string> = {};
  for (const [key, original] of entries) {
    const next = parsed[key];
    out[key] = typeof next === "string" && next.trim() ? next.trim() : original;
  }
  return out;
}

async function translateChunkWithRetry(entries: Array<[string, string]>): Promise<Record<string, string>> {
  try {
    return await translateChunk(entries);
  } catch (first) {
    if (entries.length === 1) {
      try {
        return await translateChunk(entries);
      } catch (second) {
        console.error("[BLACKBOX] report translation failed", second instanceof Error ? second.message : "unknown");
        return Object.fromEntries(entries);
      }
    }
    console.error("[BLACKBOX] report translation chunk failed, retrying one field at a time", first instanceof Error ? first.message : "unknown");
    const out: Record<string, string> = {};
    for (const entry of entries) {
      Object.assign(out, await translateChunkWithRetry([entry]));
    }
    return out;
  }
}

export async function translateReportParts(parts: Record<string, string>): Promise<TranslateReportResult> {
  const originals = Object.fromEntries(
    Object.entries(parts).filter(([, value]) => value.trim()).map(([key, value]) => [key, value])
  );
  if (!Object.keys(originals).length) return { values: {}, ok: true };
  if (!claudeConfigured()) return { values: originals, ok: false };

  const expanded = expandTranslationEntries(originals);
  try {
    const chunks = chunkEntries(expanded);
    const translatedChunks = await mapPool(chunks, CONCURRENCY, (chunk) => translateChunkWithRetry(chunk));
    const translated = Object.assign({}, ...translatedChunks) as Record<string, string>;
    const values = collapseTranslationEntries(originals, translated);
    const unchanged = Object.entries(originals).every(
      ([key, original]) => (values[key] ?? original).trim() === original.trim()
    );
    return { values, ok: !unchanged };
  } catch (err) {
    console.error("[BLACKBOX] report translation failed", err instanceof Error ? err.message : "unknown");
    return { values: originals, ok: false };
  }
}

export async function translateToLatinSpanish(
  parts: Record<string, string>
): Promise<Record<string, string>> {
  const result = await translateReportParts(parts);
  return result.values;
}
