/**
 * Port: user-visible feedback.
 *
 * The domain and feature layers depend on this instead of importing antd's
 * `message`/`notification` directly, which keeps them testable and lets the
 * shell swap the presentation (toast, status bar, log sink).
 */
export interface NotificationPort {
  info(message: string): void;
  success(message: string): void;
  warning(message: string): void;
  error(message: string): void;
}
