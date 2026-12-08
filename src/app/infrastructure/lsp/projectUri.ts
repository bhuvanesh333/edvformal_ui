/**
 * Translation between the two path worlds this feature straddles.
 *
 * The language server speaks absolute `file://` URIs (it reads real files off
 * disk), while everything in this UI — tabs, the explorer tree, the reveal
 * actions — addresses files by a POSIX path relative to the project root.
 * Every crossing between the two goes through here rather than being
 * open-coded at each call site, since getting it wrong in one direction
 * produces "go to definition does nothing" and in the other a tab that never
 * opens.
 */

/** `file:///abs/path` for a project-relative path. */
export function toFileUri(projectRoot: string, relativePath: string): string {
  const root = projectRoot.replace(/\/+$/, '');
  const absolute = relativePath ? `${root}/${relativePath}` : root;
  // Encode per segment: `encodeURI` would leave `#` and `?` intact, and both
  // are legal in a POSIX filename while terminating a URI's path.
  const encoded = absolute.split('/').map(encodeURIComponent).join('/');
  return `file://${encoded}`;
}

/**
 * Project-relative path for a `file://` URI, or `null` when the URI points
 * outside this project.
 *
 * `null` is a real case, not a defensive branch: a language server resolving
 * a symbol into a vendored library outside the project root returns a
 * perfectly valid location this UI simply has no tab for, and silently
 * ignoring it beats opening an empty editor on a path the explorer cannot
 * show.
 */
export function fromFileUri(projectRoot: string, uri: string): string | null {
  if (!uri.startsWith('file://')) return null;

  let absolute: string;
  try {
    absolute = decodeURIComponent(uri.slice('file://'.length));
  } catch {
    return null;
  }

  const root = projectRoot.replace(/\/+$/, '');
  if (absolute === root) return '';
  // The trailing separator matters: without it a sibling project whose root
  // merely shares a prefix (`/work/proj` vs `/work/proj-old`) would match.
  const prefix = `${root}/`;
  if (!absolute.startsWith(prefix)) return null;
  return absolute.slice(prefix.length);
}
