import { claudeClient, messageText, parseJsonText, resolveModel, claudeConfigured } from "@/lib/ai/claude";

const DEFAULT_MODEL = "claude-haiku-4-5";
const MAX_CHARS = 6000;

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

async function translateChunk(entries: Array<[string, string]>): Promise<Record<string, string>> {
  const client = claudeClient("report translation");
  const model = resolveModel("ANTHROPIC_TRANSLATE_MODEL", DEFAULT_MODEL);
  const message = await client.messages.create({
    model,
    max_tokens: 8192,
    system: `Translate each value into Latin American Spanish for an insurance client.
Use usted. Keep names, addresses, claim numbers, policy numbers, dates, and dollar amounts unchanged.
Do not add facts. Do not omit facts. Return ONLY a JSON object with the same keys.`,
    messages: [
      {
        role: "user",
        content: JSON.stringify(Object.fromEntries(entries)),
      },
    ],
  });

  const parsed = parseJsonText<Record<string, unknown>>(messageText(message));
  const out: Record<string, string> = {};
  for (const [key, original] of entries) {
    const next = parsed[key];
    out[key] = typeof next === "string" && next.trim() ? next.trim() : original;
  }
  return out;
}

export async function translateToLatinSpanish(
  parts: Record<string, string>
): Promise<Record<string, string>> {
  const entries = Object.entries(parts).filter(([, value]) => value.trim());
  if (!entries.length) return {};
  if (!claudeConfigured()) return Object.fromEntries(entries);

  const out: Record<string, string> = {};
  try {
    for (const chunk of chunkEntries(entries)) {
      Object.assign(out, await translateChunk(chunk));
    }
    return out;
  } catch {
    return Object.fromEntries(entries);
  }
}
