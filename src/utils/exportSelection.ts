import type { LibraryImage } from '../stores/libraryStore';

export interface ExportSelectionResult {
  paths: string[];
  selectedItemCount: number;
}

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * Picks the single best source path from a RAW+JPEG stack for JPEG export:
 * prefers the first developed subfolder derivative (`stackSubfolderLabels` containing `'/'`,
 * e.g. `LR/JPG`), otherwise the companion JPEG in the same folder (`stackMembers[1]`),
 * otherwise `item.path`.
 */
function pickBestStackExportPath(item: LibraryImage): string {
  const members = item.stackMembers;
  if (!members || members.length <= 1) {
    return item.path;
  }
  const labels = item.stackSubfolderLabels;
  if (labels && labels.length > 0) {
    for (let i = 1; i < members.length; i++) {
      const lbl = labels[i - 1];
      if (lbl && lbl.includes('/')) {
        return members[i].path;
      }
    }
  }
  return members[1]?.path || item.path;
}

/**
 * Collects selected image paths in displayed grid order (rather than click order).
 * When `expandStacks` (or `preferStackJpeg`) is enabled, each selected RAW+JPEG stack
 * resolves to its single best JPEG/derivative source instead of exporting duplicate JPEGs.
 * Filter-hidden selected paths are appended at the end in selection order.
 */
export function collectSelectionForExport(
  gridItems: LibraryImage[],
  selectedPaths: ReadonlySet<string>,
  options: { expandStacks?: boolean; preferStackJpeg?: boolean }
): ExportSelectionResult {
  if (selectedPaths.size === 0) {
    return { paths: [], selectedItemCount: 0 };
  }

  const preferStackJpeg = options.preferStackJpeg ?? options.expandStacks ?? false;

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

    if (preferStackJpeg && item.stackMembers && item.stackMembers.length > 1) {
      pushUnique(pickBestStackExportPath(item));
    } else {
      pushUnique(item.path);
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
