import { html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { cspStyleMap } from '@golemui/lit-utils';
import { safeDefine } from '@golemui/lit-utils';
import { classMap } from 'lit/directives/class-map.js';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { GUIPillsNavigationController } from '../controllers/pills-navigation.controller.js';
import { addErrors, addLabel, type ControlTemplateData } from '../utils/templates.js';
import './pills.js';
import type { GuiPillEventDetail, GuiPillItem } from './pills.js';
import { GuiFormControl } from '../gui-form-control.js';
import { dispatchBlur, dispatchValue, stopPropagation, valueEvents } from '../utils/events.js';
import { booleanAttribute } from '../utils/converters.js';
import { message, requiredName } from '../utils/messages.js';

type TagsSeparator = 'Enter' | ',' | 'Tab' | 'blur' | string;

const DEFAULT_SEPARATORS: TagsSeparator[] = ['Enter', ',', 'Tab', 'blur'];

/** What <gui-tags> renders besides the control state: its presentation props. */
export type GuiTagsProps = {
  hint?: string;
  placeholder?: string;
  icon?: string;
};

/**
 * A field that turns typed text into a list of tags.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The user committed the value. `detail.value` is the committed value.
 * @fires gui-blur - Focus left the control.
 * @cssprop --gui-pill-height - Height of each pill.
 * @cssprop --gui-pill-font-size - Font size of the pill text.
 * @cssprop --gui-pill-action-size - Size of the icons inside a pill.
 * @cssprop --gui-pill-action-hit - Clickable area of the buttons inside a pill.
 */
export class GuiTags extends GuiFormControl {
  /** BCP 47 locale for formatting and parsing, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId = 'en';
  /** The tags. */
  @property({ type: Array }) value: string[] | undefined = [];

  /** Text shown while the control is empty. */
  @property({ type: String }) placeholder: string | undefined = undefined;
  /** Icon class name shown inside the control, for example from an icon font. */
  @property({ type: String }) icon: string | undefined = undefined;
  /**
   * Keys that turn the typed text into a tag: `Enter`, `Tab` or a character such as `,` or `;`,
   * which also splits pasted text. `blur` adds it when focus leaves.
   */
  @property({ type: Array }) separators: TagsSeparator[] | undefined = undefined;
  /** Allows the same tag more than once. Off by default, so a repeated tag is skipped. */
  @property({ attribute: 'allow-duplicates', converter: booleanAttribute }) allowDuplicates:
    | boolean
    | undefined = false;
  /** Removes spaces around each tag. On by default: `trim="false"` turns it off. */
  @property({ converter: booleanAttribute }) trim: boolean | undefined = true;
  /** Accessible name of the remove button of each tag. An empty value keeps the default. */
  @property({ type: String, attribute: 'remove-aria-label' }) removeAriaLabel: string | undefined =
    undefined;
  /** Icon class name of the remove button, replacing the default ×. */
  @property({ type: String, attribute: 'remove-icon' }) removeIcon: string | undefined = undefined;

  private ariaController = new GUIAriaController(this, {
    requiresLabel: true,
    getTargets: () => this.querySelectorAll(`.gui-tags-input`),
    getState: () => ({
      domId: this.domId,
      templateData: {
        hint: this.hint,
        errors: this.errors,
        readonly: this.readOnly,
        disabled: this.disabled,
        touched: this.touched,
        required: this.required,
      },
    }),
  });

  private _pillsNav = new GUIPillsNavigationController(this, {
    getPills: () => this.querySelector('gui-pills'),
    getPillCount: () => this.getValue().length,
    focusLinkedInput: () => this.focusInput(),
  });

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-field');
  }

  private getSeparators(): TagsSeparator[] {
    return this.separators && this.separators.length > 0 ? this.separators : DEFAULT_SEPARATORS;
  }

  private getValue(): string[] {
    return Array.isArray(this.value) ? this.value : [];
  }

  private getRemoveAriaLabel(): string {
    return requiredName('removeTag', this.removeAriaLabel);
  }

  private pillKey(tag: string, index: number): string {
    return `${index}-${tag}`;
  }

  override render() {
    const tags = this.getValue();
    const templateData: ControlTemplateData<string[]> & GuiTagsProps = {
      label: this.label,
      hint: this.hint,
      errors: this.errors,
      touched: this.touched,
      required: this.required,
      disabled: this.disabled,
      readonly: this.readOnly,
      value: tags,
      placeholder: this.placeholder,
      icon: this.icon,
    };

    const iconClassMap = {
      'gui-widget-icon': true,
      [this.icon as string]: !!this.icon,
    };

    const pillItems: GuiPillItem[] = tags.map((tag, index) => ({
      key: this.pillKey(tag, index),
      label: tag,
    }));

    return html`
      ${addLabel(this, templateData, false, undefined, false)}

      <div class="gui-widget">
        <div
          class=${classMap({
            'gui-widget-input': true,
            'gui-tags-input': true,
            'gui-tags-input--icon': !!this.icon,
          })}
          role="group"
          aria-labelledby=${`${this.domId}_label`}
        >
          ${this.icon
            ? html`<span
                class=${classMap(iconClassMap)}
                data-icon=${this.icon}
                aria-hidden="true"
              ></span>`
            : nothing}

          <gui-pills
            class="gui-tags__pills"
            style=${cspStyleMap(pillItems.length ? {} : { 'min-width': 0 })}
            .uid=${this.uid}
            .idPrefix=${this.idPrefix}
            .toolbarAriaLabel=${message('selectedTags')}
            .items=${pillItems}
            .errors=${this.errors}
            .touched=${this.touched}
            .removable=${true}
            .clickable=${false}
            .bubble=${true}
            .tabbable=${false}
            ?disabled=${this.disabled}
            ?readonly=${this.readOnly}
            .removeAriaLabel=${this.getRemoveAriaLabel()}
            .removeIcon=${this.removeIcon}
            .compactAriaLabel=${requiredName('tagCount', undefined, { count: tags.length })}
            @gui-pill-remove=${this.onPillRemove}
            @gui-pill-keydown=${this._pillsNav.onPillKeydown}
            @gui-pill-exit=${this._pillsNav.onPillExit}
            @gui-dropdown-toggle=${stopPropagation}
          ></gui-pills>

          <input
            type="text"
            id=${this.domId}
            data-cy=${`${this.uid}_tags-input`}
            class="gui-tags__input"
            aria-labelledby=${`${this.domId}_label`}
            ?disabled=${this.disabled}
            ?readonly=${this.readOnly}
            placeholder=${this.placeholder || nothing}
            @keydown=${this.onInputKeydown}
            @blur=${this.onInputBlur}
            @paste=${this.onPaste}
            @change=${(e: Event) => e.stopPropagation()}
          />
        </div>
      </div>

      ${addErrors(this, templateData)}
    `;
  }

  private onPillRemove = (e: CustomEvent<GuiPillEventDetail>) => {
    // The removal reaches the host as the new value: gui-input and gui-change.
    stopPropagation(e);
    if (this.disabled || this.readOnly) return;
    const tags = this.getValue();
    const idx = tags.findIndex((tag, i) => this.pillKey(tag, i) === e.detail.key);
    if (idx < 0) return;
    const next = tags.filter((_, i) => i !== idx);
    this.emitChange(next);
    if (next.length === 0) {
      // Strip is gone; return focus to the input.
      this._pillsNav.focusLinkedInputDeferred();
    }
  };

  private onInputKeydown(e: KeyboardEvent) {
    if (this.disabled || this.readOnly) return;

    const input = e.target as HTMLInputElement;
    const separators = this.getSeparators();
    const draft = input.value;
    const caretAtStart = input.selectionStart === 0 && input.selectionEnd === 0;

    // Enter and the character separators (`,` or custom ones like `;`) commit instead of typing.
    if (e.key !== 'Tab' && separators.includes(e.key)) {
      e.preventDefault();
      if (this.commitDraft(draft)) input.value = '';
      return;
    }

    if (e.key === 'Tab' && separators.includes('Tab') && draft.length > 0) {
      // Commit but allow default Tab behavior (focus moves out of widget).
      if (this.commitDraft(draft)) input.value = '';
      return;
    }

    // Escape with no draft goes on, so it can close the dialog the tags are in.
    if (e.key === 'Escape' && draft.length > 0) {
      e.preventDefault();
      input.value = '';
      return;
    }

    const tags = this.getValue();
    const isCompact = this._pillsNav.isCompactMode();

    // Compact mode: ArrowDown opens the dropdown — visually pills are now
    // "below" the input as a dropdown, not "to the left" as a strip, so
    // ArrowLeft would be confusing here. Lands on the FIRST pill (top of list).
    if (e.key === 'ArrowDown' && isCompact && tags.length > 0) {
      e.preventDefault();
      this._pillsNav.enterPillList(0);
      return;
    }

    // Strip mode: ArrowLeft enters the strip at the last pill, but only when
    // the caret is at position 0 with no selection — otherwise it's normal
    // cursor movement inside the draft.
    if (e.key === 'ArrowLeft' && !isCompact && caretAtStart && tags.length > 0) {
      e.preventDefault();
      this._pillsNav.enterPillList(tags.length - 1);
      return;
    }

    if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
      e.preventDefault();
      this._pillsNav.enterPillList(tags.length - 1);
      return;
    }
  }

  private onInputBlur(e: FocusEvent) {
    const input = e.target as HTMLInputElement;
    const separators = this.getSeparators();
    const draft = input.value;

    if (draft.length > 0 && separators.includes('blur') && !this.disabled && !this.readOnly) {
      if (this.commitDraft(draft)) input.value = '';
    }

    dispatchBlur(this);
  }

  private onPaste(e: ClipboardEvent) {
    if (this.disabled || this.readOnly) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (!text) return;

    const separators = this.getSeparators();
    const charSeparators = separators.filter((s) => s !== 'Enter' && s !== 'Tab' && s !== 'blur');
    if (charSeparators.length === 0) return;

    const splitRegex = new RegExp(
      `[${charSeparators.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')}\n]`,
    );
    if (!splitRegex.test(text)) return;

    e.preventDefault();
    const input = e.target instanceof HTMLInputElement ? e.target : null;
    const draft = input?.value ?? '';
    // Insert at the caret and replace the selection, as a native paste does.
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    const after = draft.slice(end);
    const parts = (draft.slice(0, start) + text + after).split(splitRegex);
    const drafts = parts.slice(0, -1);
    const tail = parts[parts.length - 1] ?? '';

    this.commitDraftBatch(drafts);
    if (input) {
      input.value = tail;
      // The caret goes where the pasted text ends, before the rest of the old draft.
      const caret = Math.max(0, tail.length - after.length);
      input.setSelectionRange(caret, caret);
    }
  }

  private clean(rawDraft: string): string {
    return this.trim !== false ? rawDraft.trim() : rawDraft;
  }

  private commitDraft(rawDraft: string): boolean {
    const cleaned = this.clean(rawDraft);
    if (cleaned.length === 0) return false;

    const tags = this.getValue();
    if (!this.allowDuplicates && tags.includes(cleaned)) return true;

    this.emitChange([...tags, cleaned]);
    return true;
  }

  private commitDraftBatch(rawDrafts: string[]) {
    const tags = this.getValue();
    const next = [...tags];
    for (const raw of rawDrafts) {
      const cleaned = this.clean(raw);
      if (cleaned.length === 0) continue;
      if (!this.allowDuplicates && next.includes(cleaned)) continue;
      next.push(cleaned);
    }
    if (next.length > tags.length) this.emitChange(next);
  }

  private emitChange(next: string[]) {
    this.value = next;
    dispatchValue(this, next);
  }

  private focusInput() {
    const input = this.querySelector<HTMLInputElement>(`input[id="${this.domId}"]`);
    input?.focus();
  }
}

/** The events `gui-tags` fires, with their types. */
export const GuiTagsEvents = {
  ...valueEvents<GuiTags['value']>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-tags': GuiTags;
  }
}

safeDefine('gui-tags', GuiTags);
