import type { LibraryImage } from '../stores/libraryStore';

export type NumericOp = '=' | '>=' | '<=' | '>' | '<' | 'range';

export interface NumericFilter {
  op: NumericOp;
  value: number;
  max?: number;
}

export interface ParsedSearchQuery {
  isEmpty: boolean;
  freeText: string[];
  cameras: string[];
  lenses: string[];
  isos: NumericFilter[];
  tags: string[];
  types: string[];
  ratings: NumericFilter[];
  dates: string[];
}

export interface RawQueryToken {
  raw: string;
  prefix: string | null;
  canonicalPrefix: string | null;
  value: string;
}

const PREFIX_ALIASES: Record<string, string> = {
  camera: 'camera',
  cam: 'camera',
  lens: 'lens',
  iso: 'iso',
  tag: 'tag',
  kw: 'tag',
  type: 'type',
  rating: 'rating',
  date: 'date',
  taken: 'date',
};

/**
 * Tokenizes a raw search string, preserving quoted values such as
 * `camera:"Sony ILCE-6700"` or `"blue sky"`.
 */
export function tokenizeSearchQuery(raw: string): RawQueryToken[] {
  const tokens: RawQueryToken[] = [];
  const len = raw.length;
  let i = 0;

  while (i < len) {
    while (i < len && /\s/.test(raw[i])) i++;
    if (i >= len) break;

    const start = i;
    let buf = '';
    let inQuotes = false;

    while (i < len) {
      const ch = raw[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
        i++;
        continue;
      }
      if (!inQuotes && /\s/.test(ch)) {
        break;
      }
      buf += ch;
      i++;
    }

    const rawSlice = raw.slice(start, i);
    const colonIdx = buf.indexOf(':');

    if (colonIdx > 0) {
      const maybePrefix = buf.slice(0, colonIdx).toLowerCase();
      const canonical = PREFIX_ALIASES[maybePrefix];
      if (canonical) {
        const value = buf.slice(colonIdx + 1).trim();
        tokens.push({
          raw: rawSlice,
          prefix: maybePrefix,
          canonicalPrefix: canonical,
          value,
        });
        continue;
      }
    }

    if (buf.trim().length > 0) {
      tokens.push({
        raw: rawSlice,
        prefix: null,
        canonicalPrefix: null,
        value: buf.trim(),
      });
    }
  }

  return tokens;
}

function parseNumericFilter(val: string): NumericFilter | null {
  const s = val.trim();
  if (!s) return null;

  const rangeMatch = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (!Number.isNaN(a) && !Number.isNaN(b)) {
      return { op: 'range', value: Math.min(a, b), max: Math.max(a, b) };
    }
  }

  const cmpMatch = s.match(/^(>=|<=|>|<|=)?\s*(\d+(?:\.\d+)?)$/);
  if (cmpMatch) {
    const op = (cmpMatch[1] || '=') as NumericOp;
    const num = Number(cmpMatch[2]);
    if (!Number.isNaN(num)) {
      return { op, value: num };
    }
  }

  return null;
}

function matchNumeric(actual: number, filter: NumericFilter): boolean {
  switch (filter.op) {
    case '=':
      return actual === filter.value;
    case '>=':
      return actual >= filter.value;
    case '<=':
      return actual <= filter.value;
    case '>':
      return actual > filter.value;
    case '<':
      return actual < filter.value;
    case 'range':
      return actual >= filter.value && actual <= (filter.max ?? filter.value);
  }
}

export function parseIsoNumber(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = iso.match(/\d+/);
  if (!m) return null;
  const n = parseInt(m[0], 10);
  return Number.isNaN(n) ? null : n;
}

export function getFileExtensionLower(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const parsed: ParsedSearchQuery = {
    isEmpty: true,
    freeText: [],
    cameras: [],
    lenses: [],
    isos: [],
    tags: [],
    types: [],
    ratings: [],
    dates: [],
  };

  if (!raw || !raw.trim()) return parsed;

  const tokens = tokenizeSearchQuery(raw);
  for (const tok of tokens) {
    if (!tok.canonicalPrefix) {
      const lower = tok.value.toLowerCase();
      if (lower) parsed.freeText.push(lower);
      continue;
    }

    const val = tok.value;
    if (!val) continue;

    switch (tok.canonicalPrefix) {
      case 'camera':
        parsed.cameras.push(val.toLowerCase());
        break;
      case 'lens':
        parsed.lenses.push(val.toLowerCase());
        break;
      case 'iso': {
        const nf = parseNumericFilter(val);
        if (nf) parsed.isos.push(nf);
        break;
      }
      case 'tag':
        parsed.tags.push(val.toLowerCase());
        break;
      case 'type':
        parsed.types.push(val.replace(/^\./, '').toLowerCase());
        break;
      case 'rating': {
        const nf = parseNumericFilter(val);
        if (nf) parsed.ratings.push(nf);
        break;
      }
      case 'date':
        parsed.dates.push(val.toLowerCase());
        break;
    }
  }

  parsed.isEmpty =
    parsed.freeText.length === 0 &&
    parsed.cameras.length === 0 &&
    parsed.lenses.length === 0 &&
    parsed.isos.length === 0 &&
    parsed.tags.length === 0 &&
    parsed.types.length === 0 &&
    parsed.ratings.length === 0 &&
    parsed.dates.length === 0;

  return parsed;
}

function matchesTypeSingle(img: LibraryImage, typeFilter: string): boolean {
  if (typeFilter === 'raw') return img.is_raw === true;
  if (typeFilter === 'video' || typeFilter === 'vid') return img.is_video === true;
  const ext = getFileExtensionLower(img.name);
  if (typeFilter === 'jpg' || typeFilter === 'jpeg') {
    return ext === 'jpg' || ext === 'jpeg';
  }
  return ext === typeFilter;
}

function matchesFreeTextOnImage(
  img: LibraryImage,
  needle: string,
  normRootPrefix?: string
): boolean {
  if (img.name.toLowerCase().includes(needle)) return true;
  let relPath = img.path.replace(/\\/g, '/').toLowerCase();
  if (normRootPrefix && relPath.startsWith(normRootPrefix)) {
    relPath = relPath.slice(normRootPrefix.length);
  }
  if (relPath.includes(needle)) return true;
  if (img.camera && img.camera.toLowerCase().includes(needle)) return true;
  if (img.lens && img.lens.toLowerCase().includes(needle)) return true;
  if (img.date && img.date.toLowerCase().includes(needle)) return true;
  const tags = img.culling?.tags;
  if (tags && tags.length > 0) {
    for (let i = 0; i < tags.length; i++) {
      if (tags[i].toLowerCase().includes(needle)) return true;
    }
  }
  return false;
}

export function matchesSearchQuery(
  img: LibraryImage,
  parsed: ParsedSearchQuery,
  normRootPrefix?: string
): boolean {
  if (parsed.isEmpty) return true;

  // Camera filters (check stackMembers fallback for RAW+JPEG stacks)
  for (let i = 0; i < parsed.cameras.length; i++) {
    const cam = parsed.cameras[i];
    let matched = Boolean(img.camera && img.camera.toLowerCase().includes(cam));
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        const mCam = img.stackMembers[j].camera;
        if (mCam && mCam.toLowerCase().includes(cam)) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  // Lens filters (check stackMembers fallback for RAW+JPEG stacks)
  for (let i = 0; i < parsed.lenses.length; i++) {
    const lens = parsed.lenses[i];
    let matched = Boolean(img.lens && img.lens.toLowerCase().includes(lens));
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        const mLens = img.stackMembers[j].lens;
        if (mLens && mLens.toLowerCase().includes(lens)) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  // ISO filters (check stackMembers fallback for RAW+JPEG stacks)
  if (parsed.isos.length > 0) {
    const matchesIsoOn = (target: LibraryImage): boolean => {
      const isoNum = parseIsoNumber(target.iso);
      if (isoNum === null) return false;
      for (let i = 0; i < parsed.isos.length; i++) {
        if (!matchNumeric(isoNum, parsed.isos[i])) return false;
      }
      return true;
    };
    let matched = matchesIsoOn(img);
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        if (matchesIsoOn(img.stackMembers[j])) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  // Tag filters
  if (parsed.tags.length > 0) {
    const tags = img.culling?.tags;
    if (!tags || tags.length === 0) return false;
    for (let i = 0; i < parsed.tags.length; i++) {
      const wanted = parsed.tags[i];
      let found = false;
      for (let j = 0; j < tags.length; j++) {
        if (tags[j].toLowerCase().includes(wanted)) {
          found = true;
          break;
        }
      }
      if (!found) return false;
    }
  }

  // Type filters (check stackMembers too for RAW+JPEG stacks)
  for (let i = 0; i < parsed.types.length; i++) {
    const tf = parsed.types[i];
    let matched = matchesTypeSingle(img, tf);
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        if (matchesTypeSingle(img.stackMembers[j], tf)) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  // Rating filters
  if (parsed.ratings.length > 0) {
    const rating = img.culling?.rating || 0;
    for (let i = 0; i < parsed.ratings.length; i++) {
      if (!matchNumeric(rating, parsed.ratings[i])) return false;
    }
  }

  // Date filters (check stackMembers fallback for RAW+JPEG stacks)
  if (parsed.dates.length > 0) {
    const matchesDatesOn = (target: LibraryImage): boolean => {
      const d1 = target.date ? target.date.toLowerCase() : '';
      const d2 = target.date_modified ? target.date_modified.toLowerCase() : '';
      for (let i = 0; i < parsed.dates.length; i++) {
        const df = parsed.dates[i];
        if (!d1.includes(df) && !d2.includes(df)) return false;
      }
      return true;
    };
    let matched = matchesDatesOn(img);
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        if (matchesDatesOn(img.stackMembers[j])) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  // Free-text tokens (logical AND across tokens; OR across fields & stackMembers)
  for (let i = 0; i < parsed.freeText.length; i++) {
    const needle = parsed.freeText[i];
    let matched = matchesFreeTextOnImage(img, needle, normRootPrefix);
    if (!matched && img.stackMembers && img.stackMembers.length > 0) {
      for (let j = 0; j < img.stackMembers.length; j++) {
        if (matchesFreeTextOnImage(img.stackMembers[j], needle, normRootPrefix)) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;
  }

  return true;
}

export function formatQueryToken(prefix: string, value: string): string {
  const cleanPrefix = (PREFIX_ALIASES[prefix.toLowerCase()] || prefix.toLowerCase()).replace(/:$/, '');
  const cleanVal = value.trim();
  if (!cleanVal) return `${cleanPrefix}:`;
  if (/\s/.test(cleanVal)) {
    return `${cleanPrefix}:"${cleanVal.replace(/"/g, '')}"`;
  }
  return `${cleanPrefix}:${cleanVal}`;
}

/**
 * Inserts, replaces, or toggles (removes if identical) a prefixed token in `currentQuery`.
 * - For `tag`: multiple tags can coexist; clicking an active tag removes only that tag.
 * - For single-value prefixes (`camera`, `lens`, `type`, `iso`, `rating`, `date`):
 *   clicking the same value toggles it off; clicking a different value replaces the existing one.
 */
export function upsertQueryToken(currentQuery: string, prefix: string, value: string): string {
  const canonical = PREFIX_ALIASES[prefix.toLowerCase()] || prefix.toLowerCase().replace(/:$/, '');
  const wantedLower = value.trim().toLowerCase();
  const formatted = formatQueryToken(canonical, value);
  const tokens = tokenizeSearchQuery(currentQuery);

  const isMultiValue = canonical === 'tag';
  const out: string[] = [];
  let toggledOff = false;
  let replaced = false;

  for (const tok of tokens) {
    if (tok.canonicalPrefix === canonical) {
      if (tok.value.toLowerCase() === wantedLower) {
        toggledOff = true;
        continue; // remove (toggle off)
      }
      if (!isMultiValue) {
        if (!replaced) {
          out.push(formatted);
          replaced = true;
        }
        continue;
      }
    }
    out.push(tok.raw);
  }

  if (!toggledOff && !replaced) {
    out.push(formatted);
  }

  return out.join(' ').trim();
}

export function isQueryTokenActive(currentQuery: string, prefix: string, value: string): boolean {
  if (!currentQuery.trim()) return false;
  const canonical = PREFIX_ALIASES[prefix.toLowerCase()] || prefix.toLowerCase().replace(/:$/, '');
  const wantedLower = value.trim().toLowerCase();
  const tokens = tokenizeSearchQuery(currentQuery);
  return tokens.some(
    (tok) => tok.canonicalPrefix === canonical && tok.value.toLowerCase() === wantedLower
  );
}
