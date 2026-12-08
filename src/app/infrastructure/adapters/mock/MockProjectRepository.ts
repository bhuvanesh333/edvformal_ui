import { SourceFileKind } from '@core/domain/enums';
import type { HierarchyNode, Project, SourceFile } from '@core/domain/models';
import type { ProjectRepository } from '@core/ports';
import { domainError, err, ok, type Result } from '@core/result/Result';
import { sbyParser } from '@core/services/SbyParser';
import { simulate } from './latency';
import { SEED_FILE_CONTENTS, SEED_HIERARCHY, SEED_PROJECT, SEED_SOURCE_FILES } from './seed';

const classify = (name: string): SourceFileKind => {
  if (name.endsWith('.sva')) return SourceFileKind.Sva;
  if (name.endsWith('.svh')) return SourceFileKind.Header;
  if (name.endsWith('.pkg.sv')) return SourceFileKind.Package;
  return SourceFileKind.Rtl;
};

/**
 * In-memory project database.
 *
 * Mutations are kept in this adapter so the rest of the app never assumes the
 * data is static — swapping in the HTTP adapter changes nothing upstream.
 */
export class MockProjectRepository implements ProjectRepository {
  private project: Project = SEED_PROJECT;
  private files: SourceFile[] = [...SEED_SOURCE_FILES];
  private contents = new Map<string, string>(Object.entries(SEED_FILE_CONTENTS));
  private hierarchy: readonly HierarchyNode[] = SEED_HIERARCHY;
  private nextId = 1000;

  async getCurrent(): Promise<Result<Project>> {
    return simulate(ok(this.project));
  }

  async listSourceFiles(): Promise<Result<readonly SourceFile[]>> {
    return simulate(ok([...this.files]));
  }

  async getHierarchy(): Promise<Result<readonly HierarchyNode[]>> {
    return simulate(ok(this.hierarchy));
  }

  async readFile(path: string): Promise<Result<string>> {
    const basename = path.replace(/.*\//, '');
    const text = this.contents.get(basename) ?? this.contents.get(path);

    if (text === undefined) {
      return simulate(err(domainError('NOT_FOUND', `No contents available for ${path}`)));
    }
    return simulate(ok(text));
  }

  async writeFile(path: string, contents: string): Promise<Result<void>> {
    this.contents.set(path.replace(/.*\//, ''), contents);
    return simulate(ok(undefined), 200);
  }

  async addFiles(paths: readonly string[]): Promise<Result<readonly SourceFile[]>> {
    const added = paths.filter(Boolean).map((path) => this.makeFile(path));
    this.files = [...this.files, ...added];
    return simulate(ok([...this.files]), 260);
  }

  async addDirectory(directory: string): Promise<Result<readonly SourceFile[]>> {
    const scanned = ['alu.sv', 'decode.sv', 'regfile.sv'].map((name) =>
      this.makeFile(`${directory.replace(/\/+$/, '')}/${name}`),
    );
    this.files = [...this.files, ...scanned];
    return simulate(ok([...this.files]), 320);
  }

  async reanalyze(): Promise<Result<readonly SourceFile[]>> {
    return simulate(ok([...this.files]), 420);
  }

  async loadFromSby(sbyPath: string, sbyText: string): Promise<Result<Project>> {
    const parseResult = sbyParser.parse(sbyText);
    if (!parseResult.ok) return parseResult;

    const parsed = parseResult.value;
    const root = sbyPath ? sbyPath.replace(/\/[^/]+$/, '') : this.project.root;
    const topModule = sbyParser.inferTopModule(parsed, this.project.topModule);
    const name = sbyPath ? sbyPath.replace(/.*\//, '') : `${topModule}.sby`;

    this.project = {
      id: `prj-${topModule}`,
      name,
      root,
      topModule,
      // Deterministic, unlike the prototype's Math.random revision.
      revision: `#${200 + (parsed.files.length % 99)}`,
    };

    this.files = parsed.files.map((path, index) => {
      const basename = path.replace(/.*\//, '');
      const isTop = basename.replace(/\.\w+$/, '') === topModule;
      const kind = classify(basename);

      return {
        id: `f-${++this.nextId}`,
        name: basename,
        path,
        kind,
        isTop,
        lineCount: 80 + ((index * 37) % 240),
        sizeBytes: 2048 + ((index * 911) % 7168),
        ...(kind === SourceFileKind.Rtl ? { boundProperties: isTop ? 128 : 8 + ((index * 13) % 40) } : {}),
        hasWarning: false,
      } satisfies SourceFile;
    });

    return simulate(ok(this.project), 300);
  }

  private makeFile(path: string): SourceFile {
    const name = path.replace(/.*\//, '');
    return {
      id: `f-${++this.nextId}`,
      name,
      path,
      kind: classify(name),
      isTop: false,
      lineCount: 120,
      sizeBytes: 3584,
      hasWarning: false,
    };
  }
}
