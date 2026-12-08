import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'cex-viewer',
    loadComponent: () =>
      import('./features/waveform/cex-viewer-page/cex-viewer-page.component').then(
        (m) => m.CexViewerPageComponent,
      ),
  },
  {
    path: 'schematic-view',
    loadComponent: () =>
      import('./features/schematic-view/schematic-view-page/schematic-view-page.component').then(
        (m) => m.SchematicViewPageComponent,
      ),
  },
  {
    path: 'rtl-schematic-view',
    loadComponent: () =>
      import('./features/rtl-schematic-view/rtl-schematic-view-page/rtl-schematic-view-page.component').then(
        (m) => m.RtlSchematicViewPageComponent,
      ),
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/shell/app-shell/app-shell.component').then((m) => m.AppShellComponent),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/properties/properties-screen/properties-screen.component').then(
            (m) => m.PropertiesScreenComponent,
          ),
      },
      {
        path: 'files',
        loadComponent: () =>
          import('./features/project-files/project-files-screen/project-files-screen.component').then(
            (m) => m.ProjectFilesScreenComponent,
          ),
      },
      {
        path: 'search',
        loadComponent: () =>
          import('./features/search/search-screen/search-screen.component').then(
            (m) => m.SearchScreenComponent,
          ),
      },
      {
        path: 'open',
        loadComponent: () =>
          import('./features/open-project/open-project-screen/open-project-screen.component').then(
            (m) => m.OpenProjectScreenComponent,
          ),
      },
      {
        path: 'editor',
        loadComponent: () =>
          import('./features/editor/source-editor-screen/source-editor-screen.component').then(
            (m) => m.SourceEditorScreenComponent,
          ),
      },
      {
        path: 'new',
        loadComponent: () =>
          import('./features/new-project/new-project-screen/new-project-screen.component').then(
            (m) => m.NewProjectScreenComponent,
          ),
      },
      {
        path: 'properties',
        loadComponent: () =>
          import('./features/properties/properties-screen/properties-screen.component').then(
            (m) => m.PropertiesScreenComponent,
          ),
      },
      {
        path: 'waveform',
        loadComponent: () =>
          import('./features/waveform/waveform-screen/waveform-screen.component').then(
            (m) => m.WaveformScreenComponent,
          ),
      },
      {
        path: 'source',
        loadComponent: () =>
          import('./features/source-browser/source-browser-screen/source-browser-screen.component').then(
            (m) => m.SourceBrowserScreenComponent,
          ),
      },
      {
        path: 'tcl',
        loadComponent: () =>
          import('./features/tcl/tcl-generator-screen/tcl-generator-screen.component').then(
            (m) => m.TclGeneratorScreenComponent,
          ),
      },
      {
        path: 'fcv',
        loadComponent: () =>
          import('./features/fcv/connectivity-check-screen/connectivity-check-screen.component').then(
            (m) => m.ConnectivityCheckScreenComponent,
          ),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/settings-screen/settings-screen.component').then(
            (m) => m.SettingsScreenComponent,
          ),
      },
      {
        path: 'admin',
        loadComponent: () =>
          import('./features/admin/admin-screen/admin-screen.component').then((m) => m.AdminScreenComponent),
      },
      { path: '**', redirectTo: '' },
    ],
  },
];
