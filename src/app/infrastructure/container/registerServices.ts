import { env } from '@config/env';
import type { NotificationPort } from '@core/ports';
import { PropertyAnalyticsService } from '@core/services/PropertyAnalyticsService';
import { SbyParser } from '@core/services/SbyParser';
import { SbyValidator } from '@core/services/SbyValidator';
import { TclValidator } from '@core/services/TclValidator';
import {
  HttpClient,
  HttpNetlistRepository,
  HttpParallelResultsAdapter,
  HttpRunAdapter,
  HttpSearchAdapter,
  HttpWorkspaceFilesAdapter,
  HttpWorkspaceRepository,
} from '../adapters/http';
import { FixtureRtlSchematicAdapter, HttpRtlSchematicAdapter } from '../adapters/schematic';
import { BrowserVcdEngine } from '../adapters/vcd';
import {
  MockAnalysisRepository,
  MockParallelResultsAdapter,
  MockProjectRepository,
  MockProofRepository,
  MockPropertyRepository,
  MockRunAdapter,
  MockSbyRepository,
  MockSearchAdapter,
  MockTclRepository,
  MockTelemetryAdapter,
  MockWorkspaceFilesAdapter,
  MockWorkspaceRepository,
} from '../adapters/mock';
import { WebSocketTelemetryAdapter } from '../websocket';
import { Container } from './Container';
import { TOKENS } from './tokens';

/**
 * Composition root.
 *
 * Everything is wired here and nowhere else: no module reaches for a concrete
 * adapter directly. `VITE_DATA_SOURCE` selects the adapter family, which is what
 * makes the mock/real switch a one-line change.
 */
export function registerServices(container: Container = new Container()): Container {
  registerDomainServices(container);
  registerPorts(container);
  return container;
}

function registerDomainServices(container: Container): void {
  container
    .registerSingleton(TOKENS.SbyParser, () => new SbyParser())
    .registerSingleton(TOKENS.SbyValidator, () => new SbyValidator())
    .registerSingleton(TOKENS.TclValidator, () => new TclValidator())
    .registerSingleton(TOKENS.PropertyAnalytics, () => new PropertyAnalyticsService());
}

function registerPorts(container: Container): void {
  // The VCD engine is a browser-side parser in a worker, so it is the same
  // implementation in both data-source modes.
  container.registerSingleton(TOKENS.VcdEngine, () => new BrowserVcdEngine());

  // The notification port is replaced at runtime by ThemeProvider once antd's
  // `App.useApp()` context is available; this is the pre-mount fallback.
  container.registerSingleton<NotificationPort>(TOKENS.NotificationPort, () => consoleNotifications);

  // The netlist is a real `yosys` elaboration, not something that can be
  // faked — there's no mock adapter for it at all, in either data-source
  // mode. Reused across both branches below rather than each constructing
  // its own `HttpClient` for this one port.
  const netlistHttp = new HttpClient(env.apiBaseUrl);
  container.registerSingleton(TOKENS.NetlistRepository, () => new HttpNetlistRepository(netlistHttp));

  if (env.dataSource === 'http') {
    registerHttpPorts(container);
  } else {
    registerMockPorts(container);
  }
}

function registerMockPorts(container: Container): void {
  container
    .registerSingleton(TOKENS.WorkspaceRepository, () => new MockWorkspaceRepository())
    .registerSingleton(TOKENS.ProjectRepository, () => new MockProjectRepository())
    .registerSingleton(TOKENS.PropertyRepository, () => new MockPropertyRepository())
    .registerSingleton(TOKENS.ProofRepository, () => new MockProofRepository())
    .registerSingleton(TOKENS.AnalysisRepository, () => new MockAnalysisRepository())
    .registerSingleton(TOKENS.SbyRepository, () => new MockSbyRepository())
    .registerSingleton(TOKENS.TclRepository, () => new MockTclRepository())
    .registerSingleton(TOKENS.TelemetryPort, () => new MockTelemetryAdapter())
    .registerSingleton(TOKENS.WorkspaceFiles, () => new MockWorkspaceFilesAdapter())
    .registerSingleton(TOKENS.Run, () => new MockRunAdapter())
    .registerSingleton(TOKENS.ParallelResults, () => new MockParallelResultsAdapter())
    .registerSingleton(TOKENS.Search, () => new MockSearchAdapter())
    // Slang and Yosys are native binaries; the browser build uses the bundled
    // example design until edvformal_server can run them.
    .registerSingleton(TOKENS.RtlSchematic, () => new FixtureRtlSchematicAdapter());
}

/**
 * HTTP wiring. `WorkspaceRepository` and `WorkspaceFiles` have real
 * implementations; the rest keep their mock adapters so the app stays usable
 * while edvformal_server is built out. Replace each line as its endpoints land.
 */
function registerHttpPorts(container: Container): void {
  const http = new HttpClient(env.apiBaseUrl);

  container
    .registerSingleton(TOKENS.WorkspaceRepository, () => new HttpWorkspaceRepository(http))
    // The watch socket shares the REST base so both go through the same dev proxy.
    .registerSingleton(TOKENS.WorkspaceFiles, () => new HttpWorkspaceFilesAdapter(http, env.apiBaseUrl))
    // The log-watch socket shares the REST base so it goes through the same dev proxy.
    .registerSingleton(TOKENS.Run, () => new HttpRunAdapter(http, env.apiBaseUrl))
    .registerSingleton(TOKENS.ParallelResults, () => new HttpParallelResultsAdapter(http))
    .registerSingleton(TOKENS.Search, () => new HttpSearchAdapter(http))
    .registerSingleton(TOKENS.TelemetryPort, () => new WebSocketTelemetryAdapter(env.wsUrl))
    // TODO(edvformal_server): swap these as the corresponding endpoints ship.
    // `ProjectRepository` included: `HttpProjectRepository` is written against a
    // singular `/project` surface (`/project`, `/project/files`,
    // `/project/hierarchy`, …) that the server does not expose — its real API is
    // project-id-scoped (`/projects/{id}/files`), so every call 404'd on page
    // load. This port is the *legacy* elaborated-project path anyway: the screens
    // that use it skip it whenever a real DB-backed project is open (see
    // `ProjectFilesScreen`/`useTclProjectFiles`), so the mock is what that path
    // is supposed to fall back to until the endpoints land.
    .registerSingleton(TOKENS.ProjectRepository, () => new MockProjectRepository())
    .registerSingleton(TOKENS.PropertyRepository, () => new MockPropertyRepository())
    .registerSingleton(TOKENS.ProofRepository, () => new MockProofRepository())
    .registerSingleton(TOKENS.AnalysisRepository, () => new MockAnalysisRepository())
    .registerSingleton(TOKENS.SbyRepository, () => new MockSbyRepository())
    .registerSingleton(TOKENS.TclRepository, () => new MockTclRepository())
    .registerSingleton(TOKENS.RtlSchematic, () => new HttpRtlSchematicAdapter(http));
}

const consoleNotifications: NotificationPort = {
  info: (message) => console.warn('[notify:info]', message),
  success: (message) => console.warn('[notify:success]', message),
  warning: (message) => console.warn('[notify:warning]', message),
  error: (message) => console.error('[notify:error]', message),
};

/** Application-wide container instance. */
export const appContainer = registerServices();
