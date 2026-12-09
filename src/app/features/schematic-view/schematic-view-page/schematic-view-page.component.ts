import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { injectService, TOKENS } from '@core/di/providers';
import type { PropertyNetlist } from '@core/domain/models/netlist';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { allNetClasses, netClassesForSignals, netNamesByClass } from '@core/services/netlist/netClasses';
import { buildPinTransitions } from '@core/services/netlist/signalTrace';
import { renderNetlist } from '@core/services/netlist/renderNetlist';
import { PropertyInfoPanelComponent } from '../property-info-panel/property-info-panel.component';
import { SchematicCanvasComponent } from '../schematic-canvas/schematic-canvas.component';
@Component({
  selector: 'app-schematic-view-page',
  standalone: true,
  imports: [
    NzAlertModule,
    NzButtonModule,
    NzIconModule,
    NzSpinModule,
    SchematicCanvasComponent,
    PropertyInfoPanelComponent,
  ],
  templateUrl: './schematic-view-page.component.html',
  styleUrl: './schematic-view-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SchematicViewPageComponent {
  readonly route = inject(ActivatedRoute);
  private readonly port = injectService(TOKENS.NetlistRepository);
  readonly svg = signal('');
  readonly error = signal('');
  readonly netlist = signal<PropertyNetlist | null>(null);
  readonly property = signal('');
  readonly loading = signal(false);
  readonly showProperty = signal(false);
  /** Set when the netlist arrived but drawing it failed, as opposed to fetching it. */
  readonly renderFailed = signal(false);
  readonly errorTitle = computed(() => {
    if (!this.property()) return 'Missing parameters';
    return this.renderFailed() ? 'Could not render the schematic' : 'Could not fetch the netlist';
  });
  readonly seedClasses = computed(() => {
    const netlist = this.netlist();
    return netlist ? netClassesForSignals(netlist, netlist.seedSignals) : [];
  });
  readonly coneClasses = computed(() => {
    const netlist = this.netlist();
    if (!netlist?.scoped) return [];
    const seeds = this.seedClasses();
    return allNetClasses(netlist).filter((cls) => !seeds.includes(cls));
  });
  readonly transitions = computed(() => {
    const netlist = this.netlist();
    return netlist ? buildPinTransitions(netlist) : [];
  });
  readonly netNames = computed(() => {
    const netlist = this.netlist();
    return netlist ? netNamesByClass(netlist) : new Map<string, string>();
  });
  private version = 0;
  constructor() {
    const subscription = this.route.queryParamMap.subscribe((params) => {
      const projectId = params.get('projectId');
      const property = params.get('property');
      this.property.set(property ?? '');
      document.title = property ? `Schematic — ${property}` : 'Schematic View';
      if (!projectId || !property) {
        this.error.set('Supply projectId and property to open the schematic.');
        return;
      }
      void this.load(projectId, property);
    });
    inject(DestroyRef).onDestroy(() => {
      this.version++;
      subscription.unsubscribe();
    });
  }
  async load(projectId: string, property: string) {
    const version = ++this.version;
    this.loading.set(true);
    this.error.set('');
    this.renderFailed.set(false);
    try {
      const [result, response] = await Promise.all([
        this.port.getPropertyNetlist(projectId, property),
        fetch('assets/netlist-default.svg'),
      ]);
      if (!response.ok) throw new Error('Could not load netlist symbols.');
      if (!result.ok) {
        if (version === this.version) this.error.set(result.error.message);
        return;
      }
      const svg = await renderNetlist(await response.text(), result.value);
      if (version !== this.version) return;
      this.netlist.set(result.value);
      this.svg.set(svg);
    } catch (error) {
      if (version === this.version) {
        this.renderFailed.set(true);
        this.error.set(error instanceof Error ? error.message : 'Could not render netlist.');
      }
    } finally {
      if (version === this.version) this.loading.set(false);
    }
  }
}
