import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import type { ScreenIconName } from '@config/screens';

const ICONS: Readonly<Record<ScreenIconName, string>> = {
  files: 'folder-open',
  folder: 'folder-open',
  search: 'search',
  switch: 'swap',
  editor: 'code',
  plus: 'plus',
  console: 'function',
  setup: 'control',
  props: 'table',
  wave: 'field-time',
  source: 'file-text',
  schematic: 'apartment',
  tcl: 'tcl',
  grid: 'appstore',
  clock: 'clock-circle',
  loop: 'sync',
  structure: 'partition',
  coverage: 'safety-certificate',
  profiler: 'bar-chart',
  settings: 'setting',
  admin: 'tool',
};

/** Maps a screen registry icon name to its icon. */
@Component({
  selector: 'app-screen-icon',
  imports: [NzIconModule],
  templateUrl: './screen-icon.component.html',
  styleUrl: './screen-icon.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenIconComponent {
  readonly name = input.required<ScreenIconName>();
  protected readonly icon = computed(() => ICONS[this.name()]);
}
