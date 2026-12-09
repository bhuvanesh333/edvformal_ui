import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
const EXTENSION_ICONS: readonly (readonly [RegExp, string, string])[] = [
  [/\.(sv|svh|sva)$/i, 'thunderbolt', '#4fc1ff'],
  [/\.(v|vh)$/i, 'thunderbolt', '#8bc34a'],
  [/\.sby$/i, 'experiment', '#c586c0'],
  [/\.tcl$/i, 'setting', '#dcb67a'],
  [/\.ys$/i, 'apartment', '#e8a33d'],
  [/\.(vcd|yw|fst)$/i, 'fund-projection-screen', '#4ec9b0'],
  [/\.smt2$/i, 'fund-projection-screen', '#569cd6'],
  [/\.(md|markdown)$/i, 'file-markdown', '#519aba'],
  [/\.(json|toml|ya?ml|ini|cfg)$/i, 'setting', '#cbcb41'],
  [/\.(log|txt)$/i, 'file-text', '#a0a0a0'],
  [/\.(zip|gz|tar)$/i, 'file-zip', '#d4a72c'],
];

export function fileIconFor(name: string): { type: string; color: string } {
  const found = EXTENSION_ICONS.find(([pattern]) => pattern.test(name));
  return found ? { type: found[1], color: found[2] } : { type: 'file', color: '#a0a0a0' };
}
export function folderIconFor(expanded: boolean): { type: string; color: string } {
  return { type: expanded ? 'folder-open' : 'folder', color: '#dcb67a' };
}
@Component({
  selector: 'app-file-icons',
  imports: [NzIconModule],
  templateUrl: './file-icons.component.html',
  styleUrl: './file-icons.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileIconsComponent {
  readonly name = input('');
  readonly directory = input(false);
  readonly expanded = input(false);
  readonly icon = computed(() =>
    this.directory() ? folderIconFor(this.expanded()) : fileIconFor(this.name()),
  );
}
