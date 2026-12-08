import '@angular/compiler';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN_THEMES, DEFAULT_THEME_ID } from '@config/themes';
import { serializeTheme } from '@core/services/theme/themeDefinition';
import { loadActiveThemeId, loadCustomThemes } from '@infra/storage/themeStorage';
import { ThemeStateService } from './theme-state.service';
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
beforeEach(() => localStorage.clear());
afterEach(() => TestBed.resetTestingModule());
function harness() {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const state = TestBed.inject(ThemeStateService);
  TestBed.tick();
  return state;
}
describe('Angular theme authoring', () => {
  it('previews an isolated draft and restores the saved theme without persisting the preview', () => {
    const state = harness();
    const original = state.active();
    state.edit(original);
    state.patch({
      name: 'Preview',
      typography: { fontSize: 18 },
      shape: { radius: 12, controlHeight: 40, lineWidth: 2 },
    });
    expect(state.active()).toEqual(original);
    state.previewDraft();
    TestBed.tick();
    expect(state.active().name).toBe('Preview');
    expect(document.documentElement.style.getPropertyValue('--edv-control-height')).toBe('40px');
    expect(loadActiveThemeId(DEFAULT_THEME_ID)).toBe(original.id);
    expect(loadCustomThemes()).toEqual([]);
    state.revert();
    TestBed.tick();
    expect(state.active()).toEqual(original);
    expect(state.draft()?.typography.fontSize).toBe(original.typography.fontSize);
  });
  it('saves a new theme under a collision-free name and edits it without changing identity', () => {
    const state = harness();
    state.edit(state.active(), true);
    state.patch({ name: 'Workbench' });
    expect(state.saveDraft()).toBe(true);
    const id = state.activeId();
    state.edit(state.active());
    state.patch({ name: 'Renamed', shape: { radius: 10 } });
    expect(state.saveDraft()).toBe(true);
    expect(state.activeId()).toBe(id);
    expect(state.custom()).toHaveLength(1);
    expect(loadCustomThemes()[0]?.name).toBe('Renamed');
    state.edit(state.active(), true);
    state.patch({ name: 'Workbench' });
    state.saveDraft();
    expect(state.custom()).toHaveLength(2);
    expect(state.activeId()).not.toBe(id);
  });
  it('imports colliding preset and custom ids as copies and rejects malformed files without changing selection', () => {
    const state = harness();
    expect(state.importText(serializeTheme(BUILT_IN_THEMES[0]!))).toBe(true);
    expect(state.custom()).toHaveLength(1);
    expect(state.activeId()).not.toBe(BUILT_IN_THEMES[0]!.id);
    const first = state.active();
    state.importText(serializeTheme(first));
    expect(state.custom()).toHaveLength(2);
    const active = state.activeId();
    expect(state.importText('{bad')).toBe(false);
    expect(state.error()).toContain('Not valid JSON');
    expect(state.activeId()).toBe(active);
  });
  it('blocks invalid drafts while allowing readability warnings and closes a deleted active theme', () => {
    const state = harness();
    state.edit(state.active());
    state.patch({ typography: { fontSize: 99 } });
    state.previewDraft();
    expect(state.preview()).toBeNull();
    expect(state.saveDraft()).toBe(false);
    state.revert();
    state.patch({ name: 'Low contrast', palette: { text: state.draft()!.palette.surface } });
    expect(state.issues().some((issue) => issue.severity === 'warning')).toBe(true);
    expect(state.saveDraft()).toBe(true);
    const id = state.activeId();
    state.edit(state.active());
    state.previewDraft();
    state.remove(id);
    expect(state.activeId()).toBe(DEFAULT_THEME_ID);
    expect(state.draft()).toBeNull();
    expect(state.preview()).toBeNull();
  });
});
