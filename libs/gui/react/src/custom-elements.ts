// eslint-disable-next-line import/no-namespace
import type * as React from 'react';
import type { GuiAlert } from '@golemui/gui-components/alert';
import type { GuiBadge } from '@golemui/gui-components/badge';
import type { GuiBreadcrumb } from '@golemui/gui-components/breadcrumb';
import type { GuiMenu } from '@golemui/gui-components/menu';
import type { GuiPopover } from '@golemui/gui-components/popover';
import type { GuiSidebar } from '@golemui/gui-components/sidebar';
import type { GuiButton } from '@golemui/gui-components/button';
import type { GuiCalendar } from '@golemui/gui-components/calendar';
import type { GuiDateTimeCalendar } from '@golemui/gui-components/date-time-calendar';
import type { GuiCheckbox } from '@golemui/gui-components/checkbox';
import type { GuiCurrency } from '@golemui/gui-components/currency';
import type { GuiDate } from '@golemui/gui-components/date-input';
import type { GuiDatePicker } from '@golemui/gui-components/date-picker';
import type { GuiDateTimePicker } from '@golemui/gui-components/date-time-picker';
import type { GuiErrors } from '@golemui/gui-components/errors';
import type { GuiDialog } from '@golemui/gui-components/dialog';
import type { GuiFileUpload } from '@golemui/gui-components/file-upload';
import type { GuiLabel } from '@golemui/gui-components/label';
import type { GuiLink } from '@golemui/gui-components/link';
import type { GuiList } from '@golemui/gui-components/list';
import type { GuiMarkdown } from '@golemui/gui-components/markdown';
import type { GuiMarkdownText } from '@golemui/gui-components/markdown-text';
import type { GuiMultiFileUpload } from '@golemui/gui-components/multi-file-upload';
import type { GuiNumber } from '@golemui/gui-components/number';
import type { GuiPassword } from '@golemui/gui-components/password';
import type { GuiPills } from '@golemui/gui-components/pills';
import type { GuiRadiogroup } from '@golemui/gui-components/radiogroup';
import type { GuiCheckboxGroup } from '@golemui/gui-components/checkbox-group';
import type { GuiRating } from '@golemui/gui-components/rating';
import type { GuiRangeSlider } from '@golemui/gui-components/range-slider';
import type { GuiSlider } from '@golemui/gui-components/slider';
import type { GuiOtp } from '@golemui/gui-components/otp';
import type { GuiRangeCalendar } from '@golemui/gui-components/range-calendar';
import type { GuiRangeDateInput } from '@golemui/gui-components/range-date-input';
import type { GuiRangeDatePicker } from '@golemui/gui-components/range-date-picker';
import type { GuiRangeTimeInput } from '@golemui/gui-components/range-time-input';
import type { GuiRangeTimePicker } from '@golemui/gui-components/range-time-picker';
import type { GuiRangeDateTimeCalendar } from '@golemui/gui-components/range-date-time-calendar';
import type { GuiRangeDateTimeInput } from '@golemui/gui-components/range-date-time-input';
import type { GuiRangeDateTimePicker } from '@golemui/gui-components/range-date-time-picker';
import type { GuiMultiRangeCalendar } from '@golemui/gui-components/multi-range-calendar';
import type { GuiMultiRangeDateInput } from '@golemui/gui-components/multi-range-date-input';
import type { GuiMultiRangeDateTimeInput } from '@golemui/gui-components/multi-range-date-time-input';
import type { GuiMultiRangeDateTimeCalendar } from '@golemui/gui-components/multi-range-date-time-calendar';
import type { GuiMultiRangeDateTimePicker } from '@golemui/gui-components/multi-range-date-time-picker';
import type { GuiMultiRangeTimeInput } from '@golemui/gui-components/multi-range-time-input';
import type { GuiMultiRangeDatePicker } from '@golemui/gui-components/multi-range-date-picker';
import type { GuiMultiRangeTimePicker } from '@golemui/gui-components/multi-range-time-picker';
import type { GuiSelect } from '@golemui/gui-components/select';
import type { GuiTab } from '@golemui/gui-components/tab';
import type { GuiTable } from '@golemui/gui-components/table';
import type { GuiTabList } from '@golemui/gui-components/tab-list';
import type { GuiTabPanel } from '@golemui/gui-components/tab-panel';
import type { GuiTags } from '@golemui/gui-components/tags';
import type { GuiTextarea } from '@golemui/gui-components/textarea';
import type { GuiTextinput } from '@golemui/gui-components/textinput';
import type { GuiTimeList } from '@golemui/gui-components/time-list';
import type { GuiTimePicker } from '@golemui/gui-components/time-picker';
import type { GuiToaster } from '@golemui/gui-components/toast';
import type { GuiToggle } from '@golemui/gui-components/toggle';

/**
 * The properties an element adds to HTMLElement. For the tags rendered with children: the DOM's
 * `children` would clash with React's.
 */
type OwnProps<T extends HTMLElement> = Partial<Omit<T, keyof HTMLElement>>;

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'gui-alert': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiAlert>;
      'gui-badge': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiBadge>;
      'gui-breadcrumb': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiBreadcrumb>;
      'gui-menu': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiMenu>;
      'gui-sidebar': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiSidebar> & { 'side-size'?: string };
      'gui-popover': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiPopover>;
      'gui-button': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiButton>;
      'gui-link': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiLink>;
      'gui-calendar': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiCalendar>;
      'gui-date-time-calendar': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiDateTimeCalendar>;
      'gui-checkbox': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiCheckbox>;
      'gui-currency': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiCurrency>;

      'gui-date': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiDate>;
      'gui-date-picker': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiDatePicker>;
      'gui-date-time-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiDateTimePicker>;

      'gui-dialog': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiDialog>;

      'gui-errors': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiErrors>;

      'gui-label': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiLabel>;
      'gui-list': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<Omit<GuiList, 'children'>>;

      'gui-file-upload': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiFileUpload>;

      'gui-multi-file-upload': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiFileUpload>;

      'gui-markdown': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiMarkdown>;

      'gui-markdown-text': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiMarkdownText>;

      'gui-number': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiNumber>;

      'gui-password': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiPassword>;

      'gui-pills': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiPills>;

      'gui-radiogroup': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiRadiogroup>;
      'gui-checkbox-group': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiCheckboxGroup>;
      'gui-rating': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiRating>;
      'gui-range-slider': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiRangeSlider>;
      'gui-slider': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiSlider>;
      'gui-otp': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiOtp>;
      'gui-range-calendar': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeCalendar>;
      'gui-range-date': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiRangeDateInput>;
      'gui-range-date-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeDatePicker>;
      'gui-range-time': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiRangeTimeInput>;
      'gui-range-time-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeTimePicker>;
      'gui-range-date-time-calendar': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeDateTimeCalendar>;
      'gui-range-date-time': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeDateTimeInput>;
      'gui-range-date-time-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiRangeDateTimePicker>;
      'gui-multi-range-calendar': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeCalendar>;
      'gui-multi-range-date': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeDateInput>;
      'gui-multi-range-date-time': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeDateTimeInput>;
      'gui-multi-range-date-time-calendar': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeDateTimeCalendar>;
      'gui-multi-range-date-time-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeDateTimePicker>;
      'gui-multi-range-time': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeTimeInput>;
      'gui-multi-range-date-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeDatePicker>;
      'gui-multi-range-time-picker': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > &
        Partial<GuiMultiRangeTimePicker>;

      'gui-select': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiSelect>;

      'gui-tags': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiTags>;

      'gui-textarea': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiTextarea>;
      'gui-textinput': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiTextinput>;
      'gui-time-list': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiTimeList>;
      'gui-tab': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiTab>;
      'gui-table': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiTable>;
      'gui-tab-list': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiTabList>;
      'gui-tab-panel': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiTabPanel>;
      'gui-time-picker': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiTimePicker>;
      'gui-toaster': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        OwnProps<GuiToaster>;
      'gui-toggle': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> &
        Partial<GuiToggle>;
    }
  }
}
