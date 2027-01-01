import { Component, inject, type OnDestroy, type OnInit } from '@angular/core';
import { DisplayWidgetAdapter } from '@golemui/angular';
import type { DisplayWidget, WithWidget } from '@golemui/core';
import { BADGE_CLASS } from '@golemui/ui-testing/app-features';

/** The own widget of a host in the tests of a running app: a text in a `span`. */
@Component({
  selector: 'gui-test-own-badge',
  providers: [DisplayWidgetAdapter],
  template: `<span [class]="badgeClass">{{ adapter.templateData().text }}</span>`,
})
export class OwnBadgeComponent implements OnInit, OnDestroy, WithWidget {
  widget!: DisplayWidget;
  protected readonly badgeClass = BADGE_CLASS;
  protected adapter: DisplayWidgetAdapter<{ text: string }> = inject(DisplayWidgetAdapter);

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }

  ngOnDestroy(): void {
    this.adapter.destroy();
  }
}
