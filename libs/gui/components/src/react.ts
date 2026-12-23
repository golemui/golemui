/**
 * React components for every GolemUI element, with typed props and `onGui*` event props.
 *
 * ```tsx
 * import { GuiTextinput } from '@golemui/gui-components/react';
 *
 * <GuiTextinput label="Name" onGuiChange={(event) => save(event.detail.value)} />;
 * ```
 */
import {
  rendersIntoLightDom,
  serverElementRenderer,
  type ServerElementRenderer,
} from '@golemui/lit-utils';
import { createComponent, type EventName, type ReactWebComponent } from '@lit/react';
import { isServer } from 'lit';
import React from 'react';
import {
  GuiAccordion as GuiAccordionElement,
  GuiAccordionEvents,
} from './lib/components/accordion.js';
import {
  GuiAccordionItem as GuiAccordionItemElement,
  GuiAccordionItemEvents,
} from './lib/components/accordion-item.js';
import { GuiAlert as GuiAlertElement } from './lib/components/alert.js';
import { GuiBadge as GuiBadgeElement } from './lib/components/badge.js';
import {
  GuiBreadcrumb as GuiBreadcrumbElement,
  GuiBreadcrumbEvents,
} from './lib/components/breadcrumb.js';
import { GuiButton as GuiButtonElement } from './lib/components/button.js';
import { GuiCalendar as GuiCalendarElement, GuiCalendarEvents } from './lib/components/calendar.js';
import { GuiChart as GuiChartElement, GuiChartEvents } from './lib/components/chart.js';
import { GuiCheckbox as GuiCheckboxElement, GuiCheckboxEvents } from './lib/components/checkbox.js';
import {
  GuiCheckboxGroup as GuiCheckboxGroupElement,
  GuiCheckboxGroupEvents,
} from './lib/components/checkbox-group.js';
import { GuiCurrency as GuiCurrencyElement, GuiCurrencyEvents } from './lib/components/currency.js';
import { GuiDate as GuiDateElement, GuiDateEvents } from './lib/components/date-input.js';
import {
  GuiDatePicker as GuiDatePickerElement,
  GuiDatePickerEvents,
} from './lib/components/date-picker.js';
import {
  GuiDateTime as GuiDateTimeElement,
  GuiDateTimeEvents,
} from './lib/components/date-time-input.js';
import {
  GuiDateTimeCalendar as GuiDateTimeCalendarElement,
  GuiDateTimeCalendarEvents,
} from './lib/components/date-time-calendar.js';
import {
  GuiDateTimePicker as GuiDateTimePickerElement,
  GuiDateTimePickerEvents,
} from './lib/components/date-time-picker.js';
import { GuiDialog as GuiDialogElement, GuiDialogEvents } from './lib/components/dialog.js';
import { GuiDropdown as GuiDropdownElement, GuiDropdownEvents } from './lib/components/dropdown.js';
import { GuiErrors as GuiErrorsElement } from './lib/components/errors.js';
import {
  GuiFileUpload as GuiFileUploadElement,
  GuiFileUploadEvents,
} from './lib/components/file-upload.js';
import { GuiLabel as GuiLabelElement } from './lib/components/label.js';
import { GuiLink as GuiLinkElement } from './lib/components/link.js';
import { GuiList as GuiListElement, GuiListEvents } from './lib/components/list.js';
import { GuiMarkdown as GuiMarkdownElement, GuiMarkdownEvents } from './lib/components/markdown.js';
import { GuiMarkdownText as GuiMarkdownTextElement } from './lib/components/markdown-text.js';
import { GuiMenu as GuiMenuElement, GuiMenuEvents } from './lib/components/menu.js';
import { GuiSidebar as GuiSidebarElement, GuiSidebarEvents } from './lib/components/sidebar.js';
import {
  GuiMenuButton as GuiMenuButtonElement,
  GuiMenuButtonEvents,
} from './lib/components/menu-button.js';
import {
  GuiMultiDropdown as GuiMultiDropdownElement,
  GuiMultiDropdownEvents,
} from './lib/components/multi-dropdown.js';
import {
  GuiMultiFileUpload as GuiMultiFileUploadElement,
  GuiMultiFileUploadEvents,
} from './lib/components/multi-file-upload.js';
import {
  GuiMultiList as GuiMultiListElement,
  GuiMultiListEvents,
} from './lib/components/multi-list.js';
import {
  GuiMultiSelectTrigger as GuiMultiSelectTriggerElement,
  GuiMultiSelectTriggerEvents,
} from './lib/components/multi-select-trigger.js';
import { GuiNumber as GuiNumberElement, GuiNumberEvents } from './lib/components/number.js';
import { GuiOtp as GuiOtpElement, GuiOtpEvents } from './lib/components/otp.js';
import { GuiPassword as GuiPasswordElement, GuiPasswordEvents } from './lib/components/password.js';
import { GuiPills as GuiPillsElement, GuiPillsEvents } from './lib/components/pills.js';
import { GuiPopover as GuiPopoverElement, GuiPopoverEvents } from './lib/components/popover.js';
import { GuiProgress as GuiProgressElement } from './lib/components/progress.js';
import {
  GuiRadiogroup as GuiRadiogroupElement,
  GuiRadiogroupEvents,
} from './lib/components/radiogroup.js';
import {
  GuiRangeSlider as GuiRangeSliderElement,
  GuiRangeSliderEvents,
} from './lib/components/range-slider.js';
import { GuiSlider as GuiSliderElement, GuiSliderEvents } from './lib/components/slider.js';
import { GuiSpinner as GuiSpinnerElement } from './lib/components/spinner.js';
import { GuiTable as GuiTableElement, GuiTableEvents } from './lib/components/table.js';
import { GuiRating as GuiRatingElement, GuiRatingEvents } from './lib/components/rating.js';
import {
  GuiRangeCalendar as GuiRangeCalendarElement,
  GuiRangeCalendarEvents,
} from './lib/components/range-calendar.js';
import {
  GuiRangeDateInput as GuiRangeDateInputElement,
  GuiRangeDateInputEvents,
} from './lib/components/range-date-input.js';
import {
  GuiRangeDatePicker as GuiRangeDatePickerElement,
  GuiRangeDatePickerEvents,
} from './lib/components/range-date-picker.js';
import {
  GuiRangeTimeInput as GuiRangeTimeInputElement,
  GuiRangeTimeInputEvents,
} from './lib/components/range-time-input.js';
import {
  GuiRangeTimePicker as GuiRangeTimePickerElement,
  GuiRangeTimePickerEvents,
} from './lib/components/range-time-picker.js';
import {
  GuiRangeDateTimeCalendar as GuiRangeDateTimeCalendarElement,
  GuiRangeDateTimeCalendarEvents,
} from './lib/components/range-date-time-calendar.js';
import {
  GuiRangeDateTimeInput as GuiRangeDateTimeInputElement,
  GuiRangeDateTimeInputEvents,
} from './lib/components/range-date-time-input.js';
import {
  GuiRangeDateTimePicker as GuiRangeDateTimePickerElement,
  GuiRangeDateTimePickerEvents,
} from './lib/components/range-date-time-picker.js';
import {
  GuiMultiRangeCalendar as GuiMultiRangeCalendarElement,
  GuiMultiRangeCalendarEvents,
} from './lib/components/multi-range-calendar.js';
import {
  GuiMultiRangeDateInput as GuiMultiRangeDateInputElement,
  GuiMultiRangeDateInputEvents,
} from './lib/components/multi-range-date-input.js';
import {
  GuiMultiRangeDatePicker as GuiMultiRangeDatePickerElement,
  GuiMultiRangeDatePickerEvents,
} from './lib/components/multi-range-date-picker.js';
import {
  GuiMultiRangeDateTimeCalendar as GuiMultiRangeDateTimeCalendarElement,
  GuiMultiRangeDateTimeCalendarEvents,
} from './lib/components/multi-range-date-time-calendar.js';
import {
  GuiMultiRangeDateTimeInput as GuiMultiRangeDateTimeInputElement,
  GuiMultiRangeDateTimeInputEvents,
} from './lib/components/multi-range-date-time-input.js';
import {
  GuiMultiRangeDateTimePicker as GuiMultiRangeDateTimePickerElement,
  GuiMultiRangeDateTimePickerEvents,
} from './lib/components/multi-range-date-time-picker.js';
import {
  GuiMultiRangeTimeInput as GuiMultiRangeTimeInputElement,
  GuiMultiRangeTimeInputEvents,
} from './lib/components/multi-range-time-input.js';
import {
  GuiMultiRangeTimePicker as GuiMultiRangeTimePickerElement,
  GuiMultiRangeTimePickerEvents,
} from './lib/components/multi-range-time-picker.js';
import { GuiSelect as GuiSelectElement, GuiSelectEvents } from './lib/components/select.js';
import { GuiTab as GuiTabElement } from './lib/components/tab.js';
import { GuiTabList as GuiTabListElement } from './lib/components/tab-list.js';
import { GuiTabPanel as GuiTabPanelElement } from './lib/components/tab-panel.js';
import { GuiTabs as GuiTabsElement, GuiTabsEvents } from './lib/components/tabs.js';
import { GuiTags as GuiTagsElement, GuiTagsEvents } from './lib/components/tags.js';
import { GuiTextarea as GuiTextareaElement, GuiTextareaEvents } from './lib/components/textarea.js';
import {
  GuiTextinput as GuiTextinputElement,
  GuiTextinputEvents,
} from './lib/components/textinput.js';
import { GuiTime as GuiTimeElement, GuiTimeEvents } from './lib/components/time-input.js';
import {
  GuiTimeList as GuiTimeListElement,
  GuiTimeListEvents,
} from './lib/components/time-list.js';
import {
  GuiTimePicker as GuiTimePickerElement,
  GuiTimePickerEvents,
} from './lib/components/time-picker.js';
import { GuiToggle as GuiToggleElement, GuiToggleEvents } from './lib/components/toggle.js';
import { GuiToaster as GuiToasterElement, GuiToasterEvents } from './lib/components/toast.js';
import { GuiTooltip as GuiTooltipElement, GuiTooltipEvents } from './lib/components/tooltip.js';
import { fires, type GuiEventMap } from './lib/utils/events.js';

/** `gui-pill-remove` → `GuiPillRemove`. */
type PascalCase<Name extends string> = Name extends `${infer Head}-${infer Tail}`
  ? `${Capitalize<Head>}${PascalCase<Tail>}`
  : Capitalize<Name>;

/** The `on*` prop of each event in an events map: `gui-change` → `onGuiChange`. */
type ReactEvents<Events> = {
  [Name in keyof GuiEventMap<Events> & string as `on${PascalCase<Name>}`]: EventName<
    GuiEventMap<Events>[Name]
  >;
};

const eventProp = (name: string) =>
  `on${name.replace(/(?:^|-)(\w)/g, (_match, letter: string) => letter.toUpperCase())}`;

// One object, so React never sees a changed `innerHTML` and never resets the element's content.
const EMPTY_HTML = { __html: '' };

/**
 * Renders an element and its content on the server, or returns undefined when the app has not
 * imported `@golemui/gui-components/ssr` (the element is then rendered empty, as before).
 *
 * The props split as @lit/react splits them: the element's own properties are set on it, the
 * other primitive props are attributes, and the event props have no use on the server.
 */
function renderOnServer(
  tagName: string,
  elementClass: { prototype: object },
  props: Record<string, unknown>,
): React.ReactElement | undefined {
  const render = serverElementRenderer();
  if (!render) {
    return undefined;
  }
  const attributes: Record<string, string> = {};
  const properties: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || name === 'children' || name === 'className' || name === 'style') {
      continue;
    }
    if (name in elementClass.prototype) {
      properties[name] = value;
    } else if (!/^on[A-Z]/.test(name) && (typeof value === 'string' || typeof value === 'number')) {
      attributes[name] = String(value);
    } else if (value === true) {
      attributes[name] = '';
    }
  }
  let rendered: ReturnType<ServerElementRenderer>;
  try {
    rendered = render(tagName, { attributes, properties });
  } catch (error) {
    // One element must not fail the page: it is rendered empty instead, as without the hook.
    console.warn(`[GolemUI] <${tagName}> could not be rendered on the server`, error);
    return undefined;
  }
  if (!rendered) {
    return undefined;
  }
  const { class: elementClasses, ...hostAttributes } = rendered.attributes;
  return React.createElement(tagName, {
    ...hostAttributes,
    className: [props['className'], elementClasses].filter(Boolean).join(' ') || undefined,
    style: props['style'],
    'defer-hydration': '',
    suppressHydrationWarning: true,
    dangerouslySetInnerHTML: { __html: rendered.innerHTML },
  });
}

function wrap<I extends HTMLElement, Events extends object = Record<never, never>>(
  tagName: string,
  elementClass: { new (): I },
  eventMap?: Events,
): ReactWebComponent<I, ReactEvents<Events>> {
  const events = Object.fromEntries(
    Object.keys(eventMap ?? {}).map((name) => [eventProp(name), name]),
  ) as ReactEvents<Events>;
  const Component: React.ElementType = createComponent({
    react: React,
    tagName,
    elementClass,
    events,
  });

  // The `defer-hydration` attribute keeps a server-rendered element inert until React has
  // hydrated it and set its properties. It is an unknown non-event prop, so it reaches the
  // markup as an attribute on the server and the client alike, and the @lit/react wrapper
  // removes it right after mount. In a client-only app the removal happens in the same
  // commit the element connects in, so the first Lit render stays on its usual schedule.
  //
  // An element that renders its own content into its light DOM (a field, a button) owns its
  // children, so React must not hydrate or render them: the element is an `innerHTML` leaf for
  // React, empty on the client. On the server, once the app imported
  // `@golemui/gui-components/ssr`, its content is rendered into that `innerHTML`. Lit replaces it
  // on the first client render (see SERVER_RENDERED_ATTRIBUTE).
  const ownsChildren = rendersIntoLightDom(elementClass as unknown as CustomElementConstructor);
  const WithDeferredHydration = React.forwardRef<I, object>(
    function WithDeferredHydration(props, ref) {
      if (ownsChildren && isServer) {
        const rendered = renderOnServer(tagName, elementClass, props as Record<string, unknown>);
        if (rendered) {
          return rendered;
        }
      }
      return React.createElement(Component, {
        ...props,
        ref,
        'defer-hydration': '',
        // The server's content and attributes differ from these on purpose. @lit/react suppresses
        // the warning too, but only in its browser build.
        ...(ownsChildren
          ? { dangerouslySetInnerHTML: EMPTY_HTML, suppressHydrationWarning: true }
          : {}),
      });
    },
  );
  WithDeferredHydration.displayName = `WithDeferredHydration(${tagName})`;
  // It forwards every prop to the @lit/react component, so it takes the same props.
  return WithDeferredHydration as ReactWebComponent<I, ReactEvents<Events>>;
}

// The native click, so `onClick` receives the DOM event rather than React's synthetic one.
export const GuiAccordion = wrap('gui-accordion', GuiAccordionElement, GuiAccordionEvents);
export const GuiAccordionItem = wrap(
  'gui-accordion-item',
  GuiAccordionItemElement,
  GuiAccordionItemEvents,
);
export const GuiAlert = wrap('gui-alert', GuiAlertElement);
export const GuiBadge = wrap('gui-badge', GuiBadgeElement);
export const GuiBreadcrumb = wrap('gui-breadcrumb', GuiBreadcrumbElement, GuiBreadcrumbEvents);
export const GuiButton = wrap('gui-button', GuiButtonElement, { click: fires<MouseEvent>() });
export const GuiCalendar = wrap('gui-calendar', GuiCalendarElement, GuiCalendarEvents);
export const GuiChart = wrap('gui-chart', GuiChartElement, GuiChartEvents);
export const GuiCheckbox = wrap('gui-checkbox', GuiCheckboxElement, GuiCheckboxEvents);
export const GuiCheckboxGroup = wrap(
  'gui-checkbox-group',
  GuiCheckboxGroupElement,
  GuiCheckboxGroupEvents,
);
export const GuiCurrency = wrap('gui-currency', GuiCurrencyElement, GuiCurrencyEvents);
export const GuiDate = wrap('gui-date', GuiDateElement, GuiDateEvents);
export const GuiDatePicker = wrap('gui-date-picker', GuiDatePickerElement, GuiDatePickerEvents);
export const GuiDateTime = wrap('gui-date-time', GuiDateTimeElement, GuiDateTimeEvents);
export const GuiDateTimeCalendar = wrap(
  'gui-date-time-calendar',
  GuiDateTimeCalendarElement,
  GuiDateTimeCalendarEvents,
);
export const GuiDateTimePicker = wrap(
  'gui-date-time-picker',
  GuiDateTimePickerElement,
  GuiDateTimePickerEvents,
);
export const GuiDialog = wrap('gui-dialog', GuiDialogElement, GuiDialogEvents);
export const GuiDropdown = wrap('gui-dropdown', GuiDropdownElement, GuiDropdownEvents);
export const GuiErrors = wrap('gui-errors', GuiErrorsElement);
export const GuiFileUpload = wrap('gui-file-upload', GuiFileUploadElement, GuiFileUploadEvents);
export const GuiLabel = wrap('gui-label', GuiLabelElement);
export const GuiLink = wrap('gui-link', GuiLinkElement, { click: fires<MouseEvent>() });
export const GuiList = wrap('gui-list', GuiListElement, GuiListEvents);
export const GuiMarkdown = wrap('gui-markdown', GuiMarkdownElement, GuiMarkdownEvents);
export const GuiMarkdownText = wrap('gui-markdown-text', GuiMarkdownTextElement);
export const GuiMenu = wrap('gui-menu', GuiMenuElement, GuiMenuEvents);
export const GuiSidebar = wrap('gui-sidebar', GuiSidebarElement, GuiSidebarEvents);
export const GuiMenuButton = wrap('gui-menu-button', GuiMenuButtonElement, GuiMenuButtonEvents);
export const GuiMultiDropdown = wrap(
  'gui-multi-dropdown',
  GuiMultiDropdownElement,
  GuiMultiDropdownEvents,
);
export const GuiMultiFileUpload = wrap(
  'gui-multi-file-upload',
  GuiMultiFileUploadElement,
  GuiMultiFileUploadEvents,
);
export const GuiMultiList = wrap('gui-multi-list', GuiMultiListElement, GuiMultiListEvents);
export const GuiMultiSelectTrigger = wrap(
  'gui-multi-select-trigger',
  GuiMultiSelectTriggerElement,
  GuiMultiSelectTriggerEvents,
);
export const GuiNumber = wrap('gui-number', GuiNumberElement, GuiNumberEvents);
export const GuiOtp = wrap('gui-otp', GuiOtpElement, GuiOtpEvents);
export const GuiPassword = wrap('gui-password', GuiPasswordElement, GuiPasswordEvents);
export const GuiPills = wrap('gui-pills', GuiPillsElement, GuiPillsEvents);
export const GuiPopover = wrap('gui-popover', GuiPopoverElement, GuiPopoverEvents);
export const GuiProgress = wrap('gui-progress', GuiProgressElement);
export const GuiRadiogroup = wrap('gui-radiogroup', GuiRadiogroupElement, GuiRadiogroupEvents);
export const GuiRangeSlider = wrap('gui-range-slider', GuiRangeSliderElement, GuiRangeSliderEvents);
export const GuiRating = wrap('gui-rating', GuiRatingElement, GuiRatingEvents);
export const GuiSlider = wrap('gui-slider', GuiSliderElement, GuiSliderEvents);
export const GuiSpinner = wrap('gui-spinner', GuiSpinnerElement);
export const GuiTable = wrap('gui-table', GuiTableElement, GuiTableEvents);
export const GuiRangeCalendar = wrap(
  'gui-range-calendar',
  GuiRangeCalendarElement,
  GuiRangeCalendarEvents,
);
export const GuiRangeDateInput = wrap(
  'gui-range-date',
  GuiRangeDateInputElement,
  GuiRangeDateInputEvents,
);
export const GuiRangeDatePicker = wrap(
  'gui-range-date-picker',
  GuiRangeDatePickerElement,
  GuiRangeDatePickerEvents,
);
export const GuiRangeTimeInput = wrap(
  'gui-range-time',
  GuiRangeTimeInputElement,
  GuiRangeTimeInputEvents,
);
export const GuiRangeTimePicker = wrap(
  'gui-range-time-picker',
  GuiRangeTimePickerElement,
  GuiRangeTimePickerEvents,
);
export const GuiRangeDateTimeCalendar = wrap(
  'gui-range-date-time-calendar',
  GuiRangeDateTimeCalendarElement,
  GuiRangeDateTimeCalendarEvents,
);
export const GuiRangeDateTimeInput = wrap(
  'gui-range-date-time',
  GuiRangeDateTimeInputElement,
  GuiRangeDateTimeInputEvents,
);
export const GuiRangeDateTimePicker = wrap(
  'gui-range-date-time-picker',
  GuiRangeDateTimePickerElement,
  GuiRangeDateTimePickerEvents,
);
export const GuiMultiRangeCalendar = wrap(
  'gui-multi-range-calendar',
  GuiMultiRangeCalendarElement,
  GuiMultiRangeCalendarEvents,
);
export const GuiMultiRangeDateInput = wrap(
  'gui-multi-range-date',
  GuiMultiRangeDateInputElement,
  GuiMultiRangeDateInputEvents,
);
export const GuiMultiRangeDatePicker = wrap(
  'gui-multi-range-date-picker',
  GuiMultiRangeDatePickerElement,
  GuiMultiRangeDatePickerEvents,
);
export const GuiMultiRangeDateTimeCalendar = wrap(
  'gui-multi-range-date-time-calendar',
  GuiMultiRangeDateTimeCalendarElement,
  GuiMultiRangeDateTimeCalendarEvents,
);
export const GuiMultiRangeDateTimeInput = wrap(
  'gui-multi-range-date-time',
  GuiMultiRangeDateTimeInputElement,
  GuiMultiRangeDateTimeInputEvents,
);
export const GuiMultiRangeDateTimePicker = wrap(
  'gui-multi-range-date-time-picker',
  GuiMultiRangeDateTimePickerElement,
  GuiMultiRangeDateTimePickerEvents,
);
export const GuiMultiRangeTimeInput = wrap(
  'gui-multi-range-time',
  GuiMultiRangeTimeInputElement,
  GuiMultiRangeTimeInputEvents,
);
export const GuiMultiRangeTimePicker = wrap(
  'gui-multi-range-time-picker',
  GuiMultiRangeTimePickerElement,
  GuiMultiRangeTimePickerEvents,
);
export const GuiSelect = wrap('gui-select', GuiSelectElement, GuiSelectEvents);
export const GuiTab = wrap('gui-tab', GuiTabElement);
export const GuiTabList = wrap('gui-tab-list', GuiTabListElement);
export const GuiTabPanel = wrap('gui-tab-panel', GuiTabPanelElement);
export const GuiTabs = wrap('gui-tabs', GuiTabsElement, GuiTabsEvents);
export const GuiTags = wrap('gui-tags', GuiTagsElement, GuiTagsEvents);
export const GuiTextarea = wrap('gui-textarea', GuiTextareaElement, GuiTextareaEvents);
export const GuiTextinput = wrap('gui-textinput', GuiTextinputElement, GuiTextinputEvents);
export const GuiTime = wrap('gui-time', GuiTimeElement, GuiTimeEvents);
export const GuiTimeList = wrap('gui-time-list', GuiTimeListElement, GuiTimeListEvents);
export const GuiTimePicker = wrap('gui-time-picker', GuiTimePickerElement, GuiTimePickerEvents);
export const GuiToggle = wrap('gui-toggle', GuiToggleElement, GuiToggleEvents);
export const GuiToaster = wrap('gui-toaster', GuiToasterElement, GuiToasterEvents);
export const GuiTooltip = wrap('gui-tooltip', GuiTooltipElement, GuiTooltipEvents);
