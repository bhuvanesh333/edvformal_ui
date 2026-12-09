import { DestroyRef, effect, inject } from '@angular/core';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { prepareCanvas, type ScaledCanvas } from './canvas';

export interface CanvasPalette {
  line: string;
  lineStrong: string;
  text: string;
  textDim: string;
  textFaint: string;
  surface: string;
  success: string;
  error: string;
  warning: string;
  info: string;
  accent: string;
}
/** Binds the existing pure React painters to Angular signals and canvas lifecycle. */
export function themedCanvas(
  canvas: () => HTMLCanvasElement | undefined,
  painter: () => (surface: ScaledCanvas, palette: CanvasPalette) => void,
): void {
  const theme = inject(ThemeStateService);
  let observer: ResizeObserver | undefined;
  let disposed = false;
  effect((cleanup) => {
    theme.active();
    const element = canvas();
    const paint = painter();
    if (!element) return;
    const draw = () => {
      if (disposed || !element.isConnected) return;
      const host = element.parentElement!;
      const surface = prepareCanvas(element, host.clientWidth, host.clientHeight);
      if (!surface) return;
      const css = getComputedStyle(document.documentElement);
      const color = (name: string) => css.getPropertyValue('--edv-' + name).trim();
      paint(surface, {
        line: color('line-soft'),
        lineStrong: color('line'),
        text: color('ink'),
        textDim: color('ink-dim'),
        textFaint: color('ink-faint'),
        surface: color('elevated'),
        success: color('success'),
        error: color('error'),
        warning: color('warning'),
        info: color('info'),
        accent: color('accent'),
      });
    };
    observer = new ResizeObserver(draw);
    observer.observe(element.parentElement!);
    queueMicrotask(draw);
    cleanup(() => observer?.disconnect());
  });
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    observer?.disconnect();
  });
}
