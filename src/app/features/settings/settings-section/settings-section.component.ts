import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-settings-section',
  standalone: true,
  imports: [],
  templateUrl: './settings-section.component.html',
  styleUrl: './settings-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSectionComponent {
  readonly title = input('');
}
