# React to Angular migration checklist

Last updated: **2026-12-09**

Reference: `/data/home/bhuvanesh/Bhuvanesh/Formal_Workspace/semicon_2026/edvformal_ui`

Target: `/data/home/bhuvanesh/Bhuvanesh/Formal_Workspace/semicon_2026_v2/edvformal_ui`

Use this document to track the migration one item at a time. Implementation items **01–20 are complete**. The next acceptance item is **21. Complete visual and interaction comparison**; item 22 also remains open.

## Status and completion rules

- `[x]` means the work described by that item is implemented and its relevant checks passed.
- `[ ]` means pending or partially implemented. Record progress beneath the item until its stated scope is complete.
- Completing a UI item does not certify live backend support or full visual parity across the application. Those have separate checklist items.
- Generated component files alone do not count as a migrated feature.
- Keep existing inactive navigation consistent with React unless activation is requested. SBY and TCL Console currently have direct review routes.

Current inventory: **109 component shells, 109 implemented templates, 0 placeholder templates**. These counts do not measure overall feature parity.

The seven analysis screens and standalone file-icon helper are implemented. Inactive navigation remains consistent with React; analysis screens have direct review routes. Populated templates do not certify full application parity or native backend support.

## Migration sequence

- [x] **01. SBY Config Generator** — completed 2026-12-08.
  - Route: `/config`.
  - Implemented options, dependent engine/solver choices, script, file import, overrides, validation, and a read-only Monaco preview.
  - Implemented Copy, Download, Reset, Generate, and Run through the existing SBY repository.
  - Files: [SBY components and state](src/app/features/sby-config/).
  - Verification: build, type checking, formatting, 838 unit tests, and two scoped browser checks passed at completion.
  - Limitation: SBY persistence and execution still use the existing mock adapter in HTTP mode.

- [x] **02. TCL Console & Sessions** — completed 2026-12-08.
  - Route: `/console`.
  - Implemented session states, Console/Proof/Lint tabs, severity colors, navigation links, command entry, Up/Down history, view-only Clear, and automatic scrolling.
  - Implemented loading/error/retry handling, duplicate-execution protection, and protection against late responses after destruction.
  - Files: [TCL Console components and state](src/app/features/tcl-console/).
  - Verification: build, type checking, formatting, 844 unit tests, and two scoped browser checks passed during this item; the final command-refresh adjustment also passed its six focused state tests.
  - Limitations: command execution uses the existing mock proof adapter. Session-management buttons show notifications, matching React.

- [x] **03. Clock Viewer**
  - Completed **2026-12-09**. Route `/clock`: domain metrics, clock table, waveform canvas, clock declaration feedback, warning details and driver navigation. Original React canvas painter retained.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port the React clock inspection screen into the existing Angular component.
  - Match its displayed data, controls, layout, loading/error states, and interactions.
  - Reference: `features/clock-viewer/ClockViewerScreen.tsx` in the React source.
  - Target: [Clock Viewer](src/app/features/clock-viewer/clock-viewer-screen/).

- [x] **04. Combinational Loop Viewer**
  - Completed **2026-12-09**. Route `/combo-loop`: loop table, status tags, visible signal-intensity bars, and heatmap guidance.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port the loop inspection screen, data presentation, controls, and states.
  - Target: [Combinational Loop Viewer](src/app/features/combo-loop/combo-loop-screen/).

- [x] **05. ProofGrid Manager**
  - Completed **2026-12-09**. Route `/proof-grid`: selectable threads, dependent engine jobs, progress, elapsed time, and the same notification-only engine actions as React.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port thread/job presentation and the controls available in React.
  - Target: [ProofGrid](src/app/features/proof-grid/proof-grid-screen/).

- [x] **06. Proof Structure**
  - Completed **2026-12-09**. Route `/proof-structure`: original graph painter, resize/theme redraw, Re-layout/retry, selected-node information and reference operation feedback.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port the proof structure visualization and its available interactions.
  - Target: [Proof Structure](src/app/features/proof-structure/proof-structure-screen/).

- [x] **07. Complexity & Profiler**
  - Completed **2026-12-09**. Route `/profiler`: sortable property/time table, complexity buckets, metrics and guidance.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port profiling data, visualizations, controls, and states.
  - Target: [Profiler](src/app/features/profiler/profiler-screen/).

- [x] **08. Formal Testbench Analyzer (FTA)**
  - Completed **2026-12-09**. Route `/fta`: sortable stimulus coverage, issue list, metrics, re-analysis, export feedback and trace/config links.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port the React FTA screen and its available interactions.
  - Target: [FTA](src/app/features/fta/testbench-analyzer-screen/).

- [x] **09. Formal Equivalence Check (FEC)**
  - Completed **2026-12-09**. Route `/fec`: equivalence points, counterexample details, original miter painter, rerun/export feedback and source/trace navigation.
  - Data uses the existing AnalysisRepository/ProofRepository mock adapters, including HTTP mode. Actions that are informational in React remain informational.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port the React FEC screen and its available interactions.
  - Target: [FEC](src/app/features/fec/equivalence-check-screen/).

- [x] **10. Source Browser**
  - Completed **2026-12-09**. Route `/source`: design hierarchy and dedicated read-only Monaco source view. Current project files use WorkspaceFiles; the elaborated hierarchy retains the reference legacy repository.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Replace the editor-pane alias with React's design-hierarchy tree and dedicated read-only source view.
  - Preserve source navigation and loading/error/retry behavior.
  - Target: [Source Browser](src/app/features/source-browser/source-browser-screen/).

- [x] **11. Source Editor**
  - Completed **2026-12-09**. Route `/editor`: dedicated header, Open file and add-tab picker, Elaborate feedback/navigation, shared document tabs, dirty state, Save and cursor status. Elaborate retains React’s informational behavior.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Reproduce the dedicated editor header, Elaborate action, and add-file-tab workflow.
  - Retain working editing, Save, dirty indicators, cursor status, and file switching.
  - Target: [Source Editor](src/app/features/editor/source-editor-screen/).

- [x] **12. File dialogs**
  - Completed **2026-12-09**. Added Add Source Files, Add Directory, and Open File dialogs with validation, error handling, busy states and navigation. Late modal completions cannot close a newer dialog. Legacy Add Files/Directory use ProjectRepository, which remains mocked in HTTP mode; real Explorer import continues through WorkspaceFiles.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Port React's Add Source Files, Add Directory, and Open File modal workflows.
  - Match validation, errors, and navigation after each action.
  - Record backend limitations explicitly where corresponding endpoints are unavailable.

- [x] **13. Find in Files modal**
  - Completed **2026-12-09**. Find in Files now opens a rounded modal from the menu/shortcut. It reuses project-search controls, grouped results and source preview; opening a result closes the modal. Replace All confirms changes, re-reads current file content before writing, refreshes clean open editors and reports per-file failures. Search form submission was corrected and its placeholder now describes explicit submission. A workspace project is required for searches.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Reproduce the React modal workflow instead of navigating only to the full Search screen.
  - Preserve matching controls, result grouping, and source reveal.
  - Target: [Find in Files](src/app/features/project-files/find-in-files-modal/).

- [x] **14. Remaining TCL Generator integration**
  - Completed **2026-12-09**. Added module autocomplete, recursive project-source discovery/prefill, file-watch/resync updates and explicit external-change reload. Dirty drafts, switched projects and out-of-order responses are protected. Unit coverage includes source/module discovery and synchronization races.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Add top-module autocomplete from project module candidates.
  - Prefill design/property sources from the current project.
  - Synchronize the form and preview after external `run.tcl` edits and file-watch resynchronization.
  - Preserve user edits and prevent stale project responses from replacing the current draft.
  - Target: [TCL Generator](src/app/features/tcl/).

- [x] **15. FCV connectivity rules: external-file refresh**
  - Completed **2026-12-09**. Revisiting the same project and watch resync reload clean CSV data. Conflicting external updates pause autosave and preserve local edits, with explicit discard/reload or overwrite actions. Unit coverage includes edits during reads/saves and project switching.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Reload externally changed connectivity CSV contents when revisiting the same project.
  - Verify that refresh, imports, editing, and autosave do not overwrite each other incorrectly.
  - Target: [FCV state](src/app/features/fcv/connectivity-state.service.ts).

- [x] **16. Source-lock preference**
  - Completed **2026-12-09**. The Source Editor applies sourceLock; Source Browser and previews remain read-only. Explorer workspace editing uses the intended source-lock exception.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Apply React's source-lock behavior to the appropriate editors.
  - Preserve the intended exceptions for workspace editing and explicitly read-only previews.

- [x] **17. Theme density**
  - Completed **2026-12-09**. Compact/comfortable/spacious density now sets shared control, table-padding and card-header sizing tokens. Unit tests verify compact/spacious application; full visual acceptance remains in item 21.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Complete compact/comfortable/spacious sizing across controls, tables, and panels.
  - Match React's theme-derived heights and spacing beyond the individually adjusted screens.

- [x] **18. Keyboard shortcut input guards**
  - Completed **2026-12-09**. Text inputs, textareas, selects, contenteditable and Monaco guard navigation shortcuts. Modifier matching is explicit; the command palette remains available while typing. Keyboard tests and browser typing checks pass.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Match React's input/editor focus protections and modifier matching.
  - Keep permitted shortcuts available while typing and prevent unwanted screen navigation.

- [x] **19. Per-screen error recovery**
  - Completed **2026-12-09**. Added a screen failure fallback with Try again and Reload application. The shell remains available, and browser verification confirms retry restores the routed screen.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Provide an Angular equivalent of React's screen-render failure fallback with retry/reload actions.
  - Verify that the shell remains available when an individual screen fails.

- [x] **20. Standalone file-icon helper**
  - Completed **2026-12-09**. Consolidated Explorer’s extension/color mapping into the standalone helper with folder expansion icons; Explorer delegates to the same mapping.
  - Verification: current build/type checks and unit suite pass; see the validation record below for browser scope.
  - Implement or consolidate the remaining helper placeholder with the working Explorer icon mapping.
  - Preserve the existing file-extension colors and folder expansion icons.
  - Target: [File-icon helper](src/app/features/project-files/file-icons/).

- [ ] **21. Complete visual and interaction comparison — NEXT**
  - Compare active React and Angular screens side by side at matching viewport sizes, themes, and zoom levels.
  - Review remaining differences in workspace/project startup, property details, schematic interactions, waveform rendering, forms, menus, dialogs, and tooltips.
  - Check responsive layouts, keyboard access, focus states, overflow, and large-data performance.
  - WebGL waveform rendering and property-file refresh already exist; verify their parity rather than treating them as unimplemented.
  - Progress 2026-12-09: captured paired React/Angular views for the seven new analysis screens at matching screen dimensions (1374 × 894, default theme); corrected table widths, empty icon spacing, alert typography, collapsed graph canvas and invisible heatmap bars.
  - Twelve scoped Chrome checks cover the seven direct analysis routes at desktop/850px widths, visible heatmap/canvas rendering, thread selection, rounded dialogs, Add Files/Directory validation, project search, typing shortcut guards, source read-only/file selection and screen retry. These isolate the direct routes from the startup overlay and use mock adapters.
  - Follow-up comparison 2026-12-09: opened both complete applications with the same intercepted workspace/project/property data and compared launcher, picker and Properties. The reported status-bar mismatch was confirmed and corrected: status and Command on the left; optional Exit code and Started on the right. Removed Angular-only Project/Unsaved/Mode/Console fields, matched label font family, badge size/spacing and theme colors. A focused browser check compared the failed-run bars at 1000 × 800 and verified identical 28px height, 11px value typography and cell geometry, plus completed-run exit code `0`. Full application parity remains open.
  - Run-state follow-up 2026-12-09: confirmed both configured backend addresses return the same failed run for the affected project. Angular now refreshes REST status every two seconds while running and reopens the log socket for each new run, matching React's refresh behavior. Terminal states cannot be overwritten by delayed running frames, and immediate launch failures open the log panel. Nine state tests and three browser regressions cover missed failure frames, cleanly closed sockets, immediate failure, stale responses and project/lifecycle cleanup.
  - Still open: full active-screen/theme/zoom comparison, remaining graph/table/status styling differences, complete responsive/focus review and measured large-project/large-trace performance. Do not interpret the scoped checks as pixel-identical application acceptance.

- [ ] **22. Live backend and native tool verification**
  - Verify real project files, save/run operations, report updates, WebSockets, and native tool integration.
  - Distinguish mock-backed features from working server-backed features.
  - Do not mark mock or intercepted browser checks as live integration verification.
  - Read-only live checks on 2026-12-09: `http://192.168.10.25:8010/api/v1/health` returned 200; `/api/v1/health/ready` returned 200 with database OK; recent workspaces and OpenAPI schema returned 200.
  - The current OpenAPI schema does not expose the legacy clock/profiler/equivalence/testbench-analysis repository contracts. Analysis, Proof, SBY, TCL and legacy Project repositories therefore retain their reference mock adapters in HTTP mode. A live server does not make these features server-backed.
  - Inspected the affected existing project in the Angular browser: the footer and Run Log both showed Failed with the backend's `Could not start ... [Errno 2] No such file or directory` message. This checked an already-finished run; no Run/Stop operation or project-file write was performed. Opening the workspace updates its recent-open bookkeeping.
  - Still open: controlled real-project save/run/report/file-watch/WebSocket/native-tool acceptance and real implementations for unsupported legacy ports. No native proof jobs or writes to existing server projects were performed during this verification.

## Earlier implemented work

These checkmarks record implemented scope. Remaining differences are tracked in the sequence above.

- [x] Angular standalone application, lazy routes, runtime configuration, and development proxy.
- [x] Domain models, parsers, validators, storage, adapter interfaces, WebSocket clients, LSP integration, and VCD worker.
- [x] Workspace/project launcher, project picker, creation wizard, and FPV/FCV mode selection.
- [x] Shell, command palette, menus, navigation, run controls, and log streaming.
- [x] Explorer file operations, Monaco editing, save handling, dirty-file protection, and streaming project search.
- [x] Property results, grouping, filtering, column visibility, details, and source/trace/schematic actions.
- [x] TCL Generator forms, live read-only preview, status bar, validation, copy/download, and project identity/mode handling.
- [x] FCV grid with CSV/XLSX import/export, default rows, edit/delete actions, drag handles, and autosave.
- [x] Settings categories, Apply/Discard/Reset, theme authoring, persistent selection, and font-family/font-size application.
- [x] Rounded dialog corners and the React-style Keyboard Shortcuts dialog.
- [x] Compact Properties search, Status, Type, and Columns controls in one aligned header row.
- [x] TCL source-field cyan hover/focus borders.
- [x] Run Log, Errors & Warnings, and Report tabs, including report polling and file-change updates.
- [x] Running-state REST refresh, new-run log subscriptions, terminal-state protection and launch-failure display, with the same server error shown in the status/log workflow.
- [x] Real-project status bar matches React: status, command, optional exit code, right-aligned local start time, typography and badge spacing.
- [x] Waveform hierarchy, radix, groups, cursors, markers, comparisons, snapshots, annotations, protocols, WebGL renderer, and floating trace viewer.
- [x] Initial property-netlist and RTL schematic viewers, including implemented expansion, tracing, highlighting, and source messaging.
- [x] Assistant backend chat streaming, session restore, stop, and new-chat controls.

## Updating this checklist

1. Work on the next unchecked migration item unless the user changes the order.
2. Compare the React implementation before editing Angular.
3. Complete the stated UI and behavior, then run checks appropriate to the change.
4. Check off the item only when its stated scope is complete. Add its completion date, routes/files, validation results, and remaining limitations.
5. Move the `NEXT` marker to the following item and update the introduction.
6. Update [migration-progress.json](migration-progress.json) with matching inventory, priorities, and the checks actually run. Preserve the distinction between scoped browser checks and a complete test-suite run.
7. Keep partially implemented items unchecked and document any remaining work beneath them.

Useful commands:

```bash
npm run migration:status
npm run verify
npm run build
npm run format:check
npm run test:e2e
```

## Validation record — 2026-12-09

- `npm run migration:status`: **109/109 implemented templates; 0 placeholders**.
- `npm run verify`: **895 tests passed in 93 files** (rechecked after the gap ports, 2026-12-09), plus foundation TypeScript checks.
- `npm run build`: passed (rechecked), including Angular compilation of the lazy analysis routes.
- `npm run format:check` and `git diff --check`: passed.
- `tests/e2e/migration-completion.spec.ts`: **12/12 scoped Chrome checks passed** using mock adapters. These are included in the workspace and can be rerun with the configured Playwright browser.
- `tests/e2e/run-status.spec.ts`: **3/3 scoped Chrome regressions passed** with intercepted HTTP/WebSocket fixtures; **15/15 scoped browser checks** passed across both files. A separate live browser inspection confirmed the existing failed run and its launch error.
- Paired React preview screenshots were produced without editing the React project; they are visual review evidence, not automated pixel-diff acceptance.
- Most recent complete browser regression run: **15 passed, 11 failed (26 tests)**. Failures covered settings/theme selectors, project ZIP upload selectors, property/trace grouping, NG-ZORRO renderer selection, waveform hierarchy/scroll/snapshot/protocol interactions and older workspace expectations. Some selectors were corrected afterward, but the complete suite has not been rerun since those corrections; the later scoped 12-test run passed. Item 21 remains open.
- Parity recheck 2026-12-09 (first pass, superseded by the text-level recheck below): every React feature folder has an Angular counterpart, and every non-framework React source file has an Angular equivalent. Redux slices, RTK Query APIs, hooks and providers map to Angular services/signals. Save All, Go-to-RTL-source messaging, auto run-log visibility, default project tabs and top-module discovery were confirmed present. The first-pass conclusion that nothing was missing was WRONG — see the text-level recheck below.
- Text-level parity recheck 2026-12-09 (React user-visible strings, commands and notifications compared with Angular). Every React style selector exists in Angular. Gaps found and ported:
  - Waveform toolbar: transition search (mode/signal/value, Previous/Next match), Apply to all, Clear markers, Clear wave, status text, zoom/pan tooltips.
  - Explorer tab context menu (Close, Close Others, Close All with one confirm for dirty tabs); Monaco right-click menu (15 items); source-file-table Open-in-editor/Reveal actions (component only; React uses the table solely in its legacy no-real-project branch, which Angular does not have).
  - Tools: Reset SBY Config command; Save All feedback; protocol library Schema errors alert, duplicate-name refusal, cancel notice, delete-confirm text; empty states for tree and Find in Files; waveform capture/annotation/comparison messages; New Project no-workspace message; Add Directory validation; connectivity, TCL, SBY and app-mode toasts; schematic error titles.
  - Properties table keeps a minimum width and scrolls horizontally in narrow panels; title-bar project name truncates with an ellipsis.
  - Second pass 2026-12-09 ported: editor-tab drag-to-reorder, the editor menu's Go to RTL item, tree drag-to-move with React's paste/move notices, editor Saved/no-changes/Could-not-save notices, the Open File in Editor title, React zoom/pan factors (0.7/1.4/0.25) with pointer-anchored Ctrl+wheel zoom and Shift+wheel pan, and go-to-time messages through the navigation status.
  - Still not ported: a window-level Ctrl+S handler outside Monaco, React's Ctrl/Cmd+Shift+A Save All shortcut in the editor pane, and a unit test for the Go to RTL flow. Legacy proof start/stop, Re-analyze, the Summary tab, sign-off export and the legacy Sources table branch are intentionally absent.
  - New tests were added; none of the new menus, toolbar controls or layout fixes has been checked in a browser.
- Mock and intercepted HTTP/WebSocket fixtures are distinct from live server verification.
