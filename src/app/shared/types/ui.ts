/** Semantic emphasis shared by tiles, tags and readout metrics. */
export type Tone = 'success' | 'error' | 'warning' | 'info' | 'neutral';

/** Standard shape of an RTK Query result the screens consume. */
export interface QueryState {
  readonly isLoading: boolean;
  readonly isFetching: boolean;
}

/** Narrow a readonly array to a mutable copy for antd's `dataSource`. */
export const toMutable = <T>(items: readonly T[]): T[] => [...items];
