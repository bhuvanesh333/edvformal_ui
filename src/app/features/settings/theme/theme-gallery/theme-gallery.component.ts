import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { ThemeDefinition } from '@core/domain/models';
import { duplicateTheme, serializeTheme } from '@core/services/theme/themeDefinition';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { ThemePreviewComponent } from '../theme-preview/theme-preview.component';
@Component({
  selector: 'app-theme-gallery',
  standalone: true,
  imports: [
    NzAlertModule,
    NzButtonModule,
    NzCardModule,
    NzIconModule,
    NzPopconfirmModule,
    NzTagModule,
    ThemePreviewComponent,
  ],
  templateUrl: './theme-gallery.component.html',
  styleUrl: './theme-gallery.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeGalleryComponent {
  readonly state = inject(ThemeStateService);
  duplicate(theme: ThemeDefinition): void {
    this.state.save(
      duplicateTheme(
        theme,
        `${theme.name} copy`,
        this.state.custom().map((entry) => entry.id),
      ),
    );
  }
  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      this.state.importText(await file.text());
    } catch (cause) {
      this.state.error.set(cause instanceof Error ? cause.message : 'Could not read theme file.');
    }
  }
  export(theme: ThemeDefinition): void {
    const url = URL.createObjectURL(new Blob([serializeTheme(theme)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = theme.id + '.theme.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
