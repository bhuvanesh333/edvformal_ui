import { randomId } from '../../shared/utils/id';
import { inject, Injectable, signal } from '@angular/core';
import type { AnnotationExport, WaveformSnapshot } from '@core/domain/models/annotation';
import type { WaveformCapture } from './snapshots/captureWaveform';
import { WaveformStateService } from './waveform-state.service';

@Injectable({ providedIn: 'root' })
export class SnapshotStateService {
  private readonly waveform = inject(WaveformStateService);
  readonly snapshots = signal<readonly WaveformSnapshot[]>([]);
  readonly annotating = signal<WaveformSnapshot | null>(null);
  readonly error = signal('');
  capture(image: WaveformCapture | null): void {
    if (!image) {
      this.error.set('Nothing to capture yet — the waveform has not been drawn.');
      return;
    }
    this.error.set('');
    this.snapshots.update((items) => [
      ...items,
      {
        id: randomId(),
        name: 'Capture ' + new Date().toLocaleTimeString(),
        createdAt: new Date().toISOString(),
        viewport: { start: this.waveform.start().toString(), end: this.waveform.end().toString() },
        cursorTime: this.waveform.cursor()?.toString() ?? null,
        markerPairs: this.waveform.markerPairs().map((pair) => ({ ...pair })),
        imageDataUrl: image.dataUrl,
        imageWidth: image.width,
        imageHeight: image.height,
        contentImageHeight: image.height,
        description: '',
      },
    ]);
  }
  rename(id: string, name: string): void {
    this.snapshots.update((items) => items.map((item) => (item.id === id ? { ...item, name } : item)));
  }
  remove(id: string): void {
    this.snapshots.update((items) => items.filter((item) => item.id !== id));
    if (this.annotating()?.id === id) this.annotating.set(null);
  }
  restore(snapshot: WaveformSnapshot): void {
    this.waveform.setWindow(BigInt(snapshot.viewport.start), BigInt(snapshot.viewport.end));
    this.waveform.markerPairs.set(snapshot.markerPairs.map((pair) => ({ ...pair })));
    if (snapshot.cursorTime === null) this.waveform.cursor.set(null);
    else void this.waveform.selectTime(BigInt(snapshot.cursorTime));
  }
  saveAnnotation(result: AnnotationExport): void {
    const snapshot = this.annotating();
    if (!snapshot) return;
    this.snapshots.update((items) =>
      items.map((item) =>
        item.id === snapshot.id
          ? {
              ...item,
              imageDataUrl: result.dataUrl,
              imageWidth: result.imageWidth,
              imageHeight: result.imageHeight,
              contentImageHeight: result.contentImageHeight,
              description: result.description,
            }
          : item,
      ),
    );
    this.annotating.set(null);
  }
  download(snapshot: WaveformSnapshot): void {
    const link = document.createElement('a');
    link.href = snapshot.imageDataUrl;
    link.download = (snapshot.name.replace(/[^\w.-]+/g, '_') || 'waveform') + '.png';
    link.click();
  }
}
