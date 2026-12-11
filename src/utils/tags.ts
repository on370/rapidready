/**
 * Splits a comma-separated tag input string, trims segments, drops empty entries,
 * and deduplicates case-insensitively while preserving the first casing.
 */
export function parseCommaTags(raw: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(trimmed);
  }
  return result;
}
