export type ChatRole = 'user' | 'assistant';

/**
 * An assistant turn is a sequence of parts, not one text blob: prose runs
 * interleaved with the tool calls the agent made. Capturing the tool calls as
 * their own parts (rather than discarding them into a transient status) is what
 * turns the reply from a run-on wall of narration into a structured transcript.
 */
export type ChatPart =
  | { readonly kind: 'text'; text: string }
  | { readonly kind: 'tool'; readonly tool: string };

export interface ChatMessage {
  readonly id: string;
  readonly role: ChatRole;
  /** Full reply text (all text parts concatenated); kept for storage & fallback. */
  content: string;
  /** Assistant only: ordered prose/tool parts, rendered as a structured transcript. */
  parts?: ChatPart[];
}

/**
 * Remembers the active conversation so closing/reopening the panel — or a full
 * page reload — continues the last chat. The server (SQLite) is the durable
 * source of truth; this local cache is what makes the restore instant and
 * reliable even before/without a server round-trip.
 */
const SESSION_STORAGE_KEY = 'edv-assistant-session';
const MESSAGES_STORAGE_KEY = 'edv-assistant-messages';

export const readStoredSession = (): string | null => {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
};

export const writeStoredSession = (id: string | null): void => {
  try {
    if (id) localStorage.setItem(SESSION_STORAGE_KEY, id);
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    /* storage unavailable (private window, blocked): degrade to memory-only */
  }
};

export const readStoredMessages = (): ChatMessage[] => {
  try {
    const raw = localStorage.getItem(MESSAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMessage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const writeStoredMessages = (messages: ChatMessage[]): void => {
  try {
    if (messages.length > 0) localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(messages));
    else localStorage.removeItem(MESSAGES_STORAGE_KEY);
  } catch {
    /* storage unavailable: degrade to memory-only */
  }
};

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

/**
 * Parse an SSE frame into its `event` name and decoded `data` object.
 *
 * Reads the actual `event:`/`data:` lines rather than substring-matching the raw
 * frame — otherwise a `token` frame whose text happens to contain "event: tool"
 * or "event: error" (easy in a chat *about* tools) would be misrouted, dropping
 * that text or even blanking the whole reply. Tolerates CRLF and multi-line
 * `data:` fields per the SSE spec.
 */
export function parseFrame(frame: string): {
  event: string;
  data: Record<string, unknown>;
} {
  let event = 'message';
  const dataLines: string[] = [];
  for (const raw of frame.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
  }
  let data: Record<string, unknown> = {};
  if (dataLines.length) {
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
    } catch {
      /* non-JSON data payload: leave data empty */
    }
  }
  return { event, data };
}

/**
 * Conversation state and streaming transport for the chat assistant.
 *
 * Talks to `POST {apiBaseUrl}/chat` with `stream: true`, appending each SSE
 * `token` frame to the in-flight assistant message so the reply types out live.
 * The `session_id` is kept across turns so the backend agent keeps context.
 */
/** What the agent is doing before its reply text starts arriving. */
export type ChatStatus = { kind: 'thinking' } | { kind: 'tool'; tool: string } | null;

/** The project/workspace the assistant should operate within for a turn. */
export interface ChatProjectContext {
  readonly id?: string;
  readonly name?: string;
  /** Absolute project directory on the server. */
  readonly path?: string;
  readonly workspace?: string;
}
