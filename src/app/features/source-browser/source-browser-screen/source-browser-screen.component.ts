import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { WorkspaceEditorPaneComponent } from '@features/project-files/workspace-editor-pane/workspace-editor-pane.component';
@Component({
  selector: 'app-source-browser-screen',
  standalone: true,
  imports: [ScreenContainerComponent, WorkspaceEditorPaneComponent],
  templateUrl: './source-browser-screen.component.html',
  styleUrl: './source-browser-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceBrowserScreenComponent {}
