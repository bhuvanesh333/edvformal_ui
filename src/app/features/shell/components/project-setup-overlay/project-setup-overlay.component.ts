import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NewProjectScreenComponent } from '@features/new-project/new-project-screen/new-project-screen.component';
@Component({
  selector: 'app-project-setup-overlay',
  standalone: true,
  imports: [NewProjectScreenComponent],
  templateUrl: './project-setup-overlay.component.html',
  styleUrl: './project-setup-overlay.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSetupOverlayComponent {}
