import { normalizePath } from './image';

let activeStackMembersByNormPath = new Map<string, string[]>();

export function setActiveStackMembersMap(map: Map<string, string[]>): void {
  activeStackMembersByNormPath = map;
}

export function expandPathsWithActiveStacks(
  paths: string[],
  stackRawJpeg: boolean,
  fallbackActiveMembers?: Array<{ path: string }>
): string[] {
  if (!stackRawJpeg) return paths;
  const result = new Set<string>();
  for (const p of paths) {
    result.add(p);
    const members = activeStackMembersByNormPath.get(normalizePath(p));
    if (members) {
      for (const m of members) result.add(m);
    }
  }
  if (fallbackActiveMembers) {
    for (const m of fallbackActiveMembers) result.add(m.path);
  }
  return Array.from(result);
}
