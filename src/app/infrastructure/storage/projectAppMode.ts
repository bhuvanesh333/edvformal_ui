import type { VerificationApp } from '@core/domain/enums';
import { toVerificationApp } from '@shared/constants';
import { PreferencesStorage } from './PreferencesStorage';

const storage = new PreferencesStorage('project');

const key = (projectPath: string) => `app-mode:${projectPath}`;

/**
 * The app mode a project defaults to.
 *
 * Chosen when the project is created and updated when the operator switches
 * modes inside the app, so reopening a project lands in the lens it was last
 * worked in. Keyed by the project's own path, not the workspace's — a
 * workspace commonly holds several projects with different modes (one FPV,
 * another FCV), and keying by workspace path alone would have every project
 * in it share whichever mode was chosen most recently for any of them.
 */
export function loadProjectAppMode(projectPath: string): VerificationApp | null {
  const value = storage.read<unknown>(key(projectPath), null);
  if (value === null) return null;
  const app = toVerificationApp(value);
  // `toVerificationApp` falls back to FPV; only trust an exact match here, so a
  // stale value cannot masquerade as a deliberate choice.
  return app === value ? app : null;
}

export function saveProjectAppMode(projectPath: string, app: VerificationApp): void {
  storage.write(key(projectPath), app);
}
