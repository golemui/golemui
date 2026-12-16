import { Component, inject, type OnDestroy, type OnInit } from '@angular/core';
import { LayoutWidgetAdapter, WidgetDirective } from '@golemui/angular';
import type { FormWidget, LayoutWidget, WithWidget } from '@golemui/core';
import {
  cardClasses,
  cardHeadingTag,
  cardRegions,
  warnCardProblems,
  type CardProps,
} from '@golemui/gui-shared/internals';

/**
 * The card layout widget: the `.gui-card` classes, with the child each of `media`, `body` and
 * `footer` names in its region, and the title and subtitle in the header.
 */
@Component({
  standalone: true,
  selector: 'gui-card-layout',
  imports: [WidgetDirective],
  providers: [LayoutWidgetAdapter],
  templateUrl: './card.component.html',
  host: {
    class: 'gui-card-field gui-field',
  },
})
export class CardComponent implements OnInit, OnDestroy, WithWidget {
  widget!: LayoutWidget;
  protected adapter: LayoutWidgetAdapter<CardProps> = inject(LayoutWidgetAdapter);
  protected readonly cardClasses = cardClasses;
  protected readonly cardHeadingTag = cardHeadingTag;

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }

  ngOnDestroy(): void {
    this.adapter.destroy();
  }

  protected regions(props: Partial<CardProps>, children: FormWidget<string>[] | undefined) {
    const regions = cardRegions(this.widget.uid, props, this.widget.children, children ?? []);
    warnCardProblems(this.widget.uid, regions.problems);
    return regions;
  }
}
