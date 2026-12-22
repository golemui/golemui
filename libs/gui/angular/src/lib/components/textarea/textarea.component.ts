import { CommonModule } from '@angular/common';
import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { InputWidgetAdapter } from '@golemui/angular';
import type { InputWidget, WithWidget } from '@golemui/core';
import type { StringValidator } from '@golemui/gui-validators';
import type { TextareaProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/textarea';
import { deferHydrationAttr } from '../../utils/defer-hydration';

@Component({
  standalone: true,
  selector: 'gui-textarea-control',
  imports: [CommonModule],
  providers: [InputWidgetAdapter],
  templateUrl: './textarea.component.html',
  host: {
    class: 'gui-textarea gui-field',
  },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class TextareaComponent implements OnInit, OnDestroy, WithWidget {
  widget!: InputWidget<string>;

  protected adapter: InputWidgetAdapter<string, TextareaProps, StringValidator> =
    inject(InputWidgetAdapter);
  protected readonly deferHydration = deferHydrationAttr();

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }

  ngOnDestroy(): void {
    this.adapter.destroy();
  }

  valueChanged(event: Event) {
    const value = (event as CustomEvent).detail.value;
    this.adapter.onValueChanged(value);
  }
}
