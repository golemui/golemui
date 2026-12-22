import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { DisplayWidgetAdapter } from '@golemui/angular';
import type { DisplayWidget, WithWidget } from '@golemui/core';
import type { ChartSelectDetail } from '@golemui/gui-components';
import type { ChartProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/chart';
import { deferHydrationAttr } from '../../utils/defer-hydration';

@Component({
  standalone: true,
  selector: 'gui-chart-display',
  providers: [DisplayWidgetAdapter],
  templateUrl: './chart.component.html',
  host: { class: 'gui-chart-field gui-field' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class ChartComponent implements OnInit, OnDestroy, WithWidget {
  widget!: DisplayWidget;
  protected adapter: DisplayWidgetAdapter<ChartProps> = inject(DisplayWidgetAdapter);
  protected readonly deferHydration = deferHydrationAttr();

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }

  ngOnDestroy(): void {
    this.adapter.destroy();
  }

  /** Emits `click` with the point that the user picked. */
  onSelect(event: Event) {
    this.adapter.emitClick((event as CustomEvent<ChartSelectDetail>).detail);
  }
}
