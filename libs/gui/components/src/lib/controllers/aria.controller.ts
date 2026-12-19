import { type ReactiveController, type ReactiveControllerHost } from 'lit';
import { showsErrors, type ControlTemplateData } from '../utils/templates.js';
import { warnIfUnlabelled } from '../utils/dev.js';

export class GUIAriaController<T, ExtraProps extends { hint?: string; required?: boolean }>
  implements ReactiveController
{
  private getTargets: () => NodeListOf<Element> | HTMLElement[] | HTMLElement | null;
  private getState: () => {
    /** The id of the element's control, `idPrefix` included: the ids of its parts derive from it. */
    domId: string;
    templateData: ControlTemplateData<T> & ExtraProps;
  };
  private host: ReactiveControllerHost;
  private requiresLabel: boolean;
  /**
   * What this controller wrote on each target, with the value it replaced. A target can be a
   * control the app built, whose own ARIA attributes stay: the controller takes back only what it
   * wrote, and gives back the value it replaced.
   */
  private written = new WeakMap<Element, Map<string, { value: string; previous: string | null }>>();

  constructor(
    host: ReactiveControllerHost,
    options: {
      /**
       * The field takes its accessible name from the `${domId}_label` element, its own label or its
       * host picker's, and warns in development when there is none.
       */
      requiresLabel?: boolean;
      getTargets: () => NodeListOf<Element> | HTMLElement[] | HTMLElement | null;
      getState: () => {
        domId: string;
        templateData: ControlTemplateData<T> & ExtraProps;
      };
    },
  ) {
    host.addController(this);
    this.host = host;
    this.getTargets = options.getTargets;
    this.getState = options.getState;
    this.requiresLabel = options.requiresLabel ?? false;
  }

  hostConnected() {
    // Do nothing
  }

  hostUpdated() {
    const rawTargets = this.getTargets();
    if (!rawTargets) return;

    let elements: Element[] = [];

    if (rawTargets instanceof NodeList) {
      elements = Array.from(rawTargets);
    } else if (Array.isArray(rawTargets)) {
      elements = rawTargets as Element[];
    } else {
      elements = [rawTargets as Element];
    }

    const { domId, templateData } = this.getState();
    if (this.requiresLabel && this.host instanceof HTMLElement) {
      warnIfUnlabelled(this.host, `${domId}_label`);
    }
    const { touched, errors, readonly, disabled, hint, required } = templateData;
    const showErrors = showsErrors(touched, errors);

    for (const element of elements) {
      if (!element) continue;

      this.writeDescribedBy(element, hint ? `${domId}_hint` : null);
      this.writeAttr(element, 'aria-invalid', showErrors ? 'true' : null);
      this.writeAttr(element, 'aria-errormessage', showErrors ? `${domId}_errors` : null);
      this.writeAttr(element, 'aria-disabled', disabled ? 'true' : null);

      // A group (the parts of a date or time field, the input of a tags field) supports neither
      // aria-readonly nor aria-required: the controls inside it carry them.
      const isGroup = element.getAttribute('role') === 'group';
      const stateTargets = isGroup
        ? Array.from(element.querySelectorAll('[role="spinbutton"], input[type="text"]'))
        : [element];
      if (isGroup) {
        this.writeAttr(element, 'aria-readonly', null);
        this.writeAttr(element, 'aria-required', null);
      }
      for (const target of stateTargets) {
        this.writeAttr(target, 'aria-readonly', readonly ? 'true' : null);
        this.writeAttr(target, 'aria-required', required ? 'true' : null);
      }
    }
  }

  private records(element: Element) {
    let records = this.written.get(element);
    if (!records) {
      records = new Map();
      this.written.set(element, records);
    }
    return records;
  }

  /** Sets `attr` to `value`, or, for `null`, takes back the value this controller wrote. */
  private writeAttr(element: Element, attr: string, value: string | null) {
    const records = this.records(element);
    const record = records.get(attr);
    const current = element.getAttribute(attr);

    if (value) {
      // The value the app had before the first write, unless the app changed it since.
      const previous = record && current === record.value ? record.previous : current;
      if (current !== value) element.setAttribute(attr, value);
      records.set(attr, { value, previous });
      return;
    }

    if (!record) return;
    records.delete(attr);
    if (current !== record.value) return;
    if (record.previous === null) element.removeAttribute(attr);
    else element.setAttribute(attr, record.previous);
  }

  /** Adds the hint's id to the ids of `aria-describedby`, or takes away the one it added. */
  private writeDescribedBy(element: Element, id: string | null) {
    const attr = 'aria-describedby';
    const records = this.records(element);
    const added = records.get(attr)?.value;
    const ids = (element.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean);
    if (id && id === added && ids.includes(id)) return;

    const next = ids.filter((other) => other !== added);
    // An id the app listed itself stays the app's.
    const adds = id && !next.includes(id) ? id : null;
    if (adds) next.push(adds);

    if (adds) records.set(attr, { value: adds, previous: null });
    else records.delete(attr);
    if (next.join(' ') === ids.join(' ')) return;
    if (next.length) element.setAttribute(attr, next.join(' '));
    else element.removeAttribute(attr);
  }
}
