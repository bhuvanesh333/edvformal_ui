import { ErrorHandler, inject, Injectable, Injector, signal } from '@angular/core';
@Injectable({ providedIn: 'root' })
export class ScreenErrorService {
  readonly error = signal<string | null>(null);
  reset(): void {
    this.error.set(null);
  }
}
@Injectable()
export class ScreenErrorHandler implements ErrorHandler {
  private readonly injector = inject(Injector);
  handleError(error: unknown): void {
    console.error(error);
    const cause = (error as { rejection?: unknown })?.rejection ?? error;
    this.injector.get(ScreenErrorService).error.set(cause instanceof Error ? cause.message : String(cause));
  }
}
