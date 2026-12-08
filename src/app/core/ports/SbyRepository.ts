import type { SbyConfig } from '../domain/models';
import type { Result } from '../result/Result';

/** A `.sby` file discovered on disk or in the recent list. */
export interface SbyFileDescriptor {
  readonly path: string;
  readonly name: string;
}

/** Port: `.sby` file discovery, persistence and execution. */
export interface SbyRepository {
  /** Recent `.sby` files offered by the Open Project screen. */
  listAvailable(): Promise<Result<readonly SbyFileDescriptor[]>>;
  /** Raw text of a `.sby` file — parsing happens in the domain service. */
  readSbyText(path: string): Promise<Result<string>>;
  /** Persist a generated config. */
  writeSby(path: string, contents: string): Promise<Result<void>>;
  /** Hand the config to `sby` for execution. */
  run(config: SbyConfig): Promise<Result<void>>;
}
