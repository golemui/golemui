import type { FormatRule } from './format-rule.js';

/** Sources: when they load, their args and their data. */
export const SOURCE_RULES: readonly FormatRule[] = [
  { app: 'A source has `request`, and can have `auto`, `args` and `pick`.' },
  {
    app: 'A source loads by itself only with `"auto": true`, or as the source of a `draft`. It then loads when a page or a dialog that lists it opens and it has no data. It also loads when a value of its args changes. Each other source loads only with a step `reload`. With no `auto`, no `draft` and no `reload`, a source never loads, and its page stays empty.',
    hasNoCheck: true,
  },
  {
    app: "Write an optional arg as `{{ $app.status ?? undefined }}`. `undefined` is not sent, and `null` is sent. Some requests refuse `null`, and others then look for rows with no value. When the first value in `app` is `''`, write `{{ $app.search || undefined }}`.",
    hasNoCheck: true,
  },
  {
    app: 'A source loads with no action of the user, so it uses only a request that changes no data.',
  },
  {
    app: '`$sources.<id>.status` is `idle`, `loading`, `ready` or `error`. `$sources.<id>.data` is the answer. `$sources.<id>.error.message` is the text of a failure.',
  },
  {
    app: 'The args of a source cannot read `$form`. For a filter, the input names a handler in `on.change`. Its step `set` writes `{{ $event.data.<path> }}` into `app`, and the args read `$app`.',
  },
  {
    app: '`pick` lists the keys of the answer that the app keeps, or the keys of each row when the answer is a list. Use it for an answer with many keys. No expression can read another key.',
  },
  {
    app: 'The `pick` of a source for a `draft` needs the key of each input. Without it, the input starts empty, and a save sends `null` over the stored value.',
    hasNoCheck: true,
  },
];
