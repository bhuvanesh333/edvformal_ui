import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RealPropertiesTableComponent } from '../real-properties-table/real-properties-table.component';
@Component({
  selector: 'app-properties-screen',
  standalone: true,
  imports: [RealPropertiesTableComponent],
  templateUrl: './properties-screen.component.html',
  styleUrl: './properties-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertiesScreenComponent {}
