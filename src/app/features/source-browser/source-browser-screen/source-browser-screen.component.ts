import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NzTreeModule, type NzTreeNodeOptions } from 'ng-zorro-antd/tree';
import type { HierarchyNode } from '@core/domain/models';
import { injectService, TOKENS } from '@core/di/providers';
import { ok } from '@core/result/Result';
import { projectSourcePaths } from '@features/workspace/project-sources';
import { repositoryResource } from '@shared/utils/repositoryResource';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { CodeEditorComponent } from '@features/editor/code-editor/code-editor.component';
import { EditorStateService } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-source-browser-screen',
  imports: [
    ScreenContainerComponent,
    PanelComponent,
    AsyncBoundaryComponent,
    CodeEditorComponent,
    NzTreeModule,
  ],
  templateUrl: './source-browser-screen.component.html',
  styleUrl: './source-browser-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceBrowserScreenComponent {
  readonly editor = inject(EditorStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly repo = injectService(TOKENS.ProjectRepository);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  readonly hierarchy = repositoryResource(() => this.repo.getHierarchy(), [] as readonly HierarchyNode[]);
  readonly tree = computed(() => this.nodes(this.hierarchy.data()));
  readonly source = repositoryResource(async () => {
    if (this.editor.active()) return ok(true);
    const project = this.workspace.project();
    let path: string | undefined;
    if (project) {
      const paths = await projectSourcePaths(this.files, project.id);
      path = paths[0];
    } else {
      const files = await this.repo.listSourceFiles();
      if (!files.ok) return files;
      path = (files.value.find((f) => f.isTop) ?? files.value[0])?.path;
    }
    if (project?.id !== this.workspace.project()?.id) return ok(false);
    if (path) {
      const opened = await this.editor.open(project?.id ?? 'legacy', path);
      if (!opened.ok) return opened;
    }
    return ok(true);
  }, false);
  private nodes(nodes: readonly HierarchyNode[]): NzTreeNodeOptions[] {
    const glyph = { module: '▣', instance: '▤', signal: '◇', flop: '▭', port: '▷' };
    return nodes.map((n) => ({
      key: n.id,
      title: glyph[n.nodeKind] + ' ' + n.label + (n.moduleType ? ' : ' + n.moduleType : ''),
      expanded: true,
      isLeaf: !n.children?.length,
      children: n.children ? this.nodes(n.children) : undefined,
    }));
  }
}
