import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  HostListener,
  inject,
  type OnDestroy,
  type OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { type AngularItemRenderer, InputWidgetAdapter } from '@golemui/angular';
import type { InputWidget, WithWidget } from '@golemui/core';
import type { GuiVisibleItem } from '@golemui/gui-components';
import type { DropdownProps, ListItem } from '@golemui/gui-shared/internals';
import {
  holdsFocus,
  searchItems,
  ValueText,
  type ItemFields,
} from '@golemui/gui-components/internals';
import { debounceTime, Subject, type Subscription } from 'rxjs';
import { DefaultListItemRenderer } from '../list/default-list.item-renderer';
import '@golemui/gui-components/label';
import '@golemui/gui-components/list';
import '@golemui/gui-components/errors';
import { deferHydrationAttr } from '../../utils/defer-hydration';
import { injectFloatingPanel } from '../../utils/floating-panel';

@Component({
  standalone: true,
  selector: 'gui-dropdown-control',
  imports: [CommonModule],
  providers: [InputWidgetAdapter],
  templateUrl: './dropdown.component.html',
  host: {
    class: 'gui-dropdown gui-field',
  },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class DropdownComponent implements OnInit, OnDestroy, WithWidget {
  widget!: InputWidget<string>;

  protected adapter: InputWidgetAdapter<string, DropdownProps<never>> = inject(InputWidgetAdapter);
  protected readonly deferHydration = deferHydrationAttr();
  private el = inject(ElementRef);

  inputRef = viewChild.required<ElementRef>('inputRef');
  listRef = viewChild.required<ElementRef>('listRef');

  protected defaultListItemRenderer: AngularItemRenderer<string> = DefaultListItemRenderer;

  protected listItems = signal<ListItem<never>[]>([]);
  protected isListVisible = signal(false);
  // The panel shows in the top layer while the list is visible, under the field.
  protected readonly floating = injectFloatingPanel(() => this.isListVisible());
  protected isFiltering = signal(false);

  // The text of the field while the user types in it. `undefined` shows the text of the value.
  protected typedText = signal<string | undefined>(undefined);
  // The picked item can be the only change, when two items have the same value. So each update counts.
  private readonly valueText = signal(new ValueText(), { equal: () => false });
  protected filteredItems = signal<ListItem<never>[]>([]);

  protected asyncFiltering = computed(() => {
    return !!this.widget.on?.filter;
  });

  protected displayItems = computed(() => {
    const data = this.adapter.templateData();
    if (this.isFiltering() && !this.asyncFiltering()) {
      return this.filteredItems();
    }
    return data.items || [];
  });

  /** The options to render, as the list reports them. */
  protected visibleItems = signal<GuiVisibleItem<any>[]>([]);

  protected fieldText = computed(() => {
    const data = this.adapter.templateData();
    // Read first, so that the kept item follows each value while the user types.
    const textOfValue = this.valueText().of(data.value, data.items, data as ItemFields);
    return this.typedText() ?? textOfValue;
  });

  protected debouncer = new Subject<string>();
  protected subscriptions: Subscription[] = [];

  ngOnInit(): void {
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.debouncer
        .pipe(debounceTime(this.adapter.templateData().inputDebounce ?? 500))
        .subscribe((value: string) => {
          // A pick or a leave can end the search while this text waits.
          if (value === (this.typedText() ?? '')) {
            this.inputValue(value);
          }
        }),
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((s) => s.unsubscribe());
    this.adapter.destroy();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.isListVisible()) return;

    if (!this.el.nativeElement.contains(event.target)) {
      // The browser can fill in the field without the focus, and then no `focusout` comes.
      this.endTyping();
      this.closeList();
    }
  }

  protected onPanelMouseDown(event: MouseEvent) {
    const target = event.target as Node;
    if (this.listRef()?.nativeElement?.contains(target)) return;
    event.preventDefault();
  }

  /** Opens the list: from a click on the field or the toggle. Focus alone does not (APG combobox). */
  protected showList() {
    this.isListVisible.set(true);

    setTimeout(() => {
      if (this.listRef()?.nativeElement) {
        this.listRef().nativeElement.scrollToSelectedIndex();
      }
    }, 0);
  }

  /** Escape and Alt+ArrowUp close the list and return focus to the field (APG combobox). */
  protected onWidgetKeyDown(event: KeyboardEvent) {
    const closing = event.key === 'Escape' || (event.altKey && event.key === 'ArrowUp');
    if (!closing || !this.isListVisible()) return;
    event.preventDefault();
    event.stopPropagation();
    this.isListVisible.set(false);
    this.isFiltering.set(false);
    this.inputRef().nativeElement.focus();
  }

  protected onToggleMouseDown(event: MouseEvent) {
    event.preventDefault();
  }

  protected onToggleClick(event: MouseEvent) {
    event.stopPropagation();
    if (this.isListVisible()) {
      this.isListVisible.set(false);
      this.isFiltering.set(false);
      this.inputRef().nativeElement.focus();
    } else {
      this.inputRef().nativeElement.focus();
      this.showList();
    }
  }

  protected onInputKeyDown(event: KeyboardEvent) {
    const key = event.key;

    switch (key) {
      case 'ArrowDown':
        event.preventDefault();
        this.isListVisible.set(true);

        setTimeout(() => {
          if (this.listRef()?.nativeElement) {
            this.listRef().nativeElement.focus();
            this.listRef().nativeElement.scrollToSelectedIndex();
          }
        }, 0);
        break;
      case 'Enter':
        if (!this.inputRef().nativeElement.value) {
          // Field is empty and enter pressed, we clear the selection
          this.adapter.onValueChanged(null);
          this.isListVisible.set(false);
          this.isFiltering.set(false);
        }
        break;
    }
  }

  protected onInput(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value;
    this.typedText.set(filterValue);
    this.debouncer.next(filterValue);
  }

  protected inputValue(filterValue: string) {
    const templateData = this.adapter.templateData();

    this.adapter.onFilter(filterValue);

    if (filterValue && !this.asyncFiltering()) {
      this.isFiltering.set(true);
      this.isListVisible.set(true);

      const filtered = searchItems(
        templateData.items || [],
        filterValue,
        templateData as ItemFields,
      );
      this.filteredItems.set(filtered);
    } else {
      this.isFiltering.set(false);
      this.filteredItems.set([...(templateData.items || [])]);
    }
  }

  protected onFocusOut(event: FocusEvent) {
    const newFocusTarget = event.relatedTarget as Node;

    if (newFocusTarget && this.el.nativeElement.contains(newFocusTarget)) {
      return;
    }

    this.endTyping();
    this.closeList();
  }

  /** The user left without a pick: the field shows its value again, and the search ends. */
  private endTyping() {
    // The text stays when the user only goes to another window.
    if (holdsFocus(this.inputRef().nativeElement)) {
      return;
    }
    const typedText = this.typedText();
    this.typedText.set(undefined);
    // At once, because the dropdown can leave the page now, for example with its tab.
    if (typedText) {
      this.inputValue('');
    }
  }

  protected onUpdateItems(event: Event) {
    const items = (event as CustomEvent).detail;
    this.listItems.set(items ? [...items] : []);
  }

  protected onVisibleItemsChange(event: Event) {
    this.visibleItems.set((event as CustomEvent<GuiVisibleItem<any>[]>).detail);
  }

  protected onValueChange(event: Event) {
    const value = (event as CustomEvent).detail.value;
    this.valueText.update((valueText) => {
      valueText.keep(this.listItems().find((item) => item.value === value));
      return valueText;
    });
    this.typedText.set(undefined);
    this.adapter.onValueChanged(value);
    this.adapter.onFilter('');
    this.isListVisible.set(false);
    this.isFiltering.set(false);
  }

  private closeList() {
    this.adapter.onBlur();
    this.isListVisible.set(false);
    this.isFiltering.set(false);
  }
}
