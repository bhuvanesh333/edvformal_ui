import type { WorkspaceFilesPort } from '@core/ports';
/** Re-read each file before replacement so unrelated external edits are preserved. */
export async function replaceSearchMatches(
  files: WorkspaceFilesPort,
  projectId: string,
  paths: readonly string[],
  query: string,
  replacement: string,
  matchCase = false,
  isRegex = false,
): Promise<{ changed: readonly string[]; failed: readonly string[] }> {
  if (!query) return { changed: [], failed: [] };
  const pattern = new RegExp(
    isRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    matchCase ? 'g' : 'gi',
  );
  const changed: string[] = [],
    failed: string[] = [];
  for (const path of new Set(paths)) {
    try {
      const read = await files.readFile(projectId, path);
      if (!read.ok) {
        failed.push(path);
        continue;
      }
      pattern.lastIndex = 0;
      const next = read.value.replace(pattern, replacement);
      if (next === read.value) continue;
      const written = await files.writeFile(projectId, path, next);
      (written.ok ? changed : failed).push(path);
    } catch {
      failed.push(path);
    }
  }
  return { changed, failed };
}
