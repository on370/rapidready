import type { LibraryImage } from '../stores/libraryStore';

export interface ExportSelectionResult {
  paths: string[];
  selectedItemCount: number;
}

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * Collects selected image paths in displayed grid order (rather than click order),
 * optionally expanding RAW+JPEG stacks and appending any filter-hidden selected paths
 * at the end while deduplicating case-/slash-insensitively.
 */
export function collectSelectionForExport(
  gridItems: LibraryImage[],
  selectedPaths: ReadonlySet<string>,
  options: { expandStacks: boolean }
): ExportSelectionResult {
  if (selectedPaths.size === 0) {
    return { paths: [], selectedItemCount: 0 };
  }

  const selectedNormSet = new Set<string>();
  for (const p of selectedPaths) {
    if (p) selectedNormSet.add(normalizePathKey(p));
  }

  const matchedSelectedNorms = new Set<string>();
  const emittedNorms = new Set<string>();
  const paths: string[] = [];
  let selectedItemCount = 0;

  const pushUnique = (p: string) => {
    if (!p) return;
    const key = normalizePathKey(p);
    if (!emittedNorms.has(key)) {
      emittedNorms.add(key);
      paths.push(p);
    }
  };

  // 1. Walk displayed grid items in grid sort order
  for (const item of gridItems) {
    const itemKey = normalizePathKey(item.path);
    if (!selectedNormSet.has(itemKey)) continue;

    selectedItemCount++;
    matchedSelectedNorms.add(itemKey);

    pushUnique(item.path);
    if (options.expandStacks && item.stackMembers && item.stackMembers.length > 0) {
      for (const member of item.stackMembers) {
        pushUnique(member.path);
      }
    }
  }

  // 2. Append any selected paths currently hidden by active filters in selection order
  for (const p of selectedPaths) {
    if (!p) continue;
    const key = normalizePathKey(p);
    if (matchedSelectedNorms.has(key)) continue;
    matchedSelectedNorms.add(key);
    selectedItemCount++;
    pushUnique(p);
  }

  return { paths, selectedItemCount };
}
