import type { Result } from '../result/Result';

/** A `.tcl` file discovered on disk or in the recent list. */
export interface TclFileDescriptor {
  readonly path: string;
  readonly name: string;
}

/** Port: `.tcl` script discovery and persistence. */
export interface TclRepository {
  /** Recent `.tcl` files offered by the generator screen. */
  listAvailable(): Promise<Result<readonly TclFileDescriptor[]>>;
  /** Raw text of a `.tcl` file. */
  readTclText(path: string): Promise<Result<string>>;
  /** Persist a generated script — creates it if new, overwrites if it exists. */
  writeTcl(path: string, contents: string): Promise<Result<void>>;
}
