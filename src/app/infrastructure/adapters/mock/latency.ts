/** Simulated network latency so loading states are exercised in dev. */
const DEFAULT_DELAY_MS = 120;

export const delay = (ms: number = DEFAULT_DELAY_MS): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Resolve a value after a short simulated round trip. */
export async function simulate<T>(value: T, ms?: number): Promise<T> {
  await delay(ms);
  return value;
}
