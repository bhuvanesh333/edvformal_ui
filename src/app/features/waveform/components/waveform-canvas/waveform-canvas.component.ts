import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { WebGlWaveformRenderer } from '@features/waveform/renderers/WebGlWaveformRenderer';
import { paintWaveform } from '@features/waveform/renderers/canvasWaveformRenderer';
import { WAVE_ROW_HEIGHT, WAVE_RULER_HEIGHT, xToTime } from '@features/waveform/renderers/waveformLayout';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { captureWaveformImage, type WaveformCapture } from '../../snapshots/captureWaveform';
import { formatSimulationTime } from '@core/services/waveform/waveformTime';
import type { WaveformPalette } from '../../renderers/waveformLayout';
@Component({
  selector: 'app-waveform-canvas',
  standalone: true,
  imports: [],
  templateUrl: './waveform-canvas.component.html',
  styleUrl: './waveform-canvas.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformCanvasComponent {
  readonly state = inject(WaveformStateService);
  readonly theme = inject(ThemeStateService);
  readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  readonly gpuCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('gpuCanvas');
  readonly gpuAvailable = signal(false);
  private gpu: WebGlWaveformRenderer | null = null;
  private gpuDrawn = false;
  readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  readonly width = signal(1000);
  readonly ready = signal(false);
  readonly scrollTop = signal(0);
  readonly viewportHeight = signal(200);
  readonly gpuTracks = computed(() => {
    const changes = this.state.changes();
    return this.state.tracks().map((track, row) => ({
      row,
      width: track.signal.width,
      bitTrack: track.bit !== null,
      changes: changes[track.key] ?? [],
    }));
  });
  readonly palette = computed<WaveformPalette>(() => {
    const p = this.theme.active().palette;
    return {
      background: p.background,
      rulerBackground: p.surface,
      foreground: p.text,
      secondary: p.textSecondary,
      muted: p.textSecondary,
      grid: p.border,
      accent: p.primary,
      positive: p.success,
      signal: p.success,
      danger: p.error,
      surface: p.surface,
      onAccent: p.background,
    };
  });
  readonly height = computed(() =>
    Math.max(200, WAVE_RULER_HEIGHT + this.state.tracks().length * WAVE_ROW_HEIGHT),
  );
  constructor() {
    let observer: ResizeObserver | null = null;
    let scroller: HTMLElement | null = null;
    const onScroll = () => this.scrollTop.set(scroller?.scrollTop ?? 0);
    afterNextRender(() => {
      observer = new ResizeObserver(() => {
        const width = Math.max(1, Math.floor(this.host().nativeElement.clientWidth));
        this.width.set(width);
        if (scroller) this.viewportHeight.set(Math.max(1, scroller.clientHeight));
        this.state.pixelWidth.set(width);
      });
      observer.observe(this.host().nativeElement);
      scroller = this.host().nativeElement.closest('.wave-scroll');
      if (scroller) {
        observer.observe(scroller);
        scroller.addEventListener('scroll', onScroll, { passive: true });
        this.viewportHeight.set(Math.max(1, scroller.clientHeight));
        onScroll();
      }

      this.gpu = WebGlWaveformRenderer.create(this.gpuCanvas().nativeElement, {
        contextLost: () => this.gpuAvailable.set(false),
        contextRestored: () => this.gpuAvailable.set(true),
      });
      this.gpuAvailable.set(Boolean(this.gpu));
      this.ready.set(true);
    });
    inject(DestroyRef).onDestroy(() => {
      this.gpu?.dispose();
      observer?.disconnect();
      scroller?.removeEventListener('scroll', onScroll);
    });
    effect(() => {
      const tracks = this.state.tracks();
      const changes = this.state.changes();
      const start = this.state.start();
      const end = this.state.end();
      const cursor = this.state.cursor();
      const bookmarks = this.state.bookmarks();
      const session = this.state.session();
      const radix = this.state.radix();
      const radixById = this.state.radixById();
      const groupColors = this.state.groupColors();
      const markers = this.state.markerPairs().map((pair) => ({
        index: pair.index,
        a: BigInt(pair.a),
        b: pair.b === null ? null : BigInt(pair.b),
      }));
      const theme = this.theme.active();
      const width = this.width();
      const height = Math.min(this.height(), this.viewportHeight());
      const scrollTop = this.scrollTop();
      if (!this.ready()) return;
      const canvas = this.canvas().nativeElement;
      const gpuCanvas = this.gpuCanvas().nativeElement;
      const gpuAvailable = this.gpuAvailable() && this.state.rendererPreference() !== 'canvas2d';
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      gpuCanvas.width = canvas.width;
      gpuCanvas.height = canvas.height;
      gpuCanvas.style.width = width + 'px';
      gpuCanvas.style.height = height + 'px';
      let gpuDrawn = false;
      if (gpuAvailable && this.gpu) {
        this.gpu.resize();
        gpuDrawn = this.gpu.render({
          tracks: this.gpuTracks(),
          viewStart: start,
          viewEnd: end,
          scrollTop,
          width,
          height,
          signal: theme.palette.success,
          muted: theme.palette.textSecondary,
          danger: theme.palette.error,
          surface: theme.palette.surface,
        });
      }
      this.gpuDrawn = gpuDrawn;
      gpuCanvas.style.visibility = gpuDrawn ? 'visible' : 'hidden';
      const context = canvas.getContext('2d');
      if (!context) return;
      context.scale(ratio, ratio);
      context.clearRect(0, 0, width, height);
      const p = theme.palette;
      paintWaveform(
        context,
        {
          tracks,
          changesByKey: changes,
          viewStart: start,
          viewEnd: end,
          width,
          height,
          scrollTop,
          timescale: session?.timescale ?? '1ns',
          palette: {
            background: p.background,
            rulerBackground: p.surface,
            foreground: p.text,
            secondary: p.textSecondary,
            muted: p.textSecondary,
            grid: p.border,
            accent: p.primary,
            positive: p.success,
            signal: p.success,
            danger: p.error,
            surface: p.surface,
            onAccent: p.background,
          },
          radixFor: (track) => radixById[track.signal.id] ?? radix,
          groupColorFor: (id) => groupColors.get(id) ?? null,
          cursorTime: cursor,
          hoverTime: null,
          markers,
          bookmarks,
          selection: null,
        },
        { drawTraces: !gpuDrawn },
      );
    });
  }
  click(event: MouseEvent) {
    const rect = this.canvas().nativeElement.getBoundingClientRect();
    const time = xToTime(event.clientX - rect.left, this.state.start(), this.state.end(), rect.width);
    if (event.shiftKey || this.state.measuring()) this.state.placeMarker(time);
    else void this.state.selectTime(time);
  }
  wheel(event: WheelEvent) {
    // Shift+wheel pans, Ctrl/Cmd+wheel zooms about the pointer, as in React.
    if (event.shiftKey) {
      event.preventDefault();
      this.state.pan(event.deltaY > 0 ? 1 : -1, 0.15);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const rect = this.canvas().nativeElement.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
      this.state.zoom(event.deltaY > 0 ? 1.25 : 0.8, ratio);
    }
  }
  capture(): WaveformCapture | null {
    if (!this.ready()) return null;
    const timescale = this.state.session()?.timescale ?? '1ns';
    return captureWaveformImage({
      tracks: this.state.tracks(),
      scrollTop: this.scrollTop(),
      cursorValues: this.state.values(),
      radixFor: (track) => this.state.radixFor(track),
      layers: [this.gpuDrawn ? this.gpuCanvas().nativeElement : null, this.canvas().nativeElement],
      palette: this.palette(),
      nameColumnWidth: 260,
      sourceName: this.state.sourceName() || 'waveform',
      timescaleLabel: `${formatSimulationTime(this.state.start(), timescale)} – ${formatSimulationTime(this.state.end(), timescale)}`,
    });
  }
}
