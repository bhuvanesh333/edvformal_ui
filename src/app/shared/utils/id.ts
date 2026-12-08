/**
 * A random id for client-only bookkeeping (React keys, in-memory row ids) —
 * never for anything security-sensitive.
 *
 * `crypto.randomUUID()` only exists in a secure context (HTTPS, or
 * `localhost`) — opening the app over a plain-HTTP LAN address (e.g. a VM's
 * network IP, exactly how this app is reached from outside the VM) leaves it
 * `undefined`, throwing "crypto.randomUUID is not a function". This falls
 * back to `crypto.getRandomValues`, which has no such restriction, and only
 * as a last resort to `Math.random` for an environment with no `crypto` at
 * all.
 */
export function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
