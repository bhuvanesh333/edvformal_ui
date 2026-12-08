import type { WorkspaceFilesPort } from '@core/ports/WorkspaceFilesPort';
import { extractModuleDeclarations } from '@shared/utils/sourceCode';
/** Find the first source declaring the configured top module, ignoring comments and strings. */
export async function findTopModulePath(
  files: WorkspaceFilesPort,
  projectId: string,
  topModule: string,
): Promise<string | null> {
  if (!topModule.trim()) return null;
  const directories = ['design', 'props'];
  const paths: string[] = [];
  while (directories.length) {
    const batch = directories.splice(0, 16);
    const listings = await Promise.all(
      batch.map((path) => files.listDirectory(projectId, path).catch(() => null)),
    );
    for (const listing of listings) {
      if (!listing?.ok) continue;
      for (const item of listing.value.entries) {
        if (item.isDirectory) directories.push(item.path);
        else if (/\.(sv|svh|v)$/i.test(item.path)) paths.push(item.path);
      }
    }
  }
  // Bound parallel reads so opening a large project does not overwhelm the server.
  for (let i = 0; i < paths.length; i += 16) {
    const batch = paths.slice(i, i + 16);
    const contents = await Promise.all(
      batch.map((path) => files.readFile(projectId, path).catch(() => null)),
    );
    const index = contents.findIndex(
      (result) => result?.ok && extractModuleDeclarations(result.value).includes(topModule),
    );
    if (index >= 0) return batch[index]!;
  }
  return null;
}
