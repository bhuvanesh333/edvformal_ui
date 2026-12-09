import type { WorkspaceFilesPort } from '@core/ports';
/** Source discovery excludes generated run/work trees and rejects incomplete listings. */
export async function projectSourcePaths(
  files: WorkspaceFilesPort,
  projectId: string,
): Promise<readonly string[]> {
  const pending = [''];
  const seen = new Set<string>();
  const paths: string[] = [];
  while (pending.length) {
    const path = pending.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const result = await files.listDirectory(projectId, path, 1);
    if (!result.ok) throw new Error(result.error.message);
    if (result.value.truncated)
      throw new Error('Source listing was truncated. Narrow the source directory before continuing.');
    for (const entry of result.value.entries) {
      if (entry.isDirectory && !/^(run|work)(\/|$)/.test(entry.path)) pending.push(entry.path);
      else if (!entry.isDirectory && /\.(sv|svh|sva|v|vh)$/i.test(entry.path)) paths.push(entry.path);
    }
  }
  return paths.sort((a, b) => a.localeCompare(b));
}
