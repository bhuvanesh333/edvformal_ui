import type { TclFileDescriptor, TclRepository } from '@core/ports';
import { err, notFound, ok, type Result } from '@core/result/Result';
import { simulate } from './latency';

export class MockTclRepository implements TclRepository {
  private readonly disk = new Map<string, string>();

  async listAvailable(): Promise<Result<readonly TclFileDescriptor[]>> {
    const descriptors = [...this.disk.keys()].map<TclFileDescriptor>((path) => ({
      path,
      name: path.replace(/.*\//, ''),
    }));
    return simulate(ok(descriptors));
  }

  async readTclText(path: string): Promise<Result<string>> {
    const text = this.disk.get(path);
    if (text === undefined) return simulate(err(notFound(`File "${path}"`)));
    return simulate(ok(text));
  }

  async writeTcl(path: string, contents: string): Promise<Result<void>> {
    this.disk.set(path, contents);
    return simulate(ok(undefined), 200);
  }
}
