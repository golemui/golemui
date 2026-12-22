import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { ActionWidgetAdapter } from '@golemui/angular';
import type { ActionWidget, WithWidget } from '@golemui/core';
import { widgetTooltip, type LinkProps } from '@golemui/gui-shared/internals';
import { safeHref } from '@golemui/gui-components/internals';
import '@golemui/gui-components/link';
import '@golemui/gui-components/tooltip';
import { deferHydrationAttr } from '../../utils/defer-hydration';

@Component({
  standalone: true,
  selector: 'gui-link-interactive',
  providers: [ActionWidgetAdapter],
  templateUrl: './link.component.html',
  host: { class: 'gui-link gui-field' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class LinkComponent implements OnInit, OnDestroy, WithWidget {
  widget!: ActionWidget;
  protected adapter: ActionWidgetAdapter<LinkProps> = inject(ActionWidgetAdapter);
  protected readonly deferHydration = deferHydrationAttr();

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }

  ngOnDestroy(): void {
    this.adapter.destroy();
  }

  /** The link's tooltip, or undefined for none. */
  protected readonly tooltip = computed(() => {
    const { tooltip, label, ariaLabel } = this.adapter.templateData();
    return widgetTooltip(this.adapter.domId, tooltip, label, ariaLabel);
  });

  /** The link's `ariaLabel`, or the tooltip's text when it names the link. */
  protected readonly ariaLabel = computed(() => {
    const tooltip = this.tooltip();
    return tooltip?.type === 'label' ? tooltip.text : this.adapter.templateData().ariaLabel;
  });

  /** The link's href: none while it is disabled, so it renders its label as text. */
  protected readonly href = computed(() => {
    const { disabled, href } = this.adapter.templateData();
    return disabled === true ? undefined : href;
  });

  /** Emits `click` with the href the link follows, or none when it renders as text. */
  onClick() {
    const { disabled, href } = this.adapter.templateData();
    if (disabled === true) return;
    this.adapter.emitClick({ href: safeHref(href) });
  }
}
