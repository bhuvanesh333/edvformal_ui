import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { readableOn, withAlpha } from '@core/services/theme/colorMath';
import type { ThemeDefinition } from '@core/domain/models';
import { themeSurfaces } from '@core/services/theme/themeDefinition';

/**
 * A miniature of the application frame, painted in a theme's own colours, so the
 * gallery shows the parts the app actually uses rather than just swatches.
 */
@Component({
  selector: 'app-theme-preview',
  standalone: true,
  templateUrl: './theme-preview.component.html',
  styleUrl: './theme-preview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemePreviewComponent {
  readonly theme = input.required<ThemeDefinition>();
  readonly surfaces = computed(() => themeSurfaces(this.theme()));
  readonly onAccent = computed(() =>
    readableOn(this.theme().palette.primary, '#ffffff', this.surfaces().background),
  );
  readonly railAccent = computed(() => withAlpha(this.theme().palette.primary, 0.9));
  readonly rowAccent = computed(() => withAlpha(this.theme().palette.primary, 0.14));
}
