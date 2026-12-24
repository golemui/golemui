import type { AppDocument } from '../../format/app-document.js';
import { button, input, text } from '../testing/widgets.js';

/**
 * An app for the specs of the dialogs. The page and the dialog `rename` both have an input `name`
 * and a text `hello` that fails for the name "fail".
 *
 * @returns New objects for each call.
 */
export function dialogsApp(): AppDocument {
  const hello = () =>
    text('hello', "{{ $form.name === 'fail' ? $form.name.length.map(part => part) : $form.name }}");
  return {
    formatVersion: 1,
    start: 'pages.customer',
    app: { answer: null },
    handlers: {
      openRename: [
        {
          effect: 'openDialog',
          id: 'renamed',
          dialog: 'dialogs.rename',
          context: { oldName: '{{ $event.data.name }}' },
          data: { name: '{{ $event.data.name }}' },
        },
        { effect: 'set', path: 'app.answer', value: '{{ $results.renamed }}' },
      ],
      openInfo: [{ effect: 'openDialog', dialog: 'dialogs.info' }],
      closeWithName: [{ effect: 'closeDialog', result: { name: '{{ $event.data.name }}' } }],
      close: [{ effect: 'closeDialog' }],
    },
    pages: {
      customer: {
        path: '/customer',
        title: 'Customer',
        body: [
          input('name'),
          hello(),
          button('rename', { on: { click: 'handlers.openRename' } }),
          button('info', { on: { click: 'handlers.openInfo' } }),
        ],
      },
    },
    dialogs: {
      rename: {
        title: 'Rename {{ $dialog.oldName }}',
        body: [
          input('name'),
          hello(),
          button('ok', { on: { click: 'handlers.closeWithName' } }),
          button('replace', { on: { click: 'handlers.openInfo' } }),
        ],
      },
      info: {
        body: [text('info', 'Version 1'), button('done', { on: { click: 'handlers.close' } })],
      },
    },
  };
}
