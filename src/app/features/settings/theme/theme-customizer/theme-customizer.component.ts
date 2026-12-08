import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzColorPickerModule } from 'ng-zorro-antd/color-picker';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSegmentedModule } from 'ng-zorro-antd/segmented';
import { normalizeHex } from '@core/services/theme/colorMath';
import { THEME_DENSITIES, THEME_MODES } from '@core/domain/models';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PALETTE_KEYS,
  THEME_LIMITS,
  type ThemePalette,
  type ThemeTypography,
  type ThemeShape,
} from '@core/domain/models';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { ThemePreviewComponent } from '../theme-preview/theme-preview.component';
@Component({
  selector: 'app-theme-customizer',
  standalone: true,
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzCardModule,
    NzColorPickerModule,
    NzInputModule,
    NzInputNumberModule,
    NzSegmentedModule,
    ThemePreviewComponent,
  ],
  templateUrl: './theme-customizer.component.html',
  styleUrl: './theme-customizer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeCustomizerComponent {
  readonly state = inject(ThemeStateService);
  readonly limits = THEME_LIMITS;
  readonly modes = THEME_MODES.map((value) => ({ value, label: value }));
  readonly densities = THEME_DENSITIES.map((value) => ({ value, label: value }));
  readonly errors = computed(() => this.state.issues().filter((issue) => issue.severity === 'error'));
  readonly warnings = computed(() => this.state.issues().filter((issue) => issue.severity === 'warning'));
  readonly paletteGroups: {
    title: string;
    keys: { key: keyof ThemePalette; label: string; hint: string }[];
  }[] = [
    {
      title: 'Surfaces',
      keys: [
        { key: 'background', label: 'Page', hint: 'The ground behind every panel' },
        { key: 'surface', label: 'Panel', hint: 'Cards, tables, the rail' },
        { key: 'elevated', label: 'Raised', hint: 'Modals, dropdowns, tooltips' },
        { key: 'border', label: 'Divider', hint: 'Softer variants are derived from it' },
      ],
    },
    {
      title: 'Text',
      keys: [
        { key: 'text', label: 'Body', hint: 'Needs 4.5:1 against the panel' },
        { key: 'textSecondary', label: 'Secondary', hint: 'Labels, units, captions' },
      ],
    },
    {
      title: 'Accent and verdicts',
      keys: [
        { key: 'primary', label: 'Accent', hint: 'Primary actions, focus, cursor' },
        { key: 'success', label: 'Proven', hint: 'Passing proofs' },
        { key: 'error', label: 'Falsified', hint: 'Counterexamples' },
        { key: 'warning', label: 'Undetermined', hint: 'Inconclusive results' },
        { key: 'info', label: 'Bounded', hint: 'Depth-limited results' },
      ],
    },
  ];
  issueFor(field: string) {
    return this.state.issues().find((issue) => issue.field === field);
  }
  color(key: keyof ThemePalette, value: string): void {
    this.state.patch({ palette: { [key]: value } });
  }
  hex(key: keyof ThemePalette, value: string): void {
    this.color(key, normalizeHex(value) ?? value.trim());
  }
}
