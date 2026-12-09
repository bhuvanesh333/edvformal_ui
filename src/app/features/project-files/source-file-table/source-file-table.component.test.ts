import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { SourceFileTableComponent } from './source-file-table.component';

describe('SourceFileTableComponent', () => {
  it('exposes per-row open and reveal outputs', () => {
    const table = runInInjectionContext(
      createEnvironmentInjector([], null as unknown as EnvironmentInjector),
      () => new SourceFileTableComponent(),
    );
    const seen: string[] = [];
    table.openInEditor.subscribe((n) => seen.push('open:' + n.path));
    table.revealInSource.subscribe((n) => seen.push('reveal:' + n.path));
    const node = { path: 'a.sv', name: 'a.sv', isDirectory: false } as never;
    table.openInEditor.emit(node);
    table.revealInSource.emit(node);
    expect(seen).toEqual(['open:a.sv', 'reveal:a.sv']);
  });
});
