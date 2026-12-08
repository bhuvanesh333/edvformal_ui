import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { WAVE_ROW_HEIGHT, WAVE_RULER_HEIGHT } from '@features/waveform/renderers/waveformLayout';
import type { SignalRadix, WaveformTrack } from '@core/domain/models/waveform';
import { RtlNavigationService } from '../../rtl-navigation.service';
import { WaveformStateService } from '@features/waveform/waveform-state.service';

@Component({
  selector: 'app-wave-list-panel',
  standalone: true,
  imports: [NzButtonModule, NzEmptyModule, NzIconModule],
  templateUrl: './wave-list-panel.component.html',
  styleUrl: './wave-list-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveListPanelComponent {
  readonly state = inject(WaveformStateService);
  readonly rtl = inject(RtlNavigationService);
  readonly context = signal<{ x: number; y: number; track: WaveformTrack } | null>(null);
  readonly menu = viewChild<ElementRef<HTMLDivElement>>('contextMenu');
  readonly rowHeight = WAVE_ROW_HEIGHT;
  readonly rulerHeight = WAVE_RULER_HEIGHT;
  readonly radixLabels: Record<SignalRadix, string> = {
    hex: 'Hexadecimal',
    decimal: 'Decimal',
    binary: 'Binary',
    ascii: 'ASCII',
  };
  readonly radices: readonly SignalRadix[] = ['hex', 'decimal', 'binary', 'ascii'];
  private contextOrigin: HTMLElement | null = null;
  openContext(event: MouseEvent, track: WaveformTrack): void {
    event.preventDefault();
    event.stopPropagation();
    this.showMenu(event.clientX, event.clientY, track, event.currentTarget as HTMLElement);
  }
  private showMenu(x: number, y: number, track: WaveformTrack, origin: HTMLElement): void {
    this.contextOrigin = origin;
    if (!this.state.highlightedIds().includes(track.signal.id)) this.state.highlight(track.signal.id);
    this.context.set({
      x: Math.max(5, Math.min(window.innerWidth - 190, x)),
      y: Math.max(5, Math.min(window.innerHeight - 260, y)),
      track,
    });
    queueMicrotask(() => this.menu()?.nativeElement.querySelector('button')?.focus());
  }
  key(event: KeyboardEvent, track: WaveformTrack): void {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const origin = event.currentTarget as HTMLElement;
      const rect = origin.getBoundingClientRect();
      this.showMenu(rect.left + 15, rect.bottom, track, origin);
    }
  }
  radix(track: WaveformTrack, value: SignalRadix | ''): void {
    this.state.setSignalRadix(track.signal.id, value);
    this.closeMenu(true);
  }
  lookup(track: WaveformTrack): void {
    this.closeMenu(true);
    void this.rtl.lookup(track);
  }
  menuKey(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      this.closeMenu();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = Array.from(
      this.menu()?.nativeElement.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  }
  @HostListener('window:click') closeMenu(restore = false): void {
    if (!this.context()) return;
    this.context.set(null);
    if (restore) this.contextOrigin?.focus();
  }
  @HostListener('window:keydown.escape') escape(): void {
    this.closeMenu(true);
  }
  highlight(event: Event, id: number): void {
    const extend =
      (event instanceof MouseEvent || event instanceof KeyboardEvent) && (event.ctrlKey || event.metaKey);
    this.state.highlight(id, extend);
  }
  drag(event: DragEvent, id: number): void {
    const ids = this.state.highlightedIds().includes(id) ? this.state.highlightedIds() : [id];
    event.dataTransfer?.setData('application/x-edv-signal-ids', ids.join(','));
  }
  drop(event: DragEvent, beforeId: number): void {
    event.preventDefault();
    const text = event.dataTransfer?.getData('application/x-edv-signal-ids');
    if (!text) return;
    const ids = text.split(',').map(Number).filter(Number.isFinite);
    let index = this.state.selectedIds().indexOf(beforeId);
    for (const id of ids) this.state.moveSignal(id, index++);
  }
}
