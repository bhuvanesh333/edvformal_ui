import type {
  AnalysisRepository,
  NetlistRepository,
  NotificationPort,
  ParallelResultsPort,
  ProjectRepository,
  SearchPort,
  ProofRepository,
  PropertyRepository,
  RunPort,
  SbyRepository,
  TclRepository,
  TelemetryPort,
  WorkspaceFilesPort,
  WorkspaceRepository,
} from '@core/ports';
import type { RtlSchematicPort } from '@core/ports/RtlSchematicPort';
import type { VcdEnginePort } from '@core/ports/VcdEnginePort';
import type { PropertyAnalyticsService, SbyParser, SbyValidator, TclValidator } from '@core/services';

/**
 * A typed DI token. The phantom `__type` field carries the service type so the
 * container can resolve without casts at the call site.
 */
export interface Token<T> {
  readonly key: symbol;
  readonly description: string;
  /** Phantom — never populated at runtime. */
  readonly __type?: T;
}

const token = <T>(description: string): Token<T> => ({
  key: Symbol(description),
  description,
});

/** Every injectable service in the application. */
export const TOKENS = {
  // Ports (swapped between mock and http adapters by VITE_DATA_SOURCE)
  WorkspaceRepository: token<WorkspaceRepository>('WorkspaceRepository'),
  ProjectRepository: token<ProjectRepository>('ProjectRepository'),
  Search: token<SearchPort>('Search'),
  PropertyRepository: token<PropertyRepository>('PropertyRepository'),
  ProofRepository: token<ProofRepository>('ProofRepository'),
  AnalysisRepository: token<AnalysisRepository>('AnalysisRepository'),
  NetlistRepository: token<NetlistRepository>('NetlistRepository'),
  SbyRepository: token<SbyRepository>('SbyRepository'),
  TclRepository: token<TclRepository>('TclRepository'),
  WorkspaceFiles: token<WorkspaceFilesPort>('WorkspaceFilesPort'),
  Run: token<RunPort>('RunPort'),
  ParallelResults: token<ParallelResultsPort>('ParallelResultsPort'),
  VcdEngine: token<VcdEnginePort>('VcdEnginePort'),
  RtlSchematic: token<RtlSchematicPort>('RtlSchematicPort'),

  // Cross-cutting ports
  NotificationPort: token<NotificationPort>('NotificationPort'),
  TelemetryPort: token<TelemetryPort>('TelemetryPort'),

  // Domain services
  SbyParser: token<SbyParser>('SbyParser'),
  SbyValidator: token<SbyValidator>('SbyValidator'),
  TclValidator: token<TclValidator>('TclValidator'),
  PropertyAnalytics: token<PropertyAnalyticsService>('PropertyAnalyticsService'),
} as const;

export type ServiceTokens = typeof TOKENS;
