import { LogLevel } from '@core/domain/enums';
import type {
  ConsoleLine,
  EngineJob,
  EngineSettings,
  ProofRunStatus,
  ProofStructureGraph,
  ProofThread,
  SetupStep,
  TclSession,
} from '@core/domain/models';
import type { ProofRepository } from '@core/ports';
import { ok, type Result } from '@core/result/Result';
import { simulate } from './latency';
import {
  SEED_CONSOLE_LINES,
  SEED_ENGINE_JOBS,
  SEED_ENGINE_SETTINGS,
  SEED_PROOF_STRUCTURE,
  SEED_RUN_STATUS,
  SEED_SESSIONS,
  SEED_SETUP_STEPS,
  SEED_THREADS,
  makeConsoleLine,
} from './seed';

export class MockProofRepository implements ProofRepository {
  private runStatus: ProofRunStatus = SEED_RUN_STATUS;
  private consoleLines: ConsoleLine[] = [...SEED_CONSOLE_LINES];

  async getRunStatus(): Promise<Result<ProofRunStatus>> {
    return simulate(ok(this.runStatus));
  }

  async startProof(scope: 'all' | 'selected', propertyIds?: readonly string[]): Promise<Result<void>> {
    this.runStatus = { ...this.runStatus, isRunning: true };

    const target = scope === 'all' ? 'prove -all -bg' : `prove ${propertyIds?.join(' ') ?? ''}`.trim();
    this.consoleLines.push(makeConsoleLine(LogLevel.Command, target));

    return simulate(ok(undefined), 200);
  }

  async stopProof(): Promise<Result<void>> {
    this.runStatus = { ...this.runStatus, isRunning: false };
    this.consoleLines.push(makeConsoleLine(LogLevel.Warn, 'Stop requested — soft interrupt'));
    return simulate(ok(undefined), 150);
  }

  async listThreads(): Promise<Result<readonly ProofThread[]>> {
    return simulate(ok(SEED_THREADS));
  }

  async listEngineJobs(threadId: string): Promise<Result<readonly EngineJob[]>> {
    return simulate(ok(SEED_ENGINE_JOBS[threadId] ?? []));
  }

  async getSetupSteps(): Promise<Result<readonly SetupStep[]>> {
    return simulate(ok(SEED_SETUP_STEPS));
  }

  async getEngineSettings(): Promise<Result<EngineSettings>> {
    return simulate(ok(SEED_ENGINE_SETTINGS));
  }

  async getProofStructure(): Promise<Result<ProofStructureGraph>> {
    return simulate(ok(SEED_PROOF_STRUCTURE));
  }

  async listConsoleLines(): Promise<Result<readonly ConsoleLine[]>> {
    return simulate(ok([...this.consoleLines]));
  }

  /**
   * Echoes the command and a synthetic acknowledgement. The real adapter will
   * forward to the server's Tcl interpreter and stream results back over the
   * telemetry channel instead.
   */
  async executeTcl(command: string): Promise<Result<readonly ConsoleLine[]>> {
    const verb = command.trim().split(/\s+/)[0] ?? '';
    const emitted: ConsoleLine[] = [
      makeConsoleLine(LogLevel.Command, command.trim()),
      makeConsoleLine(LogLevel.Info, `INFO: executed — ${verb} ok`),
    ];

    this.consoleLines.push(...emitted);
    return simulate(ok(emitted), 180);
  }

  async listSessions(): Promise<Result<readonly TclSession[]>> {
    return simulate(ok(SEED_SESSIONS));
  }
}
