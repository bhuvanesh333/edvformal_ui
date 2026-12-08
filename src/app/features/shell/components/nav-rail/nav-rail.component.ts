import { AiTextIconComponent } from '@shared/components/ai-text-icon/ai-text-icon.component';
import { ScreenIconComponent } from '@shared/components/screen-icon/screen-icon.component';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { RAIL_SCREENS, type ScreenGroup } from '@config/screens';
import { ShellStateService } from '@features/shell/shell-state.service';
const GROUP_ORDER: readonly ScreenGroup[] = [
  'project',
  'visualize',
  'apps',
  'verify',
  'setup',
  'analyze',
  'system',
];

@Component({
  selector: 'app-nav-rail',
  standalone: true,
  imports: [AiTextIconComponent, NzTooltipModule, RouterLink, RouterLinkActive, ScreenIconComponent],
  templateUrl: './nav-rail.component.html',
  styleUrl: './nav-rail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavRailComponent {
  readonly shell = inject(ShellStateService);
  readonly screens = computed(() =>
    RAIL_SCREENS.filter((screen) => !screen.app || screen.app === this.shell.app()),
  );
  /** Rail order also defines the separators between functional groups. */
  readonly grouped = computed(() =>
    GROUP_ORDER.map((group) => ({
      group,
      screens: this.screens().filter((screen) => screen.group === group),
    })).filter((entry) => entry.screens.length > 0),
  );
}
