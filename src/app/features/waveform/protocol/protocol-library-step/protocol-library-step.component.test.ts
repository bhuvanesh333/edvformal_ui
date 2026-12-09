import '@angular/compiler';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProtocolSchema } from '@core/domain/models/protocol';
import { BUILT_IN_PROTOCOLS } from '@core/services/protocol/builtInProtocols';
import { ProtocolStateService } from '../../protocol-state.service';
import { ProtocolLibraryStepComponent } from './protocol-library-step.component';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => TestBed.resetTestingModule());

const schema = (name: string, version: string): ProtocolSchema =>
  ({ name, version, signals: [], rules: [] }) as unknown as ProtocolSchema;

function harness() {
  const choices = signal([
    { schema: schema('axi', '1'), origin: 'imported' },
    { schema: schema('apb', '1'), origin: 'imported' },
  ]);
  const state = { choices, removeSchema: vi.fn(), addSchema: vi.fn(), importErrors: signal<string[]>([]) };
  const message = { info: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: ProtocolStateService, useValue: state },
      { provide: NzMessageService, useValue: message },
    ],
  });
  const component = TestBed.runInInjectionContext(() => new ProtocolLibraryStepComponent());
  return { component, state, message };
}

describe('protocol library schema editor', () => {
  it('lists parse errors inside the editor rather than the page-level alert', () => {
    const { component, state } = harness();
    component.edit(schema('axi', '1'));
    component.json = '{ not json';
    component.saveJSON();
    expect(component.editorErrors().length).toBeGreaterThan(0);
    expect(state.importErrors()).toEqual([]);
    expect(component.editing()).toBe(true);
    expect(component.editTitle()).toBe('Update axi · v1');
  });

  it('refuses to overwrite another schema in the library', () => {
    const { component, state } = harness();
    const builtIn = BUILT_IN_PROTOCOLS[0]!;
    state.choices.set([
      { schema: builtIn, origin: 'built-in' },
      { schema: schema('axi', '1'), origin: 'imported' },
    ]);
    component.edit(schema('axi', '1'));
    component.json = JSON.stringify(builtIn);
    component.saveJSON();
    expect(component.editorErrors()).toEqual([
      `${builtIn.name} ${builtIn.version} already exists in the protocol library.`,
    ]);
    expect(state.removeSchema).not.toHaveBeenCalled();
  });

  it('announces a cancelled update', () => {
    const { component, message } = harness();
    component.edit(schema('axi', '1'));
    component.cancelEdit();
    expect(component.editing()).toBe(false);
    expect(message.info).toHaveBeenCalledWith('Protocol update cancelled.');
  });
});
