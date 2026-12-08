import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { WaveformStateService } from '../../waveform-state.service';

@Component({
  selector: 'app-waveform-minimap',
  imports: [],
  templateUrl: './waveform-minimap.component.html',
  styleUrl: './waveform-minimap.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformMinimapComponent {
  readonly state = inject(WaveformStateService);
  private pointer: number | null = null;
  readonly left = computed(() => this.ratio(this.state.start()));
  readonly right = computed(() => this.ratio(this.state.end()));
  readonly windowWidth = computed(() => Math.max(3, this.right() - this.left()));
  readonly markers = computed(() =>
    this.state
      .markerPairs()
      .flatMap((pair) => [pair.a, ...(pair.b === null ? [] : [pair.b])])
      .map((time) => this.ratio(BigInt(time))),
  );
  ratio(value: bigint | string): number {
    const time = typeof value === 'string' ? BigInt(value) : value;
    const session = this.state.session();
    if (!session) return 0;
    const min = BigInt(session.minTime);
    const span = BigInt(session.maxTime) > min ? BigInt(session.maxTime) - min : 1n;
    return Math.max(0, Math.min(1000, Number(((time - min) * 10000n) / span) / 10));
  }
  down(event: PointerEvent): void {
    this.pointer = event.pointerId;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.navigate(event);
  }
  move(event: PointerEvent): void {
    if (this.pointer === event.pointerId) this.navigate(event);
  }
  up(event: PointerEvent): void {
    if (this.pointer !== event.pointerId) return;
    this.pointer = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
  private navigate(event: PointerEvent): void {
    const session = this.state.session();
    if (!session) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const min = BigInt(session.minTime);
    const span = BigInt(session.maxTime) - min;
    this.state.centerOn(min + (span * BigInt(Math.round(ratio * 10000))) / 10000n);
  }
  key(event: KeyboardEvent): void {
    const session = this.state.session();
    if (!session) return;
    switch (event.key) {
      case 'ArrowLeft':
        this.state.pan(-1);
        break;
      case 'ArrowRight':
        this.state.pan(1);
        break;
      case 'Home':
        this.state.centerOn(BigInt(session.minTime));
        break;
      case 'End':
        this.state.centerOn(BigInt(session.maxTime));
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
