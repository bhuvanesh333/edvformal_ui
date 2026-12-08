import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { MenuBarComponent } from '../menu-bar/menu-bar.component';

/** Top strip: brand, menu bar, active-project identity and global search. */
@Component({
  selector: 'app-title-bar',
  standalone: true,
  imports: [BrandMarkComponent, FormsModule, MenuBarComponent, NzIconModule, NzInputModule, NzTagModule],
  templateUrl: './title-bar.component.html',
  styleUrl: './title-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TitleBarComponent {
  readonly state = inject(WorkspaceStateService);
  private readonly router = inject(Router);
  private readonly shell = inject(ShellStateService);
  readonly query = this.shell.globalSearchQuery;

  /** Opens the project-wide search screen. */
  search(): void {
    if (this.query().trim()) void this.router.navigateByUrl('/search');
  }
}
