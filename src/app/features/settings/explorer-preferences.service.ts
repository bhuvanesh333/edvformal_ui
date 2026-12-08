import { Injectable, effect, signal } from '@angular/core';
import { shellStorage } from '@infra/storage/PreferencesStorage';
@Injectable({ providedIn: 'root' })
export class ExplorerPreferencesService {
  private readonly stored = shellStorage.read('chrome-visibility', {
    isRunFolderContentsVisible: false,
    hiddenExplorerPaths: ['sva_artifacts', 'props/simulator_work'],
  });
  readonly showGenerated = signal(Boolean(this.stored.isRunFolderContentsVisible));
  readonly hiddenPaths = signal<readonly string[]>(
    Array.isArray(this.stored.hiddenExplorerPaths) ? this.stored.hiddenExplorerPaths : [],
  );
  constructor() {
    effect(() => {
      const previous = shellStorage.read<Record<string, unknown>>('chrome-visibility', {});
      shellStorage.write('chrome-visibility', {
        ...previous,
        isRunFolderContentsVisible: this.showGenerated(),
        hiddenExplorerPaths: this.hiddenPaths(),
      });
    });
  }
  visible(path: string): boolean {
    return (
      this.showGenerated() ||
      (!this.hiddenPaths().includes(path) && path !== 'work' && !path.endsWith('/work'))
    );
  }
}
