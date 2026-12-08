export const basename = (path: string): string => path.replace(/.*\//, '');

export const dirname = (path: string): string => {
  const index = path.lastIndexOf('/');
  return index <= 0 ? '' : path.slice(0, index);
};

export const extension = (path: string): string => {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
};

export const joinPath = (...segments: readonly string[]): string =>
  segments
    .filter(Boolean)
    .map((segment, index) => (index === 0 ? segment.replace(/\/+$/, '') : segment.replace(/^\/+|\/+$/g, '')))
    .join('/');

const SV_EXTENSIONS = new Set(['sv', 'svh', 'sva']);
const VERILOG_EXTENSIONS = new Set(['v', 'vh']);

export const isSystemVerilogPath = (path: string): boolean => SV_EXTENSIONS.has(extension(path));
export const isVerilogPath = (path: string): boolean => VERILOG_EXTENSIONS.has(extension(path));
export const isHdlPath = (path: string): boolean => isSystemVerilogPath(path) || isVerilogPath(path);
