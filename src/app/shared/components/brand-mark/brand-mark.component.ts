import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { APP_CONFIG } from '@config/app.config';
import { ThemeStateService } from '@features/settings/theme-state.service';

type BrandMarkSize = 'small' | 'medium' | 'large' | 'xlarge';

const LOGO_HEIGHT: Record<BrandMarkSize, number> = { small: 26, medium: 30, large: 56, xlarge: 512 };
const AVAILABLE_LOGO_SIZES = [16, 32, 48, 64, 128, 192, 256, 512] as const;

/** Smallest baked crop that still covers the display size at up to 2x density. */
function pickLogoFile(displaySize: number): string {
  const target = displaySize * Math.min(window.devicePixelRatio || 1, 2);
  const size =
    AVAILABLE_LOGO_SIZES.find((candidate) => candidate >= target) ??
    AVAILABLE_LOGO_SIZES[AVAILABLE_LOGO_SIZES.length - 1];
  return `logo_${size}x${size}.png`;
}

@Component({
  selector: 'app-brand-mark',
  imports: [],
  templateUrl: './brand-mark.component.html',
  styleUrl: './brand-mark.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandMarkComponent {
  readonly size = input<BrandMarkSize>('small');
  readonly showVersion = input(false);
  readonly showText = input(true);

  private readonly theme = inject(ThemeStateService);
  protected readonly config = APP_CONFIG;
  protected readonly width = computed(() => LOGO_HEIGHT[this.size()]);
  protected readonly logoSrc = computed(
    () =>
      `logo/${this.theme.active().mode === 'dark' ? 'white/' : ''}${pickLogoFile(LOGO_HEIGHT[this.size()])}`,
  );
}
