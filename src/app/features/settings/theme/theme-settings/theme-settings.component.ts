import { ThemeStateService } from '@features/settings/theme-state.service';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeCustomizerComponent } from '../theme-customizer/theme-customizer.component';
import { ThemeGalleryComponent } from '../theme-gallery/theme-gallery.component';
@Component({
  selector: 'app-theme-settings',
  standalone: true,
  imports: [ThemeGalleryComponent, ThemeCustomizerComponent],
  templateUrl: './theme-settings.component.html',
  styleUrl: './theme-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeSettingsComponent {
  readonly state = inject(ThemeStateService);
}
