import type { RunPort, RunStatus, RunStatusListener, TclRunReport, Unsubscribe } from '@core/ports';
import { mapResult, type Result } from '@core/result/Result';
import { resolveWebSocketUrl, RunLogSocket, toRunStatus, type ServerRunStatus } from '../../websocket';
import type { HttpClient } from './HttpClient';

/** REST + websocket implementation of `RunPort` against edvformal_server. */
export class HttpRunAdapter implements RunPort {
  constructor(
    private readonly http: HttpClient,
    private readonly apiBaseUrl: string,
  ) {}

  async getStatus(projectId: string): Promise<Result<RunStatus>> {
    const response = await this.http.get<ServerRunStatus>(`/projects/${encodeURIComponent(projectId)}/run`);
    return mapResult(response, toRunStatus);
  }

  async start(projectId: string): Promise<Result<RunStatus>> {
    const response = await this.http.post<ServerRunStatus>(`/projects/${encodeURIComponent(projectId)}/run`);
    return mapResult(response, toRunStatus);
  }

  async startTcl(projectId: string): Promise<Result<RunStatus>> {
    const response = await this.http.post<ServerRunStatus>(
      `/projects/${encodeURIComponent(projectId)}/tcl-run`,
    );
    return mapResult(response, toRunStatus);
  }

  async stop(projectId: string): Promise<Result<RunStatus>> {
    const response = await this.http.post<ServerRunStatus>(
      `/projects/${encodeURIComponent(projectId)}/run/stop`,
    );
    return mapResult(response, toRunStatus);
  }

  async getTclReport(projectId: string): Promise<Result<TclRunReport>> {
    return this.http.get<TclRunReport>(`/projects/${encodeURIComponent(projectId)}/tcl-run/report`);
  }

  watchLog(projectId: string, listener: RunStatusListener): Unsubscribe {
    const url = resolveWebSocketUrl(
      this.apiBaseUrl,
      `/projects/${encodeURIComponent(projectId)}/run/watch`,
      new URLSearchParams(),
    );

    const socket = new RunLogSocket(url, listener);
    socket.connect();
    return () => socket.close();
  }
}
