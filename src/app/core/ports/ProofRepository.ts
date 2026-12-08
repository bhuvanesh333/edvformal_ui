import type {
  ConsoleLine,
  EngineJob,
  EngineSettings,
  ProofRunStatus,
  ProofStructureGraph,
  ProofThread,
  SetupStep,
  TclSession,
} from '../domain/models';
import type { Result } from '../result/Result';

/** Port: proof execution, ProofGrid orchestration and the Tcl console. */
export interface ProofRepository {
  getRunStatus(): Promise<Result<ProofRunStatus>>;
  startProof(scope: 'all' | 'selected', propertyIds?: readonly string[]): Promise<Result<void>>;
  stopProof(): Promise<Result<void>>;

  listThreads(): Promise<Result<readonly ProofThread[]>>;
  listEngineJobs(threadId: string): Promise<Result<readonly EngineJob[]>>;

  getSetupSteps(): Promise<Result<readonly SetupStep[]>>;
  getEngineSettings(): Promise<Result<EngineSettings>>;
  getProofStructure(): Promise<Result<ProofStructureGraph>>;

  listConsoleLines(): Promise<Result<readonly ConsoleLine[]>>;
  /** Execute a Tcl command, returning the resulting console lines. */
  executeTcl(command: string): Promise<Result<readonly ConsoleLine[]>>;
  listSessions(): Promise<Result<readonly TclSession[]>>;
}
