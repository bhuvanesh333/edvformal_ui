import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-clock-viewer-screen',
  imports: [],
  templateUrl: './clock-viewer-screen.component.html',
  styleUrl: './clock-viewer-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClockViewerScreenComponent {}
