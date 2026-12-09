import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { BUILT_IN_THEMES, DEFAULT_THEME_ID } from '@config/themes';
import type { ThemeDefinition } from '@core/domain/models';
import {
  applyThemePatch,
  duplicateTheme,
  parseThemeFile,
  themeIssues,
  themeHasErrors,
  themeSurfaces,
  type ThemePatch,
} from '@core/services/theme/themeDefinition';
import { contrastRatio, mixHex } from '@core/services/theme/colorMath';
import { themeTypographyVariables } from './theme-typography';
import {
  loadActiveThemeId,
  loadCustomThemes,
  saveActiveThemeId,
  saveCustomThemes,
} from '@infra/storage/themeStorage';

@Injectable({ providedIn: 'root' })
export class ThemeStateService {
  private readonly document = inject(DOCUMENT);
  readonly custom = signal<readonly ThemeDefinition[]>(loadCustomThemes());
  readonly activeId = signal(loadActiveThemeId(DEFAULT_THEME_ID));
  readonly catalog = computed(() => [...BUILT_IN_THEMES, ...this.custom()]);
  readonly draft = signal<ThemeDefinition | null>(null);
  readonly draftBase = signal<ThemeDefinition | null>(null);
  readonly draftIsNew = signal(false);
  readonly preview = signal<ThemeDefinition | null>(null);
  readonly status = signal('');
  readonly error = signal('');
  readonly issues = computed(() => (this.draft() ? themeIssues(this.draft()!) : []));
  readonly invalid = computed(
    () => !this.draft() || this.issues().some((issue) => issue.severity === 'error'),
  );
  readonly selectedTheme = computed(
    () => this.catalog().find((theme) => theme.id === this.activeId()) ?? BUILT_IN_THEMES[0]!,
  );
  readonly active = computed(() => this.preview() ?? this.selectedTheme());
  constructor() {
    effect(() => {
      const theme = this.active();
      const root = this.document.documentElement;
      for (const [key, value] of Object.entries(themeSurfaces(theme))) {
        const css = key === 'background' ? 'bg' : key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
        root.style.setProperty('--edv-' + css, value);
      }
      for (const [key, value] of Object.entries({
        accent: theme.palette.primary,
        'accent-soft': mixHex(theme.palette.background, theme.palette.primary, 0.16),
        'on-accent':
          contrastRatio(theme.palette.primary, '#ffffff') >= contrastRatio(theme.palette.primary, '#14161c')
            ? '#ffffff'
            : '#14161c',
        success: theme.palette.success,
        warning: theme.palette.warning,
        error: theme.palette.error,
        info: theme.palette.info,
        sans: theme.typography.fontFamily,
        mono: theme.typography.monoFamily,
        radius: theme.shape.radius + 'px',
        'control-height':
          theme.shape.controlHeight +
          (theme.density === 'compact' ? -2 : theme.density === 'spacious' ? 4 : 0) +
          'px',
        'table-cell-block': (theme.density === 'compact' ? 2 : theme.density === 'spacious' ? 8 : 4) + 'px',
        'table-cell-inline':
          (theme.density === 'compact' ? 8 : theme.density === 'spacious' ? 14 : 10) + 'px',
        'card-padding': (theme.density === 'compact' ? 10 : theme.density === 'spacious' ? 16 : 12) + 'px',
        'card-header-height':
          (theme.density === 'compact' ? 30 : theme.density === 'spacious' ? 40 : 34) + 'px',
        'line-width': theme.shape.lineWidth + 'px',
        ...themeTypographyVariables(theme),
      }))
        root.style.setProperty('--edv-' + key, value);
      root.dataset['themeDensity'] = theme.density;
      root.dataset['themeMode'] = theme.mode;
      root.style.fontSize = theme.typography.fontSize + 'px';
      root.style.colorScheme = theme.mode;
      const link = this.document.getElementById('antd-theme') as HTMLLinkElement | null;
      const href = theme.mode === 'dark' ? 'themes/ng-zorro-antd.dark.css' : 'themes/ng-zorro-antd.css';
      if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
      saveActiveThemeId(this.activeId());
    });
  }
  select(id: string) {
    if (this.catalog().some((theme) => theme.id === id)) {
      this.activeId.set(id);
      this.closeEditor();
    }
  }
  save(theme: ThemeDefinition): boolean {
    if (themeHasErrors(theme) || BUILT_IN_THEMES.some((preset) => preset.id === theme.id)) return false;
    this.custom.update((items) => [...items.filter((item) => item.id !== theme.id), theme]);
    saveCustomThemes(this.custom());
    this.activeId.set(theme.id);
    this.closeEditor();
    this.status.set(`${theme.name} saved.`);
    return true;
  }
  remove(id: string) {
    this.custom.update((items) => items.filter((item) => item.id !== id));
    saveCustomThemes(this.custom());
    if (this.activeId() === id) this.activeId.set(DEFAULT_THEME_ID);
    if (this.draft()?.id === id) this.closeEditor();
    this.status.set('Theme deleted.');
  }
  isCustom(id: string): boolean {
    return this.custom().some((theme) => theme.id === id);
  }
  edit(theme: ThemeDefinition, forceCopy = false): void {
    const isNew = forceCopy || !this.isCustom(theme.id);
    const draft = isNew
      ? duplicateTheme(
          theme,
          `${theme.name} (mine)`,
          this.catalog().map((item) => item.id),
        )
      : applyThemePatch(theme, {});
    this.draft.set(draft);
    this.draftBase.set(draft);
    this.draftIsNew.set(isNew);
    this.preview.set(null);
    this.error.set('');
    this.status.set(isNew ? 'Editing a new theme.' : `Editing ${theme.name}.`);
  }
  patch(patch: ThemePatch): void {
    this.draft.update((draft) => (draft ? applyThemePatch(draft, patch) : null));
  }
  revert(): void {
    this.draft.set(this.draftBase());
    this.preview.set(null);
    this.status.set('Reverted to the last saved values.');
  }
  closeEditor(): void {
    this.draft.set(null);
    this.draftBase.set(null);
    this.preview.set(null);
    this.draftIsNew.set(false);
    this.error.set('');
  }
  previewDraft(): void {
    if (!this.invalid()) {
      this.preview.set(this.draft());
      this.status.set(`Previewing ${this.draft()!.name} across the app.`);
    }
  }
  stopPreview(): void {
    this.preview.set(null);
    this.status.set('Preview stopped.');
  }
  saveDraft(): boolean {
    const draft = this.draft();
    if (!draft || this.invalid()) return false;
    const theme = this.draftIsNew()
      ? duplicateTheme(
          draft,
          draft.name.trim(),
          this.catalog().map((item) => item.id),
        )
      : { ...draft, name: draft.name.trim() };
    return this.save(theme);
  }
  importText(text: string): boolean {
    const result = parseThemeFile(text);
    if (!result.ok) {
      this.error.set(result.error);
      return false;
    }
    const theme = this.catalog().some((item) => item.id === result.theme.id)
      ? duplicateTheme(
          result.theme,
          result.theme.name,
          this.catalog().map((item) => item.id),
        )
      : result.theme;
    return this.save(theme);
  }
}
