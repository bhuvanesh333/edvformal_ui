import type { SbyConfig } from '@core/domain/models';
import type { SbyFileDescriptor, SbyRepository } from '@core/ports';
import { err, notFound, ok, type Result } from '@core/result/Result';
import { generateSbyText } from '@core/services/SbyConfigBuilder';
import { simulate } from './latency';
import { SEED_SBY_FILES } from './seed';

export class MockSbyRepository implements SbyRepository {
  private readonly disk = new Map<string, string>(Object.entries(SEED_SBY_FILES));

  async listAvailable(): Promise<Result<readonly SbyFileDescriptor[]>> {
    const descriptors = [...this.disk.keys()].map<SbyFileDescriptor>((path) => ({
      path,
      name: path.replace(/.*\//, ''),
    }));
    return simulate(ok(descriptors));
  }

  async readSbyText(path: string): Promise<Result<string>> {
    const text = this.disk.get(path);
    if (text === undefined) return simulate(err(notFound(`File "${path}"`)));
    return simulate(ok(text));
  }

  async writeSby(path: string, contents: string): Promise<Result<void>> {
    this.disk.set(path, contents);
    return simulate(ok(undefined), 200);
  }

  async run(config: SbyConfig): Promise<Result<void>> {
    // Persist the rendered config the way the real runner would before invoking sby.
    this.disk.set(config.filename, generateSbyText(config));
    return simulate(ok(undefined), 350);
  }
}
