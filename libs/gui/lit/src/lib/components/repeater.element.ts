import type { InputWidget, WithWidget } from '@golemui/core';
import {
  findRepeaterRowFocus,
  focusAfterRowRemoval,
  repeaterButtonAriaLabel,
  type RepeaterProps,
  type RepeaterRowFocus,
} from '@golemui/gui-shared/internals';
import { formContext, inputContext, InputWidgetAdapter, type LitFormContext } from '@golemui/lit';
import { consume, provide } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, query, state } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';
import '@golemui/gui-components/label';
import '@golemui/gui-components/errors';

export class RepeaterElement extends LitElement implements WithWidget {
  widget!: InputWidget<Record<string, unknown>[]>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<Record<string, unknown>[], RepeaterProps<any>>();

  @state() isFocused = false;

  @query('.gui-repeater__main-card') private _repeaterRef!: any;

  subscriptions: Subscription[] = [];

  private rowFocus: RepeaterRowFocus | null = null;

  override createRenderRoot() {
    return this;
  }

  // Lit changes the DOM of the rows between `willUpdate` and `updated`.
  override willUpdate(changedProperties: any) {
    super.willUpdate(changedProperties);
    this.rowFocus = findRepeaterRowFocus(
      this._repeaterRef,
      this.adapter.templateData.rows?.length ?? 0,
    );
  }

  override updated(changedProperties: any) {
    super.updated(changedProperties);

    const { readonly, disabled } = this.adapter.templateData;
    this.classList.toggle('gui-repeater--readonly', !!readonly);
    this.classList.toggle('gui-repeater--disabled', !!disabled);

    focusAfterRowRemoval(this._repeaterRef, this.rowFocus);
    this.rowFocus = null;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-repeater', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  onFocusIn(event: FocusEvent) {
    event.stopPropagation();
    this.isFocused = true;
  }

  onFocusOut(event: FocusEvent) {
    event.stopPropagation();
    this.adapter.onBlur();
    this.isFocused = false;
  }

  override render() {
    const templateData = this.adapter.templateData;
    const showErrors =
      templateData.touched && templateData.errors && templateData.errors.length > 0;
    const readonly = !!templateData.readonly;
    const disabled = !!templateData.disabled;

    return html`
      <div
        id=${this.adapter.domId}
        class=${`gui-repeater__main-card gui-repeater__card ${this.isFocused ? 'gui-repeater__card--focused' : ''}`}
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
      >
        <gui-label
          .targetElement=${[this._repeaterRef]}
          .uid=${this.widget.uid}
          .idPrefix=${this.adapter.formName}
          .label=${templateData.label}
          .errors=${templateData.errors}
          .touched=${templateData.touched}
          .required=${templateData.validator?.required}
          .native=${false}
        ></gui-label>
        ${repeat(
          templateData.rows ?? [],
          (row) => row.uid,
          (row, index) => html`
            <div class="gui-repeater__card">
              <div class="gui-repeater__card-header">
                ${templateData.title
                  ? html`<span class="gui-repeater__card-title"
                      >${templateData.title} ${index + 1}</span
                    >`
                  : nothing}
                ${readonly
                  ? nothing
                  : html`<button
                      type="button"
                      tabindex="0"
                      class="gui-button gui-button--sm gui-repeater__remove-btn"
                      @click=${() => this.removeItem(index)}
                      ?disabled=${disabled}
                      aria-label=${repeaterButtonAriaLabel(templateData.removeLabel, 'remove') ??
                      nothing}
                    >
                      ${templateData.removeButtonIcon
                        ? html`<span
                            class="gui-widget-icon gui-button-icon ${templateData.removeButtonIcon}"
                            data-icon=${templateData.removeButtonIcon}
                            aria-hidden="true"
                          ></span>`
                        : nothing}
                      ${templateData.removeLabel ?? 'Remove'}
                    </button>`}
              </div>
              <gui-widget .widget=${row}></gui-widget>
            </div>
          `,
        )}
        ${readonly
          ? nothing
          : html`<button
              type="button"
              tabindex="0"
              class="gui-button gui-repeater__add-btn"
              @click=${() => this.addItem()}
              ?disabled=${disabled}
              aria-label=${repeaterButtonAriaLabel(templateData.addLabel, 'add') ?? nothing}
            >
              ${templateData.addButtonIcon
                ? html`<span
                    class="gui-widget-icon gui-button-icon ${templateData.addButtonIcon}"
                    data-icon=${templateData.addButtonIcon}
                    aria-hidden="true"
                  ></span>`
                : nothing}
              ${templateData.addLabel ?? 'Add'}
            </button>`}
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

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }

  /** Read only and disabled freeze the number of rows: adding and removing do nothing, whoever calls them. */
  private get locked(): boolean {
    const { readonly, disabled } = this.adapter.templateData;
    return !!readonly || !!disabled;
  }

  private addItem() {
    if (this.locked) return;
    const newValue = [...(this.adapter.templateData.value ?? []), {}];
    this.adapter.onValueChanged(newValue);
    this.requestUpdate();
  }

  private removeItem(index: number) {
    if (this.locked) return;
    const items = (this.adapter.templateData.value ?? []).filter((_, i) => index !== i);
    // Make sure we don't keep object references
    if ('structuredClone' in window) {
      this.adapter.onRowRemoved(structuredClone(items), index);
    } else {
      this.adapter.onRowRemoved(JSON.parse(JSON.stringify(items)), index);
    }
    this.requestUpdate();
  }
}

safeDefine('gui-repeater-input', RepeaterElement);
