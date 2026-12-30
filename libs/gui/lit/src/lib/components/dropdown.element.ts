import type { InputWidget, WithWidget } from '@golemui/core';
import { InputWidgetAdapter, type LitFormContext, formContext, inputContext } from '@golemui/lit';
import type { DropdownProps, ListItem } from '@golemui/gui-shared/internals';
import {
  GUIFloatingPanel,
  holdsFocus,
  type ItemFields,
  searchItems,
  ValueText,
} from '@golemui/gui-components/internals';
import type { GuiVisibleItem } from '@golemui/gui-components';
import { consume, provide } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { property, query, state } from 'lit/decorators.js';
import { cspStyleMap, safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { debounceTime, Subject, type Subscription } from 'rxjs';
import { defaultListItemRenderer } from './default-list-item-renderer.js';
import '@golemui/gui-components/label';
import '@golemui/gui-components/list';
import '@golemui/gui-components/errors';
import { live } from 'lit/directives/live.js';

export class DropdownElement extends LitElement implements WithWidget {
  widget!: InputWidget<string>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<string, DropdownProps<never>>();

  debouncer = new Subject<string>();
  subscriptions: Subscription[] = [];

  @state() private _visibleItems: GuiVisibleItem<any>[] = [];
  @state() private _filteredItems: ListItem<never>[] = [];
  @state() private _listItems: ListItem<never>[] = [];
  @state() private _isFiltering = false;
  @state() private _isListVisible = false;

  // The panel shows in the top layer while the list is visible, under the field.
  private readonly floating = new GUIFloatingPanel({
    panel: () => this.querySelector<HTMLElement>(':scope > .gui-widget > .gui-picker__panel'),
    anchor: () => this.querySelector(':scope > .gui-widget'),
  });
  private readonly valueText = new ValueText();
  // The text of the field while the user types in it. `undefined` shows the text of the value.
  @state() private _typedText: string | undefined = undefined;

  @query('input') private _inputRef!: any;
  @query('gui-list') private _listRef!: any;
  @query('.gui-picker__panel') private _panelRef!: any;

  onDocumentClick = (event: MouseEvent) => {
    if (!this._isListVisible) return;

    const path = event.composedPath();
    const clickedInsideInput = this._inputRef && path.includes(this._inputRef);
    const clickedInsidePanel = this._panelRef && path.includes(this._panelRef);

    if (!clickedInsideInput && !clickedInsidePanel) {
      // The browser can fill in the field without the focus, and then no `focusout` comes.
      this._endTyping();
      this._isListVisible = false;
    }
  };

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    // A server render runs connectedCallback without a document.
    if (typeof document !== 'undefined') {
      document.addEventListener('click', this.onDocumentClick);
    }
    this.classList.add('gui-dropdown', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this._filteredItems = this.adapter.templateData.items;

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => {
        const data = this.adapter.templateData;
        if (data.items && this._listItems?.length === 0 && this._filteredItems?.length === 0) {
          this._filteredItems = data.items;
          this._listItems = data.items;
        }
        this.requestUpdate();
      }),
      this.debouncer
        .pipe(debounceTime(this.adapter.templateData.inputDebounce ?? 500))
        .subscribe((value: string) => {
          // A pick or a leave can end the search while this text waits.
          if (value === (this._typedText ?? '')) {
            this._filterItems(value);
          }
        }),
    );
  }

  protected override updated() {
    this.floating.sync(this._isListVisible);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.floating.dispose();
    document.removeEventListener('click', this.onDocumentClick);
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }

  private _onVisibleItemsChange(e: CustomEvent<GuiVisibleItem<any>[]>) {
    this._visibleItems = e.detail;
  }

  private _onUpdateItems(e: CustomEvent) {
    this._listItems = e.detail || [];
  }

  private _onValueChange(e: CustomEvent) {
    const value = e.detail.value;
    this.valueText.keep(this._listItems.find((item) => item.value === value));
    this._typedText = undefined;
    this.adapter.onValueChanged(value);
    this.adapter.onFilter('');
    this._isFiltering = false;
    this._isListVisible = false;
  }

  private async _onKeyDown(event: Event) {
    const key = (event as KeyboardEvent).key;

    switch (key) {
      case 'ArrowDown':
        event.preventDefault();
        this._isListVisible = true;
        await this.updateComplete;
        this._listRef.focus();
        this._listRef.scrollToSelectedIndex();
        break;
      case 'Enter':
        if (!this._inputRef.value) {
          // Field is empty and enter pressed, we clear the selection
          this.adapter.onValueChanged(null);
          this._isListVisible = false;
          this._isFiltering = false;
        }
        break;
    }
  }

  private _onInput(event: InputEvent) {
    this._typedText = (event.target as HTMLInputElement).value;
    this.debouncer.next(this._typedText);
  }

  private _filterItems(filterValue: string) {
    const templateData = this.adapter.templateData;
    const asyncFiltering = !!this.widget.on?.filter;

    this.adapter.onFilter(filterValue);

    if (filterValue && !asyncFiltering) {
      this._isFiltering = true;
      this._isListVisible = true;

      this._filteredItems = searchItems(
        templateData.items || [],
        filterValue,
        templateData as ItemFields,
      );
    } else {
      this._isFiltering = false;
      this._filteredItems = [...(templateData.items || [])];
    }
  }

  /** Escape and Alt+ArrowUp close the list and return focus to the field (APG combobox). */
  private _onWidgetKeyDown(event: Event) {
    const { key, altKey } = event as KeyboardEvent;
    const closing = key === 'Escape' || (altKey && key === 'ArrowUp');
    if (!closing || !this._isListVisible) return;
    event.preventDefault();
    event.stopPropagation();
    this._isListVisible = false;
    this._isFiltering = false;
    this._inputRef?.focus();
  }

  /** Opens the list: from a click on the field or the toggle. Focus alone does not. */
  private _showList = async () => {
    this._isListVisible = true;

    await this.updateComplete;

    this._listRef.scrollToSelectedIndex();
  };

  private _onToggleMouseDown = (event: MouseEvent) => {
    event.preventDefault();
  };

  private _onToggleClick = (event: Event) => {
    event.stopPropagation();
    if (this._isListVisible) {
      this._isListVisible = false;
      this._isFiltering = false;
      this._inputRef?.focus();
    } else {
      this._inputRef?.focus();
      this._showList();
    }
  };

  private _onPanelMouseDown(event: MouseEvent) {
    const target = event.target as Node;
    if (this._listRef && this._listRef.contains(target)) return;
    event.preventDefault();
  }

  private _onFocusOut(event: FocusEvent) {
    const newFocusTarget = event.relatedTarget as Node;

    if (newFocusTarget && this.contains(newFocusTarget)) {
      return;
    }

    this._endTyping();
    this.adapter.onBlur();
    this._isListVisible = false;
    this._isFiltering = false;
  }

  /** The user left without a pick: the field shows its value again, and the search ends. */
  private _endTyping() {
    // The text stays when the user only goes to another window.
    if (holdsFocus(this._inputRef)) {
      return;
    }
    const typedText = this._typedText;
    this._typedText = undefined;
    // At once, because the dropdown can leave the page now, for example with its tab.
    if (typedText) {
      this._filterItems('');
    }
  }

  override render() {
    const { domId } = this.adapter;
    const templateData = this.adapter.templateData;
    const showErrors =
      templateData.touched && templateData.errors && templateData.errors.length > 0;

    const itemRenderer = this.adapter.getItemRenderer(
      templateData.itemRenderer,
      defaultListItemRenderer,
    );

    const valueText = this.valueText.of(
      templateData.value,
      templateData.items,
      templateData as ItemFields,
    );

    const asyncFiltering = !!this.widget.on?.filter;

    return html`
      <gui-label
        .targetElement=${[this._listRef, this._inputRef]}
        .uid=${this.widget.uid}
        .idPrefix=${this.adapter.formName}
        .label=${templateData.label}
        .hint=${templateData.hint}
        .errors=${templateData.errors}
        .touched=${templateData.touched}
        .required=${templateData.validator?.required}
        .native=${false}
      ></gui-label>

      <div class="gui-widget" @keydown=${this._onWidgetKeyDown} @focusout=${this._onFocusOut}>
        ${templateData.icon
          ? html`<span
              class=${classMap({ 'gui-widget-icon': true, [templateData.icon]: true })}
              data-icon=${templateData.icon}
              aria-hidden="true"
            ></span>`
          : nothing}
        <input
          type="text"
          role="combobox"
          id=${domId}
          data-cy=${`${this.widget.uid}_textinput`}
          class=${classMap({
            'gui-widget-input': true,
            'gui-dropdown--icon': !!templateData.icon,
          })}
          .value=${live(this._typedText ?? valueText)}
          ?required=${templateData.validator?.required}
          ?disabled=${templateData.disabled}
          ?readonly=${templateData.readonly}
          placeholder=${templateData.placeholder ?? ''}
          autocomplete=${(templateData.autocomplete as any) || nothing}
          @keydown=${this._onKeyDown}
          @input=${this._onInput}
          @click=${this._showList}
          aria-expanded=${this._isListVisible ? 'true' : 'false'}
          aria-controls=${`${domId}-list`}
          aria-autocomplete="list"
          aria-labelledby=${templateData.label ? `${domId}_label` : nothing}
          aria-describedby=${templateData.hint ? `${domId}_hint` : nothing}
        />
        <button
          type="button"
          class="gui-dropdown__arrow"
          aria-label=${templateData.toggleAriaLabel ?? 'Show options'}
          aria-haspopup="listbox"
          aria-expanded=${this._isListVisible ? 'true' : 'false'}
          aria-controls=${`${domId}-list`}
          ?disabled=${templateData.disabled}
          @mousedown=${this._onToggleMouseDown}
          @click=${this._onToggleClick}
        >
          <span class="gui-caret" aria-hidden="true"></span>
        </button>

        <div
          class="gui-picker__panel"
          popover="manual"
          ?hidden=${!this._isListVisible}
          @mousedown=${this._onPanelMouseDown}
        >
          <gui-list
            id=${`${domId}-list`}
            .uid=${this.widget.uid}
            .idPrefix=${this.adapter.formName}
            .value=${live(templateData.value === undefined ? '' : templateData.value)}
            .valueField=${templateData.valueField! as string}
            .items=${this._isFiltering && !asyncFiltering
              ? this._filteredItems
              : templateData.items}
            .itemHeight=${templateData.itemHeight}
            .height=${templateData.height}
            ?required=${templateData.validator?.required}
            .touched=${templateData.touched}
            ?disabled=${templateData.disabled}
            ?readonly=${templateData.readonly}
            ?hidden=${!this._isListVisible}
            @gui-visible-items-change=${this._onVisibleItemsChange}
            @gui-update-items=${this._onUpdateItems}
            @gui-input=${this._onValueChange}
          >
            ${this._visibleItems.map((item) => {
              const labelField = templateData.labelField ?? 'label';
              const isObject = item.template !== null && typeof item.template === 'object';
              const template =
                isObject && labelField && itemRenderer === defaultListItemRenderer
                  ? item.template[labelField]
                  : item.template;

              return html`
                <div
                  role="option"
                  tabindex="-1"
                  class="gui-list__item-wrapper"
                  id=${item.id}
                  style=${cspStyleMap({ height: `${templateData.itemHeight || 40}px` })}
                  aria-selected=${item.selected ? 'true' : 'false'}
                  aria-disabled=${item.disabled ? 'true' : 'false'}
                >
                  ${itemRenderer({
                    template: template as string,
                    value: item.value,
                    index: item.index,
                    selected: item.selected,
                    disabled: item.disabled,
                    focused: item.focused,
                  })}
                </div>
              `;
            })}
          </gui-list>
          ${showErrors
            ? html`<gui-errors
                panel
                .uid=${this.widget.uid}
                .idPrefix=${this.adapter.formName}
                .errors=${templateData.errors}
                .touched=${templateData.touched}
              ></gui-errors>`
            : nothing}
        </div>
      </div>

      ${showErrors
        ? html`<gui-errors
            .uid=${this.widget.uid}
            .idPrefix=${this.adapter.formName}
            .errors=${templateData.errors}
            .touched=${templateData.touched}
          ></gui-errors>`
        : nothing}
    `;
  }
}

safeDefine('gui-dropdown-input', DropdownElement);
