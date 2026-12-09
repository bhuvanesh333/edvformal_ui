import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { SCREENS } from '@config/screens';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { TclConsoleStateService } from '../tcl-console-state.service';

@Component({
  selector: 'app-tcl-console-screen',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    NzAlertModule,
    NzBadgeModule,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzListModule,
    NzTabsModule,
    NzTooltipModule,
    AsyncBoundaryComponent,
    PanelComponent,
    ScreenContainerComponent,
  ],
  providers: [TclConsoleStateService],
  templateUrl: './tcl-console-screen.component.html',
  styleUrl: './tcl-console-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclConsoleScreenComponent {
  readonly state = inject(TclConsoleStateService);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly tab = signal(0);
  readonly sessionBadges = { active: 'success', running: 'processing', idle: 'default' } as const;
  readonly actions = [
    { label: 'Launch New Session', message: 'Launching session…', success: false, primary: true },
    {
      label: 'Configure Remote Server',
      message: 'Opening remote configuration…',
      success: false,
      primary: false,
    },
    { label: 'Synchronize with DB', message: 'Synchronized with database', success: true, primary: false },
    { label: 'Reload Setup Script', message: 'Reloading setup.tcl…', success: false, primary: false },
  ];
  constructor() {
    void this.state.loadLines();
    void this.state.loadSessions();
    let disposed = false;
    inject(DestroyRef).onDestroy(() => {
      disposed = true;
    });
    effect(() => {
      this.state.lines();
      this.tab();
      queueMicrotask(() => {
        if (disposed) return;
        for (const node of this.element.nativeElement.querySelectorAll<HTMLElement>('.console-output'))
          node.scrollTop = node.scrollHeight;
      });
    });
  }
  historyKey(event: KeyboardEvent): void {
    if (this.state.historyKey(event.key)) event.preventDefault();
  }
  submit(event: Event): void {
    event.preventDefault();
    void this.state.submit();
  }
  notify(message: string, success = false): void {
    if (success) this.message.success(message);
    else this.message.info(message);
  }
  navigate(screenId: string): void {
    const screen = SCREENS.find((item) => item.id === screenId);
    if (screen) void this.router.navigateByUrl(screen.path);
    else this.message.info('This screen is not available yet.');
  }
}
