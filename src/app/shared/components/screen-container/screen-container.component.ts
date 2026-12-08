import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Root wrapper every screen uses: establishes the column flex context and
 * `min-height: 0` that nested panels rely on to scroll rather than overflow.
 */
@Component({
  selector: 'app-screen-container',
  imports: [],
  templateUrl: './screen-container.component.html',
  styleUrl: './screen-container.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenContainerComponent {
  /** Padding around the screen body, below any readout header. */
  readonly padded = input(true);
}
