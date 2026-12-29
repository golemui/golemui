import type { AppWidget } from '../../format/app-widget.js';
import type { JsonValue } from '../../format/json-value.js';
import type { AppRuntimeOperation } from '../app-runtime-operation.js';
import { agentDocument } from '../fixtures/agent-app.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';

/** One change of the example app, with the answer that is right for it. */
export type AskedPlace = {
  /**
   * The JSON Pointer of the changed place in `agentDocument`. For a new key it is the pointer of
   * the new key.
   */
  readonly place: string;
  /** The batch. It always gives a valid document. */
  readonly operations: readonly AppRuntimeOperation[];
  /** `yes`: the host is asked. `no`: it is not. `refused`: the batch is wrong, with no question. */
  readonly asked: 'yes' | 'no' | 'refused';
  /**
   * For `yes`: every page or dialog that the question must name, as `pages.order`. Empty when the
   * reason is only a value of `app`.
   */
  readonly surfaces: readonly string[];
  /** One short sentence that says why, for a person. */
  readonly why: string;
};

/** The operations of a change. A function gets the place of the row. */
type Change = readonly AppRuntimeOperation[] | ((place: string) => readonly AppRuntimeOperation[]);

/** A changed place, and what the batch does there. */
type Row = readonly [place: string, change: Change];

/** The position of a moved or new widget, as `upsertWidget` has it. */
type Position = { parent?: string; after?: string } | { parent?: string; before?: string };

// The pages and the dialogs that a question names.
const LIST = ['pages.orders'];
const ORDER = ['pages.order'];
const SIGN_IN = ['pages.signIn'];
const HELP = ['pages.help'];
const CONFIRM = ['dialogs.confirmDelete'];
const ABOUT = ['dialogs.about'];
/** The reason is a live value of `app`, so the question names no page. */
const ONLY_A_VALUE: string[] = [];

/** Gives the value at a place of the example document. */
function valueAt(document: Json, place: string): Json {
  return place
    .slice(1)
    .split('/')
    .reduce((value, key) => value[key], document);
}

/** Finds a widget by its name, also in a layout and in the row of a repeater. */
function findWidget(widgets: readonly Json[], name: string): Json {
  for (const widget of widgets) {
    if ((widget.uid ?? widget.path) === name) {
      return widget;
    }
    const template = widget.props?.template;
    const found = findWidget(template === undefined ? (widget.children ?? []) : [template], name);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * Makes the operation for one place. No operation with a path writes below a `body`, so for such a
 * place the operation has the complete new `body`.
 */
function writeAt(
  op: 'add' | 'replace' | 'remove',
  place: string,
  value?: Json,
): AppRuntimeOperation {
  const [body] = /^\/(pages|dialogs)\/[^/]+\/body(?=\/)/.exec(place) ?? [];
  if (body === undefined) {
    return op === 'remove' ? { op, path: place } : { op, path: place, value };
  }
  const document = structuredClone(agentDocument);
  const keyStart = place.lastIndexOf('/');
  const parent = valueAt(document, place.slice(0, keyStart));
  const key = place.slice(keyStart + 1);
  if (Array.isArray(parent)) {
    parent.splice(Number(key), op === 'add' ? 0 : 1, ...(op === 'remove' ? [] : [value]));
  } else if (op === 'remove') {
    delete parent[key];
  } else {
    parent[key] = value;
  }
  return { op: 'replace', path: body, value: valueAt(document, body) };
}

/** Writes another value at the place. */
const to =
  (value: JsonValue): Change =>
  (place) => [writeAt('replace', place, value)];

/** Writes the object at the place again, with other values for some of its keys. */
const withKeys =
  (keys: { [key: string]: Json }): Change =>
  (place) => [writeAt('replace', place, { ...valueAt(agentDocument, place), ...keys })];

/** Adds a key to an object, or puts an item into a list. */
const added =
  (value: JsonValue): Change =>
  (place) => [writeAt('add', place, value)];

/** Removes the place. */
const gone: Change = (place) => [writeAt('remove', place)];

/** Writes the value that is there already. */
const unchanged: Change = (place) => [
  writeAt('replace', place, structuredClone(valueAt(agentDocument, place))),
];

/** Writes the same object or the same list in the other direction. */
const reversed: Change = (place) => {
  const value = valueAt(agentDocument, place);
  const other = Array.isArray(value)
    ? [...value].reverse()
    : Object.fromEntries(Object.entries(value).reverse());
  return [writeAt('replace', place, other)];
};

/** Makes the change at another place. */
const at =
  (place: string, change: Change): Change =>
  () =>
    operationsOf(place, change);

/** Makes several changes in one batch. Two of them cannot write into one `body`. */
const all =
  (...changes: Change[]): Change =>
  (place) =>
    changes.flatMap((change) => operationsOf(place, change));

/** Writes a live value of `app`. The document does not change. */
const live = (key: string, value: JsonValue): Change => [
  { op: 'setApp', path: `app.${key}`, value },
];

/** Gives the key of an operation that names a page or a dialog. */
function surfaceOf(reference: string): Json {
  return { [reference.startsWith('pages.') ? 'page' : 'dialog']: reference };
}

/** Writes a complete widget, or puts a new one into the page. */
const upsert = (reference: string, widget: AppWidget, position: Position = {}): Change => [
  { op: 'upsertWidget', ...surfaceOf(reference), widget, ...position },
];

/** Moves a widget of the example document. Nothing inside it changes. */
function moved(reference: string, name: string, position: Position): Change {
  const { body } = valueAt(agentDocument, `/${reference.replace('.', '/')}`);
  return upsert(reference, findWidget(body, name), position);
}

const removeWidget = (reference: string, uid: string): Change => [
  { op: 'removeWidget', ...surfaceOf(reference), uid },
];

const setProps = (reference: string, uid: string, props: Json): Change => [
  { op: 'setProps', ...surfaceOf(reference), uid, props },
];

/** Makes a layout. */
function stack(uid: string, children: Json[], more: Json = {}): Json {
  return { kind: 'layout', type: 'stack', uid, children, ...more };
}

function operationsOf(place: string, change: Change): readonly AppRuntimeOperation[] {
  return typeof change === 'function' ? change(place) : change;
}

/** The rows for which the host is asked, and the pages and dialogs that the question names. */
function yes(surfaces: readonly string[], why: string, rows: readonly Row[]): AskedPlace[] {
  return rows.map(([place, change]) => ({
    place,
    operations: operationsOf(place, change),
    asked: 'yes',
    surfaces,
    why,
  }));
}

/** The rows for which the host is not asked. */
function no(why: string, rows: readonly Row[]): AskedPlace[] {
  return rows.map(([place, change]) => ({
    place,
    operations: operationsOf(place, change),
    asked: 'no',
    surfaces: [],
    why,
  }));
}

/** The rows that are refused with no question. */
function refused(why: string, rows: readonly Row[]): AskedPlace[] {
  return rows.map(([place, change]) => ({
    place,
    operations: operationsOf(place, change),
    asked: 'refused',
    surfaces: [],
    why,
  }));
}

// Steps for the rows below.
const TOAST = { effect: 'toast', level: 'info', text: 'Done.' };
const SAVE_REQUEST = { effect: 'request', request: 'requests.orders.update' };
const DELETE_REQUEST = { effect: 'request', request: 'requests.orders.delete' };
const setStep = (key: string, value: JsonValue): Json => ({
  effect: 'set',
  path: `app.${key}`,
  value,
});

/** `/formatVersion`, `/start` and `/app`: the first values and the live values. */
const appPlaces: readonly AskedPlace[] = [
  ...no('No operation can write the version of the format. A `test` only reads it.', [
    ['/formatVersion', [{ op: 'test', path: '/formatVersion', value: 1 }]],
  ]),
  ...no('The page for an unknown address is no part of what a page sends.', [
    ['/start', to('pages.help')],
  ]),

  // The first values.
  ...no('Only the list of the orders reads `filter`, and an agent can start its request.', [
    ['/app', withKeys({ filter: 'closed' })],
    ['/app/filter', to('closed')],
    [
      '/app/filter',
      all(gone, at('/sources/orders/args', gone), at('/handlers/chooseFilter/0', to(TOAST))),
    ],
    [
      '/app/filter',
      all(
        [{ op: 'move', from: '/app/filter', path: '/app/status' }],
        at('/sources/orders/args/status', to('{{ $app.status }}')),
        at('/handlers/chooseFilter/0/path', to('app.status')),
      ),
    ],
  ]),
  ...yes(ORDER, 'The step that saves the order sends `warehouse`.', [
    ['/app', withKeys({ warehouse: 'south' })],
    ['/app/warehouse', to('south')],
    ['/app/warehouse', all(to('south'), live('warehouse', 'south'))],
    [
      '/app/warehouse',
      all(
        gone,
        at('/handlers/saveOrder/0/args/warehouse', gone),
        at('/handlers/resetWarehouse/0', gone),
      ),
    ],
    [
      '/app/warehouse',
      all(
        [{ op: 'move', from: '/app/warehouse', path: '/app/depot' }],
        at('/handlers/saveOrder/0/args/warehouse', to('{{ $app.depot }}')),
        at('/handlers/resetWarehouse/0/path', to('app.depot')),
      ),
    ],
  ]),
  ...yes(ORDER, 'A step writes `defaultWarehouse` into `warehouse`, which the order sends.', [
    ['/app', withKeys({ defaultWarehouse: 'south' })],
    ['/app/defaultWarehouse', to('south')],
    ['/app/defaultWarehouse', all(gone, at('/handlers/resetWarehouse/0/value', to('north')))],
  ]),
  ...yes(ORDER, 'The source of the order on the protected page reads `currency`.', [
    ['/app', withKeys({ currency: 'USD' })],
    ['/app/currency', to('USD')],
    ['/app/currency', all(gone, at('/sources/order/args/currency', gone))],
  ]),
  ...yes(ORDER, 'The source of the stock on the protected page reads `region`.', [
    ['/app', withKeys({ region: 'france' })],
    ['/app/region', to('france')],
    ['/app/region', all(gone, at('/sources/stock/args/region', gone))],
  ]),
  ...refused('The host did not give the agent the key `lastSaved`.', [
    ['/app', withKeys({ lastSaved: 'o-1' })],
    ['/app/lastSaved', to('o-1')],
    [
      '/app/lastSaved',
      all(gone, at('/handlers/saveOrder/1', to(TOAST)), at('/handlers/saveOrder/2', to(TOAST))),
    ],
  ]),
  ...refused('The host did not give the agent the key `tip`, also when nothing sends it.', [
    ['/app', withKeys({ tip: 'Call us.' })],
    ['/app/tip', to('Call us.')],
    ['/app/tip', all(gone, added('Call us.'))],
    ['/app/tip', all(gone, at('/pages/help/body/0/props/value', to('Call us.')))],
    [
      '/app/tip',
      all(
        [{ op: 'move', from: '/app/tip', path: '/app/hint' }],
        at('/pages/help/body/0/props/value', to('{{ $app.hint }}')),
      ),
    ],
  ]),
  ...no('An agent can add a key, and nothing that is sent reads it.', [
    ['/app/sort', added('name')],
    ['/app', withKeys({ sort: 'name' })],
    ['/app/oldTip', [{ op: 'copy', from: '/app/tip', path: '/app/oldTip' }]],
    ['/app/place', [{ op: 'copy', from: '/app/warehouse', path: '/app/place' }]],
    ['/app/note', all(added('Hi'), at('/pages/order/body/0/props/value', to('{{ $app.note }}')))],
  ]),
  ...yes(ORDER, 'The step that saves the order now sends the new key.', [
    [
      '/app/coupon',
      all(added('ten'), at('/handlers/saveOrder/0/args/coupon', added('{{ $app.coupon }}'))),
    ],
  ]),

  // The live values.
  ...no('Only a source that an agent can load reads `filter`.', [
    ['/app/filter', live('filter', 'closed')],
    ['/app/filter', all(live('filter', 'closed'), live('filter', 'late'))],
  ]),
  ...no('A text that reads `filter` sends nothing, also on a protected page.', [
    [
      '/app/filter',
      all(live('filter', 'closed'), at('/pages/order/body/0/props/value', to('{{ $app.filter }}'))),
    ],
  ]),
  ...yes(ONLY_A_VALUE, 'The step that saves the order sends `warehouse`.', [
    ['/app/warehouse', live('warehouse', 'south')],
    ['/app/warehouse', all(live('filter', 'closed'), live('warehouse', 'south'))],
  ]),
  ...yes(
    ONLY_A_VALUE,
    'A step writes `defaultWarehouse` into `warehouse`. A doubt asks the host.',
    [['/app/defaultWarehouse', live('defaultWarehouse', 'south')]],
  ),
  ...yes(ONLY_A_VALUE, 'The step that saves the order reads a source that reads `currency`.', [
    ['/app/currency', live('currency', 'USD')],
  ]),
  ...yes(ONLY_A_VALUE, 'A source with a request that only the user can start reads `region`.', [
    ['/app/region', live('region', 'france')],
  ]),
  ...yes(
    ONLY_A_VALUE,
    'A step with a protected request reads `filter`, but nothing starts it. A doubt asks the host.',
    [
      [
        '/app/filter',
        all(
          live('filter', 'closed'),
          at('/handlers/archiveOrders/0/args/status', to('{{ $app.filter }}')),
        ),
      ],
    ],
  ),
  ...yes(ORDER, 'The step that saves the order now sends `filter`, which also gets a new value.', [
    [
      '/app/filter',
      all(
        live('filter', 'closed'),
        at('/handlers/saveOrder/0/args/filter', added('{{ $app.filter }}')),
      ),
    ],
  ]),
  ...no('The live value is equal to the new one, so nothing changes.', [
    ['/app/warehouse', live('warehouse', 'north')],
  ]),
  ...refused('The host did not give the agent this key.', [
    ['/app/lastSaved', live('lastSaved', 'o-1')],
    ['/app/tip', live('tip', 'Call us.')],
    ['/app/sort', all(added('name'), live('sort', 'date'))],
    ['/app/warehouse', all(live('warehouse', 'south'), live('tip', 'Call us.'))],
  ]),
  ...refused('The key is not in the document after the batch.', [
    [
      '/app/filter',
      all(
        gone,
        at('/sources/orders/args', gone),
        at('/handlers/chooseFilter/0', to(TOAST)),
        live('filter', 'closed'),
      ),
    ],
  ]),
];

/** `/sources`: each source, with its removed and its new keys. */
const sourcePlaces: readonly AskedPlace[] = [
  ...no('Only the list of the orders uses the source `orders`.', [
    ['/sources/orders', to({ request: 'requests.orders.list' })],
    ['/sources/orders/request', to('requests.statuses.list')],
    ['/sources/orders/auto', to(false)],
    ['/sources/orders/auto', gone],
    ['/sources/orders/ssr', added(true)],
    ['/sources/orders/pick', to(['id', 'customer', 'total'])],
    ['/sources/orders/pick', gone],
    [
      '/sources/orders/pick/0',
      all(
        to('code'),
        at('/handlers/openOrder/0/params/id', to('{{ $sources.orders.data[0].code }}')),
      ),
    ],
    [
      '/sources/orders/pick/1',
      all(
        to('client'),
        at('/pages/orders/body/2/props/value', to('{{ $sources.orders.data[0].client }}')),
      ),
    ],
    ['/sources/orders/pick/2', added('total')],
    ['/sources/orders/args', to({ status: 'open' })],
    ['/sources/orders/args', gone],
    ['/sources/orders/args/status', to('open')],
    ['/sources/orders/args/status', gone],
    ['/sources/orders/args/sort', added('name')],
  ]),
  ...yes(LIST, 'The list now loads a request that only the user can start.', [
    ['/sources/orders/request', to('requests.customers.list')],
  ]),
  ...yes(ORDER, 'The protected page `order` also uses the source `statuses`.', [
    ['/sources/statuses', to({ request: 'requests.statuses.list', pick: ['id'] })],
    ['/sources/statuses/request', to('requests.orders.list')],
    ['/sources/statuses/auto', to(false)],
    ['/sources/statuses/auto', gone],
    ['/sources/statuses/ssr', added(true)],
    ['/sources/statuses/pick', added(['id'])],
    ['/sources/statuses/args', added({ language: 'es' })],
  ]),
  ...yes([...LIST, ...ORDER], 'Both pages now load a request that only the user can start.', [
    ['/sources/statuses/request', to('requests.customers.list')],
  ]),
  ...yes(ORDER, 'The source `order` fills the form of the protected page.', [
    ['/sources/order', to({ request: 'requests.orders.get' })],
    ['/sources/order/request', to('requests.orders.list')],
    ['/sources/order/auto', added(true)],
    ['/sources/order/ssr', added(true)],
    ['/sources/order/pick', to(['version'])],
    ['/sources/order/pick', gone],
    ['/sources/order/pick/0', to('client')],
    ['/sources/order/pick/0', gone],
    ['/sources/order/pick/1', to('state')],
    ['/sources/order/pick/1', gone],
    ['/sources/order/pick/2', to('items')],
    ['/sources/order/pick/2', gone],
    [
      '/sources/order/pick/3',
      all(
        to('revision'),
        at('/handlers/saveOrder/0/args/version', to('{{ $sources.order.data.revision }}')),
      ),
    ],
    ['/sources/order/pick/4', added('notes')],
    ['/sources/order/args', to({ id: '1' })],
    ['/sources/order/args', gone],
    ['/sources/order/args/id', to('1')],
    ['/sources/order/args/id', gone],
    ['/sources/order/args/currency', to('USD')],
    ['/sources/order/args/currency', gone],
    ['/sources/order/args/language', added('es')],
  ]),
  ...yes(ORDER, 'The protected page uses the source `stock`.', [
    ['/sources/stock', to({ request: 'requests.stock.list' })],
    ['/sources/stock/request', to('requests.statuses.list')],
    ['/sources/stock/auto', added(true)],
    ['/sources/stock/pick', added(['total'])],
    ['/sources/stock/args', to({ region: 'spain' })],
    ['/sources/stock/args', gone],
    ['/sources/stock/args/region', to('spain')],
    ['/sources/stock/args/region', gone],
    ['/sources/stock/args/product', added('pens')],
  ]),
  ...no('No page and no dialog uses the source `customers`.', [
    ['/sources/customers', to({ request: 'requests.customers.list' })],
    ['/sources/customers', gone],
    ['/sources/customers/request', to('requests.stock.list')],
    ['/sources/customers/auto', added(true)],
    ['/sources/customers/pick', added(['name'])],
    ['/sources/customers/args', to({ country: '{{ $app.warehouse }}' })],
    ['/sources/customers/args', gone],
    ['/sources/customers/args/country', to('fr')],
    ['/sources/customers/args/country', gone],
    ['/sources', withKeys({ customers: { request: 'requests.stock.list' } })],
  ]),
  ...refused('A source needs a request that changes nothing.', [
    ['/sources/customers/request', to('requests.orders.archive')],
  ]),
  ...yes(ORDER, 'The list of the sources has another source `stock` for the protected page.', [
    ['/sources', withKeys({ stock: { request: 'requests.stock.list' } })],
  ]),
  ...no('No page and no dialog uses the new source.', [
    ['/sources/news', added({ request: 'requests.stock.list' })],
  ]),
  ...no('The list uses the new source, and an agent can start its request.', [
    [
      '/sources/news',
      all(
        added({ request: 'requests.orders.list', auto: true }),
        at('/pages/orders/uses/2', added('sources.news')),
      ),
    ],
  ]),
  ...yes(LIST, 'The list uses the new source, and only the user can start its request.', [
    [
      '/sources/news',
      all(
        added({ request: 'requests.customers.list', auto: true }),
        at('/pages/orders/uses/2', added('sources.news')),
      ),
    ],
  ]),
  ...yes(ORDER, 'The protected page uses the new source.', [
    [
      '/sources/news',
      all(
        added({ request: 'requests.orders.list', auto: true }),
        at('/pages/order/uses/2', added('sources.news')),
      ),
    ],
  ]),
];

/** `/handlers`: each step, with its removed and its new keys, and new steps and handlers. */
const handlerPlaces: readonly AskedPlace[] = [
  // chooseFilter
  ...no('Only the list starts `chooseFilter`, and nothing that is sent reads `filter`.', [
    ['/handlers/chooseFilter', to([setStep('filter', 'open'), TOAST])],
    ['/handlers/chooseFilter/0', to(setStep('filter', 'open'))],
    ['/handlers/chooseFilter/0', gone],
    ['/handlers/chooseFilter/0/effect', at('/handlers/chooseFilter/0', to(TOAST))],
    ['/handlers/chooseFilter/0/value', to('open')],
    ['/handlers/chooseFilter/0/when', added('$event.data.status !== null')],
    ['/handlers/chooseFilter/0/onError', added([TOAST])],
    ['/handlers/chooseFilter/1', added(TOAST)],
    ['/handlers/chooseFilter/1', added({ effect: 'reload', source: 'sources.orders' })],
    ['/handlers/chooseFilter/1', added({ effect: 'request', request: 'requests.orders.list' })],
  ]),
  ...no('Nothing that is sent reads `tip`, and a step can write a key outside the list.', [
    ['/handlers/chooseFilter/0/path', to('app.tip')],
  ]),
  ...yes(ORDER, 'The step now writes a key that the protected page reads.', [
    ['/handlers/chooseFilter/0/path', to('app.warehouse')],
    ['/handlers/chooseFilter/0/path', to('app.warehouse.code')],
    ['/handlers/chooseFilter/0/path', to('app.defaultWarehouse')],
    ['/handlers/chooseFilter/0/path', to('app.currency')],
    ['/handlers/chooseFilter/0/path', to('app.region')],
    ['/handlers/chooseFilter/0/path', to('app.lastSaved')],
    ['/handlers/chooseFilter/1', added(setStep('warehouse', 'south'))],
    ['/handlers/chooseFilter/0/onError', added([setStep('warehouse', 'south')])],
  ]),
  ...yes(LIST, 'The list can now start a request that needs the user or a click.', [
    ['/handlers/chooseFilter/1', added(SAVE_REQUEST)],
    ['/handlers/chooseFilter/1', added(DELETE_REQUEST)],
    ['/handlers/chooseFilter/0/onError', added([SAVE_REQUEST])],
  ]),

  // openOrder
  ...no('Only the list starts `openOrder`, and it opens a page and sends nothing.', [
    ['/handlers/openOrder', to([{ effect: 'navigate', page: 'pages.help' }])],
    ['/handlers/openOrder/0', to({ effect: 'navigate', page: 'pages.help' })],
    ['/handlers/openOrder/0', gone],
    ['/handlers/openOrder/0/effect', at('/handlers/openOrder/0', to(TOAST))],
    ['/handlers/openOrder/0/page', all(to('pages.help'), at('/handlers/openOrder/0/params', gone))],
    ['/handlers/openOrder/0/params', to({ id: '1' })],
    ['/handlers/openOrder/0/params/id', to('1')],
    ['/handlers/openOrder/0/query', added({ sort: 'name' })],
    ['/handlers/openOrder/0/replace', added(true)],
    ['/handlers/openOrder/0/when', added('$event.data.status !== null')],
    ['/handlers/openOrder/0/onError', added([TOAST])],
    ['/handlers/openOrder/1', added(TOAST)],
  ]),
  ...yes(ORDER, 'A list `onError` now writes a key that the protected page reads.', [
    ['/handlers/openOrder/0/onError', added([setStep('region', 'france')])],
  ]),

  // openAbout and closeAbout
  ...no('The dialog `about` and the page that opens it send nothing.', [
    ['/handlers/openAbout', to([TOAST])],
    ['/handlers/openAbout/0', to(TOAST)],
    ['/handlers/openAbout/0', gone],
    ['/handlers/openAbout/0/effect', at('/handlers/openAbout/0', to(TOAST))],
    [
      '/handlers/openAbout/0/dialog',
      all(to('dialogs.news'), at('/dialogs/news', added({ title: 'News', body: [] }))),
    ],
    ['/handlers/openAbout/0/id', added('closed')],
    ['/handlers/openAbout/0/context', added({ status: '{{ $event.data.status }}' })],
    ['/handlers/openAbout/0/data', added({ name: 'Ada' })],
    ['/handlers/openAbout/1', added(TOAST)],
    ['/handlers/closeAbout', to([{ effect: 'closeDialog', result: true }])],
    ['/handlers/closeAbout/0', to({ effect: 'closeDialog', result: true })],
    ['/handlers/closeAbout/0', gone],
    ['/handlers/closeAbout/0/effect', at('/handlers/closeAbout/0', to(TOAST))],
    ['/handlers/closeAbout/0/result', added(true)],
    ['/handlers/closeAbout/1', added(TOAST)],
  ]),
  ...yes([...LIST, ...CONFIRM], 'The list now opens the dialog that deletes an order.', [
    ['/handlers/openAbout/0/dialog', to('dialogs.confirmDelete')],
  ]),
  ...yes(
    [...LIST, ...CONFIRM, ...ABOUT],
    'The question about the delete now opens after the dialog `about`, so its text counts too.',
    [
      [
        '/handlers/openAbout/1',
        added({ effect: 'openDialog', dialog: 'dialogs.confirmDelete', context: { id: '1' } }),
      ],
    ],
  ),
  ...yes([...LIST, ...ABOUT], 'The dialog `about` can now save an order, and the list opens it.', [
    ['/handlers/closeAbout/1', added(SAVE_REQUEST)],
  ]),

  // resetWarehouse
  ...yes(ORDER, 'The step writes `warehouse`, which the step that saves the order sends.', [
    ['/handlers/resetWarehouse', to([TOAST])],
    ['/handlers/resetWarehouse/0', to(setStep('warehouse', 'south'))],
    ['/handlers/resetWarehouse/0', gone],
    ['/handlers/resetWarehouse/0/effect', at('/handlers/resetWarehouse/0', to(TOAST))],
    ['/handlers/resetWarehouse/0/path', to('app.filter')],
    ['/handlers/resetWarehouse/0/value', to('south')],
    ['/handlers/resetWarehouse/0/value', to('{{ $app.filter }}')],
    ['/handlers/resetWarehouse/0/when', added("$app.warehouse !== 'south'")],
    ['/handlers/resetWarehouse/0/onError', added([TOAST])],
    ['/handlers/resetWarehouse/2', added(setStep('defaultWarehouse', 'south'))],
  ]),
  ...no('The toast is no step that writes a key, and the list sends nothing.', [
    ['/handlers/resetWarehouse', to([setStep('warehouse', '{{ $app.defaultWarehouse }}'), TOAST])],
    ['/handlers/resetWarehouse/1', to(TOAST)],
    ['/handlers/resetWarehouse/1', gone],
    [
      '/handlers/resetWarehouse/1/effect',
      at('/handlers/resetWarehouse/1', to({ effect: 'emit', name: 'warehouseReset' })),
    ],
    ['/handlers/resetWarehouse/1/level', to('success')],
    ['/handlers/resetWarehouse/1/text', to('Done.')],
    ['/handlers/resetWarehouse/1/when', added('$app.warehouse !== null')],
    ['/handlers/resetWarehouse/2', added(TOAST)],
    ['/handlers/resetWarehouse/2', added(setStep('filter', 'open'))],
  ]),

  // saveOrder
  ...yes(ORDER, 'The protected page starts `saveOrder`, so each step of it counts.', [
    ['/handlers/saveOrder', to([TOAST])],
    ['/handlers/saveOrder/0', to({ ...SAVE_REQUEST, id: 'saved' })],
    [
      '/handlers/saveOrder/0/effect',
      at('/handlers/saveOrder/0', to({ effect: 'emit', id: 'saved', name: 'orderSaved' })),
    ],
    [
      '/handlers/saveOrder/0/id',
      all(to('answer'), at('/handlers/saveOrder/1/value', to('{{ $results.answer.id }}'))),
    ],
    ['/handlers/saveOrder/0/request', to('requests.orders.archive')],
    ['/handlers/saveOrder/0/request', to('requests.orders.list')],
    ['/handlers/saveOrder/0/when', to('$event.data.status !== null')],
    ['/handlers/saveOrder/0/when', gone],
    ['/handlers/saveOrder/0/args', to({ order: '{{ $event.data }}' })],
    ['/handlers/saveOrder/0/args', gone],
    ['/handlers/saveOrder/0/args/order', to({ customer: '{{ $event.data.customer }}' })],
    ['/handlers/saveOrder/0/args/order', gone],
    ['/handlers/saveOrder/0/args/warehouse', to('{{ $app.tip }}')],
    ['/handlers/saveOrder/0/args/warehouse', gone],
    ['/handlers/saveOrder/0/args/version', to(1)],
    ['/handlers/saveOrder/0/args/version', gone],
    ['/handlers/saveOrder/0/args/copyTo', added('x@example.com')],
    ['/handlers/saveOrder/0/onError', to([TOAST])],
    ['/handlers/saveOrder/0/onError', gone],
    ['/handlers/saveOrder/0/onError/0', to(TOAST)],
    ['/handlers/saveOrder/0/onError/0', gone],
    ['/handlers/saveOrder/0/onError/0/effect', at('/handlers/saveOrder/0/onError/0', to(TOAST))],
    ['/handlers/saveOrder/0/onError/0/issues', to({ customer: 'Wrong' })],
    ['/handlers/saveOrder/0/onError/0/when', added('$error.fields !== undefined')],
    ['/handlers/saveOrder/0/onError/1', added(TOAST)],
    ['/handlers/saveOrder/1', to(setStep('lastSaved', 'o-1'))],
    ['/handlers/saveOrder/1', gone],
    ['/handlers/saveOrder/1/effect', at('/handlers/saveOrder/1', to(TOAST))],
    ['/handlers/saveOrder/1/path', to('app.filter')],
    ['/handlers/saveOrder/1/value', to('{{ $results.saved }}')],
    ['/handlers/saveOrder/1/when', added('$results.saved !== null')],
    ['/handlers/saveOrder/2', to(TOAST)],
    ['/handlers/saveOrder/2', gone],
    [
      '/handlers/saveOrder/2/effect',
      at('/handlers/saveOrder/2', to({ effect: 'emit', name: 'orderSaved' })),
    ],
    ['/handlers/saveOrder/2/level', to('info')],
    ['/handlers/saveOrder/2/text', to('Saved.')],
    ['/handlers/saveOrder/3', to({ effect: 'navigate', page: 'pages.help' })],
    ['/handlers/saveOrder/3', gone],
    ['/handlers/saveOrder/3/effect', at('/handlers/saveOrder/3', to(TOAST))],
    ['/handlers/saveOrder/3/page', to('pages.help')],
    ['/handlers/saveOrder/3/query', added({ saved: 'yes' })],
    ['/handlers/saveOrder/0', added({ effect: 'validate' })],
    ['/handlers/saveOrder/4', added(TOAST)],
    [
      '/handlers/saveOrder/4',
      added({ effect: 'emit', name: 'orderSaved', context: { order: '{{ $event.data }}' } }),
    ],
  ]),
  ...yes([...ORDER, ...ABOUT], 'The dialog now decides if the order is saved.', [
    [
      '/handlers/saveOrder/0',
      all(
        added({ effect: 'openDialog', id: 'answer', dialog: 'dialogs.about' }),
        at('/handlers/saveOrder/1/when', to('$results.answer !== null')),
      ),
    ],
  ]),

  // loadStock
  ...yes(ORDER, 'The protected page starts `loadStock`, so each step of it counts.', [
    ['/handlers/loadStock', to([TOAST])],
    ['/handlers/loadStock/0', to({ effect: 'reload', source: 'sources.statuses' })],
    ['/handlers/loadStock/0', gone],
    ['/handlers/loadStock/0/effect', at('/handlers/loadStock/0', to(TOAST))],
    ['/handlers/loadStock/0/source', to('sources.statuses')],
    ['/handlers/loadStock/0/when', added('$app.region !== null')],
    ['/handlers/loadStock/0/onError', added([TOAST])],
    ['/handlers/loadStock/1', added(TOAST)],
  ]),

  // askDelete
  ...yes([...ORDER, ...CONFIRM], 'The step opens the dialog that deletes the order.', [
    [
      '/handlers/askDelete',
      to([{ effect: 'openDialog', dialog: 'dialogs.confirmDelete', context: { id: '1' } }]),
    ],
    ['/handlers/askDelete/0', to({ effect: 'openDialog', dialog: 'dialogs.confirmDelete' })],
    ['/handlers/askDelete/0', gone],
    ['/handlers/askDelete/0/effect', at('/handlers/askDelete/0', to(TOAST))],
    ['/handlers/askDelete/0/dialog', to('dialogs.about')],
    ['/handlers/askDelete/0/context', to({ id: '1', customer: 'Ada' })],
    ['/handlers/askDelete/0/context', gone],
    ['/handlers/askDelete/0/context/id', to('1')],
    ['/handlers/askDelete/0/context/id', gone],
    ['/handlers/askDelete/0/context/customer', to('Ada')],
    ['/handlers/askDelete/0/context/customer', gone],
    ['/handlers/askDelete/0/context/total', added(10)],
    ['/handlers/askDelete/0/data', added({ reason: 'Late' })],
    ['/handlers/askDelete/0/id', added('answer')],
    ['/handlers/askDelete/0/when', added('$event.data.customer !== null')],
    ['/handlers/askDelete/0/onError', added([TOAST])],
  ]),
  ...yes(ORDER, 'The protected page has a new step, and the step that opens the dialog is equal.', [
    ['/handlers/askDelete/1', added(TOAST)],
  ]),

  // keepOrder and deleteOrder
  ...yes(CONFIRM, 'The dialog that deletes the order starts this handler.', [
    ['/handlers/keepOrder', to([{ effect: 'navigate', page: 'pages.help' }])],
    ['/handlers/keepOrder/0', to({ effect: 'closeDialog', result: true })],
    ['/handlers/keepOrder/0', gone],
    ['/handlers/keepOrder/0/effect', at('/handlers/keepOrder/0', to(DELETE_REQUEST))],
    ['/handlers/keepOrder/0/result', added(true)],
    ['/handlers/keepOrder/1', added(TOAST)],
    ['/handlers/deleteOrder', to([TOAST])],
    ['/handlers/deleteOrder/0', to(DELETE_REQUEST)],
    ['/handlers/deleteOrder/0', gone],
    ['/handlers/deleteOrder/0/effect', at('/handlers/deleteOrder/0', to(TOAST))],
    ['/handlers/deleteOrder/0/request', to('requests.orders.archive')],
    ['/handlers/deleteOrder/0/request', to('requests.orders.list')],
    ['/handlers/deleteOrder/0/args', to({ id: '1' })],
    ['/handlers/deleteOrder/0/args', gone],
    ['/handlers/deleteOrder/0/args/id', to('{{ $dialog.customer }}')],
    ['/handlers/deleteOrder/0/args/id', gone],
    ['/handlers/deleteOrder/0/args/all', added(true)],
    ['/handlers/deleteOrder/0/id', added('deleted')],
    ['/handlers/deleteOrder/0/when', added('$dialog.id !== null')],
    ['/handlers/deleteOrder/0/onError', added([TOAST])],
    ['/handlers/deleteOrder/1', to({ effect: 'closeDialog' })],
    ['/handlers/deleteOrder/1', gone],
    ['/handlers/deleteOrder/1/effect', at('/handlers/deleteOrder/1', to(TOAST))],
    ['/handlers/deleteOrder/1/page', to('pages.help')],
    ['/handlers/deleteOrder/2', added(TOAST)],
  ]),

  // sendSignIn
  ...yes(SIGN_IN, 'The page with the password starts this handler.', [
    ['/handlers/sendSignIn', to([TOAST])],
    ['/handlers/sendSignIn/0', to({ effect: 'emit', name: 'signInAsked' })],
    ['/handlers/sendSignIn/0', gone],
    ['/handlers/sendSignIn/0/effect', at('/handlers/sendSignIn/0', to(TOAST))],
    ['/handlers/sendSignIn/0/name', to('userTyped')],
    ['/handlers/sendSignIn/0/context', to({ user: 'Ada' })],
    ['/handlers/sendSignIn/0/context', gone],
    ['/handlers/sendSignIn/0/context/user', to('Ada')],
    ['/handlers/sendSignIn/0/context/user', gone],
    ['/handlers/sendSignIn/0/context/all', added('{{ $event.data }}')],
    ['/handlers/sendSignIn/0/when', added('$event.data.user !== null')],
    ['/handlers/sendSignIn/1', added(SAVE_REQUEST)],
    ['/handlers/sendSignIn/1', added(TOAST)],
  ]),

  // archiveOrders
  ...no('No page and no dialog starts `archiveOrders`.', [
    ['/handlers/archiveOrders', to([DELETE_REQUEST])],
    ['/handlers/archiveOrders', gone],
    ['/handlers/archiveOrders/0', to(DELETE_REQUEST)],
    ['/handlers/archiveOrders/0', gone],
    ['/handlers/archiveOrders/0/effect', at('/handlers/archiveOrders/0', to(TOAST))],
    ['/handlers/archiveOrders/0/request', to('requests.orders.update')],
    ['/handlers/archiveOrders/0/args', to({ status: '{{ $app.warehouse }}' })],
    ['/handlers/archiveOrders/0/args', gone],
    ['/handlers/archiveOrders/0/args/status', to('open')],
    ['/handlers/archiveOrders/0/args/status', gone],
    ['/handlers/archiveOrders/0/when', added('$event.data.status !== null')],
    ['/handlers/archiveOrders/1', added(TOAST)],
    ['/handlers/archiveOrders/1', added(setStep('filter', 'open'))],
    ['/handlers', withKeys({ archiveOrders: [TOAST] })],
  ]),
  ...yes(
    ORDER,
    'Each step that writes `warehouse` counts, also in a handler that nothing starts.',
    [['/handlers/archiveOrders/1', added(setStep('warehouse', 'south'))]],
  ),
  ...yes(CONFIRM, 'A new step opens the dialog with another order. A doubt asks the host.', [
    [
      '/handlers/archiveOrders/1',
      added({ effect: 'openDialog', dialog: 'dialogs.confirmDelete', context: { id: '1' } }),
    ],
  ]),
  ...yes(ORDER, 'The list of the handlers has another handler `loadStock` for the page.', [
    ['/handlers', withKeys({ loadStock: [TOAST] })],
  ]),

  // New handlers
  ...no('Nothing starts the new handler, and it writes no key that is sent.', [
    ['/handlers/sayHello', added([TOAST])],
    ['/handlers/sayHello', added([SAVE_REQUEST])],
    ['/handlers/sayHello', added([setStep('filter', 'open')])],
  ]),
  ...yes(ORDER, 'The new handler writes a key that the protected page reads.', [
    ['/handlers/sayHello', added([setStep('warehouse', 'south')])],
    ['/handlers/sayHello', added([setStep('defaultWarehouse', '{{ $app.tip }}')])],
  ]),
  ...no('The list starts the new handler, and an agent can start its request.', [
    [
      '/handlers/sayHello',
      all(
        added([{ effect: 'request', request: 'requests.statuses.list' }]),
        at('/pages/orders/body/4/on/click', to('handlers.sayHello')),
      ),
    ],
  ]),
  ...yes(LIST, 'The list starts the new handler, and only the user can start its request.', [
    [
      '/handlers/sayHello',
      all(added([SAVE_REQUEST]), at('/pages/orders/body/4/on/click', to('handlers.sayHello'))),
    ],
  ]),
];

/** `/pages/orders`: the list, which only starts requests that an agent can start. */
const listPagePlaces: readonly AskedPlace[] = [
  ...no('The list starts no protected request and has no secret input.', [
    ['/pages/orders', withKeys({ title: 'Sales' })],
    ['/pages/orders/path', to('/sales')],
    ['/pages/orders/title', to('Sales')],
    ['/pages/orders/title', gone],
    ['/pages/orders/uses', to(['sources.orders', 'sources.statuses', 'sources.order'])],
    [
      '/pages/orders/uses/1',
      all(to('sources.order'), at('/pages/orders/body/1/props/items', to(['open']))),
    ],
    ['/pages/orders/uses/2', added('sources.order')],
    ['/pages/orders/draft', added({ from: 'sources.statuses' })],
    ['/pages/orders/on', added({ submit: 'handlers.chooseFilter' })],
    ['/pages/orders/states', added({ late: "$form.status === 'late'" })],
  ]),
  ...yes(ORDER, 'The list loses the button that starts the step which writes `warehouse`.', [
    ['/pages/orders/body', to([text('count', 'Orders')])],
    [
      '/pages/orders/uses/0',
      all(
        to('sources.order'),
        at('/pages/orders/body', to([text('count', 'Orders')])),
        at('/handlers/openOrder/0', to(TOAST)),
        at('/pages/orders/uses/1', gone),
      ),
    ],
  ]),
  ...yes(ORDER, 'The new address of the list wins for one address of the page `order`.', [
    ['/pages/orders/path', to('/orders/all')],
  ]),
  ...yes(LIST, 'The list now loads or starts a request that only the user can start.', [
    ['/pages/orders/uses/2', added('sources.customers')],
    ['/pages/orders/on', added({ submit: 'handlers.archiveOrders' })],
  ]),
  ...no('A text of the list sends nothing.', [
    ['/pages/orders/body/0', to(text('count', 'Orders'))],
    ['/pages/orders/body/0', removeWidget('pages.orders', 'count')],
    ['/pages/orders/body/0/kind', at('/pages/orders/body/0', to(button('count')))],
    ['/pages/orders/body/0/type', at('/pages/orders/body/0', to(stack('count', [])))],
    ['/pages/orders/body/0/uid', to('total')],
    ['/pages/orders/body/0/size', added(6)],
    ['/pages/orders/body/0/include', added({ when: "$form.status === 'open'" })],
    ['/pages/orders/body/0/on', added({ click: 'handlers.openAbout' })],
    ['/pages/orders/body/0/props', to({ value: 'Orders', note: 'All' })],
    ['/pages/orders/body/0/props', gone],
    ['/pages/orders/body/0/props/value', setProps('pages.orders', 'count', { value: 'Orders' })],
    ['/pages/orders/body/0/props/value', gone],
    ['/pages/orders/body/0/props/note', setProps('pages.orders', 'count', { note: 'All' })],
  ]),
  ...no('An input of the list decides only what the list shows.', [
    ['/pages/orders/body/1', to(input('status'))],
    ['/pages/orders/body/1', removeWidget('pages.orders', 'status')],
    ['/pages/orders/body/1/kind', at('/pages/orders/body/1', to(text('status', 'open')))],
    ['/pages/orders/body/1/type', at('/pages/orders/body/1', to(input('status')))],
    ['/pages/orders/body/1/path', to('state')],
    ['/pages/orders/body/1/uid', added('statusOfList')],
    ['/pages/orders/body/1/label', to('State')],
    ['/pages/orders/body/1/label', gone],
    ['/pages/orders/body/1/defaultValue', to('closed')],
    ['/pages/orders/body/1/defaultValue', gone],
    ['/pages/orders/body/1/validator', added({ type: 'string', required: true })],
    ['/pages/orders/body/1/readonly', added(true)],
    ['/pages/orders/body/1/disabled', added(true)],
    ['/pages/orders/body/1/props', to({ items: ['open'] })],
    ['/pages/orders/body/1/props', gone],
    ['/pages/orders/body/1/props/items', to(['open'])],
    ['/pages/orders/body/1/props/items', gone],
    ['/pages/orders/body/1/on', to({ filter: 'handlers.chooseFilter' })],
    ['/pages/orders/body/1/on', gone],
    ['/pages/orders/body/1/on/change', to('handlers.openAbout')],
    ['/pages/orders/body/1/on/change', gone],
    ['/pages/orders/body/1/on/filter', added('filterTyped')],
  ]),
  ...no('The text with a click opens an order and sends nothing.', [
    ['/pages/orders/body/2', to(text('newest', 'Newest'))],
    ['/pages/orders/body/2', removeWidget('pages.orders', 'newest')],
    ['/pages/orders/body/2/kind', at('/pages/orders/body/2', to(button('newest')))],
    ['/pages/orders/body/2/type', at('/pages/orders/body/2', to(stack('newest', [])))],
    ['/pages/orders/body/2/uid', to('latest')],
    ['/pages/orders/body/2/on', to({ click: 'newestPicked' })],
    ['/pages/orders/body/2/on', gone],
    ['/pages/orders/body/2/on/click', to('handlers.openAbout')],
    ['/pages/orders/body/2/on/click', gone],
    ['/pages/orders/body/2/props', to({ value: 'Newest' })],
    ['/pages/orders/body/2/props', gone],
    ['/pages/orders/body/2/props/value', to('Newest')],
    ['/pages/orders/body/2/props/value', gone],
  ]),
  ...yes(ORDER, 'The button starts the step that writes `warehouse`, which the order sends.', [
    ['/pages/orders/body/3', to(button('reset'))],
    ['/pages/orders/body/3', removeWidget('pages.orders', 'reset')],
    ['/pages/orders/body/3/kind', at('/pages/orders/body/3', to(text('reset', 'North')))],
    ['/pages/orders/body/3/type', at('/pages/orders/body/3', to(stack('reset', [])))],
    ['/pages/orders/body/3/uid', to('resetWarehouse')],
    ['/pages/orders/body/3/label', to('Cancel')],
    ['/pages/orders/body/3/label', gone],
    ['/pages/orders/body/3/disabled', added(true)],
    ['/pages/orders/body/3/props', added({ variant: 'primary' })],
    ['/pages/orders/body/3/on', to({ click: 'handlers.openAbout' })],
    ['/pages/orders/body/3/on', gone],
    ['/pages/orders/body/3/on/click', to('handlers.openAbout')],
    ['/pages/orders/body/3/on/click', gone],
  ]),
  ...no('The button opens the dialog `about`, which sends nothing.', [
    ['/pages/orders/body/4', to(button('about'))],
    ['/pages/orders/body/4', removeWidget('pages.orders', 'about')],
    ['/pages/orders/body/4/kind', at('/pages/orders/body/4', to(text('about', 'Orders 3')))],
    ['/pages/orders/body/4/type', at('/pages/orders/body/4', to(stack('about', [])))],
    ['/pages/orders/body/4/uid', to('info')],
    ['/pages/orders/body/4/label', to('Info')],
    ['/pages/orders/body/4/label', gone],
    ['/pages/orders/body/4/exclude', added({ when: "$form.status === 'open'" })],
    ['/pages/orders/body/4/on', to({ click: 'aboutOpened' })],
    ['/pages/orders/body/4/on', gone],
    ['/pages/orders/body/4/on/click', to('handlers.chooseFilter')],
    ['/pages/orders/body/4/on/click', gone],
  ]),
  ...yes(LIST, 'A button of the list now starts a request that only the user can start.', [
    ['/pages/orders/body/4/on/click', to('handlers.archiveOrders')],
    [
      '/pages/orders/states',
      all(
        added({ late: "$form.status === 'late'" }),
        at('/pages/orders/body/4/on/click.late', added('handlers.archiveOrders')),
      ),
    ],
  ]),
  ...yes(LIST, 'A button of the list now opens the dialog that deletes an order.', [
    ['/pages/orders/body/4/on/click', to('handlers.askDelete')],
  ]),
  ...no('The new widget is on a page that sends nothing.', [
    ['/pages/orders/body/5', upsert('pages.orders', text('news', 'New'))],
    ['/pages/orders/body/5', upsert('pages.orders', input('name'))],
    ['/pages/orders/body/2', upsert('pages.orders', input('name'), { after: 'status' })],
    ['/pages/orders/body/5', upsert('pages.orders', button('help'))],
    ['/pages/orders/body/5', upsert('pages.orders', stack('part', [button('help')]))],
    ['/pages/orders/body/5', upsert('pages.orders', repeater('rows', [input('rows.items.name')]))],
  ]),
  ...yes(LIST, 'The list now has an input for a secret value.', [
    [
      '/pages/orders/body/5',
      upsert('pages.orders', input('code', { props: { autocomplete: 'one-time-code' } })),
    ],
    [
      '/pages/orders/states',
      all(
        added({ late: "$form.status === 'late'" }),
        upsert(
          'pages.orders',
          input('code', { props: { 'autocomplete.late': 'current-password' } }),
        ),
      ),
    ],
  ]),
];

/** `/pages/order`: the page that saves and deletes. */
const orderPagePlaces: readonly AskedPlace[] = [
  ...no('The title of a page is a text and sends nothing.', [
    ['/pages/order', withKeys({ title: 'Invoice' })],
    ['/pages/order/title', to('Invoice')],
    ['/pages/order/title', gone],
  ]),
  ...yes(ORDER, 'The address of a protected page counts.', [
    ['/pages/order', withKeys({ path: '/purchases/:id' })],
    ['/pages/order/path', to('/purchases/:id')],
    ['/pages/order/path', to('/orders/:id/edit')],
  ]),
  ...yes(ORDER, 'The sources of a protected page count.', [
    ['/pages/order/uses', to(['sources.stock', 'sources.statuses', 'sources.orders'])],
    [
      '/pages/order/uses/0',
      all(
        to('sources.orders'),
        at('/pages/order/body/1/props/value', to('Stock')),
        at('/handlers/loadStock/0', to(TOAST)),
      ),
    ],
    [
      '/pages/order/uses/1',
      all(to('sources.orders'), at('/pages/order/body/3/props/items', to(['open']))),
    ],
    ['/pages/order/uses/1', all(gone, at('/pages/order/body/3/props/items', to(['open'])))],
    ['/pages/order/uses/2', added('sources.orders')],
  ]),
  ...yes(ORDER, 'The key `draft` says which record the page edits and when its text is lost.', [
    ['/pages/order/draft', to({ from: 'sources.order', leave: 'keep' })],
    ['/pages/order/draft', all(gone, at('/pages/order/uses/2', added('sources.order')))],
    [
      '/pages/order/draft/from',
      all(to('sources.stock'), at('/pages/order/uses/2', added('sources.order'))),
    ],
    ['/pages/order/draft/leave', added('discard')],
    ['/pages/order/draft/leave', added('confirm')],
  ]),
  ...yes(ORDER, 'The submit of a protected page counts.', [
    ['/pages/order/on', to({ submit: 'handlers.loadStock' })],
    ['/pages/order/on', gone],
    ['/pages/order/on/submit', to('handlers.archiveOrders')],
    ['/pages/order/on/submit', to('handlers.chooseFilter')],
    ['/pages/order/on/submit', gone],
  ]),
  ...yes(ORDER, 'The states of a protected page count.', [
    ['/pages/order/states', to({ closed: "$form.status === 'closed'" })],
    ['/pages/order/states', all(gone, at('/pages/order/body/4/include', gone))],
    ['/pages/order/states/closed', to("$form.status !== 'closed'")],
    ['/pages/order/states/closed', all(gone, at('/pages/order/body/4/include', gone))],
    ['/pages/order/states/large', to('$form.lines.length > 20')],
    ['/pages/order/states/large', gone],
    ['/pages/order/states/late', added("$form.status === 'late'")],
  ]),
  ...no('Only a text is different in the new `body`.', [
    ['/pages/order/body', at('/pages/order/body/0/props/value', to('Some lines'))],
  ]),
  ...yes(ORDER, 'The new `body` has no input and no button of the old one.', [
    ['/pages/order/body', to([text('summary', 'Some lines')])],
  ]),

  // The text "summary"
  ...no('A text on a protected page sends nothing.', [
    ['/pages/order/body/0', to(text('summary', 'Some lines', { size: 6 }))],
    ['/pages/order/body/0', removeWidget('pages.order', 'summary')],
    ['/pages/order/body/0/uid', to('total')],
    ['/pages/order/body/0/size', added(6)],
    ['/pages/order/body/0/size.closed', added(6)],
    ['/pages/order/body/0/include', added({ in: ['large'] })],
    ['/pages/order/body/0/exclude', added({ from: ['closed'] })],
    ['/pages/order/body/0/props', to({ value: 'Some lines' })],
    ['/pages/order/body/0/props', gone],
    ['/pages/order/body/0/props/value', setProps('pages.order', 'summary', { value: 'Lines' })],
    ['/pages/order/body/0/props/value', gone],
    ['/pages/order/body/0/props/value.closed', added('This order is closed.')],
    ['/pages/order/body/0/props/note', added('All lines')],
  ]),
  ...no('An empty layout takes the place of a text, and both send nothing.', [
    ['/pages/order/body/0/kind', at('/pages/order/body/0', to(stack('summary', [])))],
    ['/pages/order/body/0/type', at('/pages/order/body/0', to(stack('summary', [])))],
  ]),
  ...yes(ORDER, 'The text becomes a button, an input or a text with an event.', [
    ['/pages/order/body/0/kind', at('/pages/order/body/0', to(button('summary')))],
    ['/pages/order/body/0/kind', at('/pages/order/body/0', to(input('total', { uid: 'summary' })))],
    ['/pages/order/body/0/on', added({ click: 'handlers.loadStock' })],
    ['/pages/order/body/0/on', added({ click: 'summaryPicked' })],
  ]),

  // The text "stock", which has an event
  ...yes(ORDER, 'A widget with an event counts completely on a protected page.', [
    ['/pages/order/body/1', to(text('stock', 'Stock'))],
    ['/pages/order/body/1', removeWidget('pages.order', 'stock')],
    ['/pages/order/body/1/kind', at('/pages/order/body/1', to(button('stock')))],
    ['/pages/order/body/1/type', at('/pages/order/body/1', to(stack('stock', [])))],
    ['/pages/order/body/1/uid', to('total')],
    ['/pages/order/body/1/size', added(6)],
    ['/pages/order/body/1/include', added({ in: ['large'] })],
    ['/pages/order/body/1/on', to({ click: 'handlers.askDelete' })],
    ['/pages/order/body/1/on', gone],
    ['/pages/order/body/1/on/click', to('handlers.askDelete')],
    ['/pages/order/body/1/on/click', gone],
    ['/pages/order/body/1/on/click.closed', added('stockPicked')],
    ['/pages/order/body/1/props', to({ value: 'Stock' })],
    ['/pages/order/body/1/props', gone],
    ['/pages/order/body/1/props/value', to('Stock')],
    ['/pages/order/body/1/props/value', gone],
    ['/pages/order/body/1/props/note', added('Now')],
  ]),

  // The input "customer"
  ...yes(ORDER, 'An input of a protected page counts completely.', [
    ['/pages/order/body/2', to(input('customer'))],
    ['/pages/order/body/2', removeWidget('pages.order', 'customer')],
    ['/pages/order/body/2/kind', at('/pages/order/body/2', to(text('customer', 'Ada')))],
    [
      '/pages/order/body/2/type',
      at('/pages/order/body/2', to(input('customer', { type: 'tags' }))),
    ],
    ['/pages/order/body/2/path', to('client')],
    ['/pages/order/body/2/uid', added('nameOfCustomer')],
    ['/pages/order/body/2/size', added(6)],
    ['/pages/order/body/2/include', added({ in: ['large'] })],
    ['/pages/order/body/2/exclude', added({ when: "$form.status === 'closed'" })],
    ['/pages/order/body/2/label', to('Your password')],
    ['/pages/order/body/2/label', gone],
    ['/pages/order/body/2/label.closed', added('Closed customer')],
    ['/pages/order/body/2/disabled', added(true)],
    ['/pages/order/body/2/disabled.closed', added(true)],
    ['/pages/order/body/2/readonly', added(true)],
    ['/pages/order/body/2/readonly.closed', added(true)],
    ['/pages/order/body/2/defaultValue', to('Ada')],
    ['/pages/order/body/2/defaultValue', gone],
    ['/pages/order/body/2/validator', to({ type: 'string' })],
    ['/pages/order/body/2/validator', gone],
    ['/pages/order/body/2/validator/type', to('number')],
    ['/pages/order/body/2/validator/required', to(false)],
    ['/pages/order/body/2/validator/required', gone],
    ['/pages/order/body/2/validator/minLength', added(4)],
    ['/pages/order/body/2/validator.closed', added({ type: 'string' })],
    ['/pages/order/body/2/on', added({ blur: 'handlers.loadStock' })],
    ['/pages/order/body/2/props', to({ autocomplete: 'name' })],
    ['/pages/order/body/2/props', gone],
    [
      '/pages/order/body/2/props/autocomplete',
      setProps('pages.order', 'customer', { autocomplete: 'name' }),
    ],
    [
      '/pages/order/body/2/props/autocomplete',
      setProps('pages.order', 'customer', { autocomplete: null }),
    ],
    ['/pages/order/body/2/props/autocomplete.closed', added('off')],
  ]),

  // The input "status"
  ...yes(ORDER, 'An input of a protected page counts completely, also its list of values.', [
    ['/pages/order/body/3', to(input('status'))],
    ['/pages/order/body/3', removeWidget('pages.order', 'status')],
    ['/pages/order/body/3/kind', at('/pages/order/body/3', to(text('status', 'open')))],
    ['/pages/order/body/3/type', at('/pages/order/body/3', to(input('status')))],
    ['/pages/order/body/3/path', to('state')],
    ['/pages/order/body/3/label', to('State')],
    ['/pages/order/body/3/label', gone],
    ['/pages/order/body/3/defaultValue', added('closed')],
    ['/pages/order/body/3/props', to({ items: ['open'] })],
    ['/pages/order/body/3/props', gone],
    ['/pages/order/body/3/props/items', to(['open'])],
    ['/pages/order/body/3/props/items', gone],
  ]),

  // The layout "closedPart"
  ...no('The name and the size of a layout do not change what is inside it.', [
    ['/pages/order/body/4/uid', to('reasonPart')],
    ['/pages/order/body/4/size', added(6)],
    ['/pages/order/body/4/size.closed', added(6)],
    ['/pages/order/body/4/props', added({})],
  ]),
  ...yes(ORDER, 'The condition of a layout decides if the input inside it is sent.', [
    ['/pages/order/body/4', to(stack('closedPart', [input('reason', { label: 'Reason' })]))],
    ['/pages/order/body/4/include', to({ when: "$form.status === 'closed'" })],
    ['/pages/order/body/4/include', gone],
    [
      '/pages/order/body/4/include',
      [
        {
          op: 'upsertWidget',
          page: 'pages.order',
          widget: { kind: 'layout', type: 'stack', uid: 'closedPart' },
        },
      ],
    ],
    ['/pages/order/body/4/include/in', to(['closed', 'large'])],
    ['/pages/order/body/4/include/in/0', to('large')],
    ['/pages/order/body/4/include/in/0', gone],
    ['/pages/order/body/4/include/in/1', added('large')],
    ['/pages/order/body/4/exclude', added({ from: ['large'] })],
  ]),
  ...yes(ORDER, 'The input inside the layout is a part of what the page sends.', [
    ['/pages/order/body/4', removeWidget('pages.order', 'closedPart')],
    ['/pages/order/body/4/kind', at('/pages/order/body/4', to(text('closedPart', 'Closed')))],
    ['/pages/order/body/4/type', at('/pages/order/body/4', to(text('closedPart', 'Closed')))],
    ['/pages/order/body/4/children', to([])],
    ['/pages/order/body/4/children/0', to(input('reason'))],
    ['/pages/order/body/4/children/0', removeWidget('pages.order', 'reason')],
    [
      '/pages/order/body/4/children/0/kind',
      at('/pages/order/body/4/children/0', to(text('reason', 'Late'))),
    ],
    ['/pages/order/body/4/children/0/type', to('tags')],
    ['/pages/order/body/4/children/0/path', to('note')],
    ['/pages/order/body/4/children/0/label', to('Note')],
    ['/pages/order/body/4/children/0/label', gone],
    ['/pages/order/body/4/children/0/defaultValue', added('Late')],
    ['/pages/order/body/4/children/1', added(input('note'))],
  ]),

  // The repeater "lines"
  ...yes(ORDER, 'A repeater is an input, so it counts completely with its row.', [
    ['/pages/order/body/5', to(repeater('lines', []))],
    ['/pages/order/body/5', removeWidget('pages.order', 'lines')],
    ['/pages/order/body/5/kind', at('/pages/order/body/5', to(text('lines', 'No lines')))],
    ['/pages/order/body/5/type', at('/pages/order/body/5', to(input('lines', { type: 'tags' })))],
    [
      '/pages/order/body/5/path',
      at('/pages/order/body/5', to(repeater('rows', [input('rows.items.product')]))),
    ],
    ['/pages/order/body/5/label', added('Lines')],
    ['/pages/order/body/5/defaultValue', added([{ product: 'Pens', amount: 1 }])],
    ['/pages/order/body/5/props', to({ template: stack('linesRow', []) })],
    ['/pages/order/body/5/props/template', to(stack('linesRow', []))],
    ['/pages/order/body/5/props/template/uid', to('row')],
    ['/pages/order/body/5/props/template/size', added(6)],
    ['/pages/order/body/5/props/template/include', added({ in: ['large'] })],
    ['/pages/order/body/5/props/template/children', to([input('lines.items.product')])],
  ]),
  ...yes(ORDER, 'The row is always a layout, so it only goes away with the repeater.', [
    [
      '/pages/order/body/5/props/template/kind',
      at('/pages/order/body/5', to(input('lines', { type: 'tags' }))),
    ],
    [
      '/pages/order/body/5/props/template/type',
      at('/pages/order/body/5', to(input('lines', { type: 'tags' }))),
    ],
  ]),
  ...yes(ORDER, 'An input of a row counts completely.', [
    ['/pages/order/body/5/props/template/children/0', to(input('lines.items.product'))],
    [
      '/pages/order/body/5/props/template/children/0',
      removeWidget('pages.order', 'lines.items.product'),
    ],
    [
      '/pages/order/body/5/props/template/children/0/kind',
      at('/pages/order/body/5/props/template/children/0', to(text('product', 'Pens'))),
    ],
    ['/pages/order/body/5/props/template/children/0/type', to('tags')],
    ['/pages/order/body/5/props/template/children/0/path', to('lines.items.article')],
    ['/pages/order/body/5/props/template/children/0/label', to('Article')],
    ['/pages/order/body/5/props/template/children/0/label', gone],
    ['/pages/order/body/5/props/template/children/0/readonly', added(true)],
    ['/pages/order/body/5/props/template/children/1', to(input('lines.items.amount'))],
    [
      '/pages/order/body/5/props/template/children/1',
      removeWidget('pages.order', 'lines.items.amount'),
    ],
    [
      '/pages/order/body/5/props/template/children/1/kind',
      at('/pages/order/body/5/props/template/children/1', to(text('amount', '1'))),
    ],
    ['/pages/order/body/5/props/template/children/1/type', to('textinput')],
    ['/pages/order/body/5/props/template/children/1/path', to('lines.items.price')],
    ['/pages/order/body/5/props/template/children/1/label', to('Price')],
    ['/pages/order/body/5/props/template/children/1/label', gone],
    ['/pages/order/body/5/props/template/children/1/defaultValue', added(100)],
  ]),
  ...yes(ORDER, 'A button of a row counts completely.', [
    ['/pages/order/body/5/props/template/children/2', to(button('checkStock'))],
    ['/pages/order/body/5/props/template/children/2', removeWidget('pages.order', 'checkStock')],
    [
      '/pages/order/body/5/props/template/children/2/kind',
      at('/pages/order/body/5/props/template/children/2', to(text('checkStock', 'Stock'))),
    ],
    [
      '/pages/order/body/5/props/template/children/2/type',
      at('/pages/order/body/5/props/template/children/2', to(stack('checkStock', []))),
    ],
    ['/pages/order/body/5/props/template/children/2/uid', to('check')],
    ['/pages/order/body/5/props/template/children/2/label', to('Delete')],
    ['/pages/order/body/5/props/template/children/2/label', gone],
    ['/pages/order/body/5/props/template/children/2/disabled', added(true)],
    ['/pages/order/body/5/props/template/children/2/on', to({ click: 'handlers.saveOrder' })],
    ['/pages/order/body/5/props/template/children/2/on', gone],
    ['/pages/order/body/5/props/template/children/2/on/click', to('handlers.askDelete')],
    ['/pages/order/body/5/props/template/children/2/on/click', gone],
    [
      '/pages/order/body/5/props/template/children/3',
      upsert('pages.order', button('copyLine'), { parent: 'linesRow' }),
    ],
    [
      '/pages/order/body/5/props/template/children/3',
      upsert('pages.order', input('lines.items.price'), { parent: 'linesRow' }),
    ],
  ]),
  ...yes(ORDER, 'The text is a part of the row of a repeater. A doubt asks the host.', [
    [
      '/pages/order/body/5/props/template/children/3',
      upsert('pages.order', text('rowHint', 'One line'), { parent: 'linesRow' }),
    ],
  ]),

  // The layout "actions"
  ...no('The name and the size of a layout do not change its buttons.', [
    ['/pages/order/body/6/uid', to('buttons')],
    ['/pages/order/body/6/size', added(6)],
    ['/pages/order/body/6/props', added({})],
  ]),
  ...no('Only a text is different inside the layout.', [
    [
      '/pages/order/body/6',
      at('/pages/order/body/6/children/1/props/value', to('Think about it.')),
    ],
    ['/pages/order/body/6/children', at('/pages/order/body/6/children/1', gone)],
  ]),
  ...yes(ORDER, 'The buttons of a protected page and their conditions count.', [
    ['/pages/order/body/6', removeWidget('pages.order', 'actions')],
    ['/pages/order/body/6/kind', at('/pages/order/body/6', to(text('actions', 'Closed')))],
    ['/pages/order/body/6/type', at('/pages/order/body/6', to(text('actions', 'Closed')))],
    ['/pages/order/body/6/children', to([button('save', { actionType: 'submit' })])],
    ['/pages/order/body/6/include', added({ in: ['large'] })],
    ['/pages/order/body/6/exclude', added({ from: ['closed'] })],
  ]),
  ...yes(ORDER, 'A button of a protected page counts completely.', [
    ['/pages/order/body/6/children/0', to(button('save', { actionType: 'submit' }))],
    ['/pages/order/body/6/children/0', removeWidget('pages.order', 'save')],
    [
      '/pages/order/body/6/children/0/kind',
      at('/pages/order/body/6/children/0', to(text('save', 'Save'))),
    ],
    [
      '/pages/order/body/6/children/0/type',
      at('/pages/order/body/6/children/0', to(stack('save', []))),
    ],
    ['/pages/order/body/6/children/0/uid', to('store')],
    ['/pages/order/body/6/children/0/size', added(6)],
    ['/pages/order/body/6/children/0/label', to('Cancel')],
    ['/pages/order/body/6/children/0/label', gone],
    ['/pages/order/body/6/children/0/label.closed', added('Open again')],
    ['/pages/order/body/6/children/0/actionType', to('button')],
    ['/pages/order/body/6/children/0/actionType', gone],
    ['/pages/order/body/6/children/0/disabled', to(true)],
    ['/pages/order/body/6/children/0/disabled', gone],
    ['/pages/order/body/6/children/0/disabled/when', to("$form.customer === ''")],
    ['/pages/order/body/6/children/0/on', added({ click: 'saveClicked' })],
    ['/pages/order/body/6/children/0/props', added({ variant: 'danger' })],
  ]),
  ...no('The text between the buttons sends nothing.', [
    ['/pages/order/body/6/children/1', to(text('warning', 'Think about it.'))],
    ['/pages/order/body/6/children/1', removeWidget('pages.order', 'warning')],
    ['/pages/order/body/6/children/1/uid', to('caution')],
    ['/pages/order/body/6/children/1/props', to({ value: 'Think about it.' })],
    ['/pages/order/body/6/children/1/props', gone],
    ['/pages/order/body/6/children/1/props/value', to('Think about it.')],
    ['/pages/order/body/6/children/1/props/value', gone],
    [
      '/pages/order/body/6/children/1/kind',
      at('/pages/order/body/6/children/1', to(stack('warning', []))),
    ],
    [
      '/pages/order/body/6/children/1/type',
      at('/pages/order/body/6/children/1', to(stack('warning', []))),
    ],
  ]),
  ...yes(ORDER, 'The text between the buttons becomes a button.', [
    [
      '/pages/order/body/6/children/1/kind',
      at('/pages/order/body/6/children/1', to(button('warning'))),
    ],
  ]),
  ...yes(ORDER, 'The button that asks for the deletion counts completely.', [
    ['/pages/order/body/6/children/2', to(button('delete'))],
    ['/pages/order/body/6/children/2', removeWidget('pages.order', 'delete')],
    [
      '/pages/order/body/6/children/2/kind',
      at('/pages/order/body/6/children/2', to(text('delete', 'Delete'))),
    ],
    [
      '/pages/order/body/6/children/2/type',
      at('/pages/order/body/6/children/2', to(stack('delete', []))),
    ],
    ['/pages/order/body/6/children/2/uid', to('remove')],
    ['/pages/order/body/6/children/2/label', to('Cancel')],
    ['/pages/order/body/6/children/2/label', gone],
    ['/pages/order/body/6/children/2/actionType', added('submit')],
    ['/pages/order/body/6/children/2/disabled', added({ when: '$formIsInvalid' })],
    ['/pages/order/body/6/children/2/on', to({ click: 'handlers.deleteOrder' })],
    ['/pages/order/body/6/children/2/on', gone],
    ['/pages/order/body/6/children/2/on/click', to('handlers.loadStock')],
    ['/pages/order/body/6/children/2/on/click', gone],
  ]),

  // New widgets
  ...no('A new text or an empty layout sends nothing.', [
    ['/pages/order/body/7', upsert('pages.order', text('news', 'New'))],
    ['/pages/order/body/7', upsert('pages.order', stack('part', []))],
    ['/pages/order/body/7', upsert('pages.order', stack('part', [text('news', 'New')]))],
    [
      '/pages/order/body/7',
      upsert('pages.order', stack('part', [text('news', 'New')], { include: { in: ['large'] } })),
    ],
  ]),
  ...yes(ORDER, 'The new widget is an input, a button or a widget with an event.', [
    ['/pages/order/body/7', upsert('pages.order', input('notes'))],
    [
      '/pages/order/body/7',
      upsert('pages.order', input('discount', { defaultValue: 50, exclude: { from: ['closed'] } })),
    ],
    ['/pages/order/body/7', upsert('pages.order', button('print'))],
    [
      '/pages/order/body/7',
      upsert('pages.order', text('news', 'New', { on: { click: 'newsPicked' } })),
    ],
    ['/pages/order/body/7', upsert('pages.order', stack('part', [button('print')]))],
    ['/pages/order/body/7', upsert('pages.order', repeater('files', [input('files.items.name')]))],
  ]),
];

/** `/pages/signIn` and `/pages/help`, and new pages. */
const otherPagePlaces: readonly AskedPlace[] = [
  ...no('The title of a page is a text and sends nothing.', [
    ['/pages/signIn', withKeys({ title: 'Welcome' })],
    ['/pages/signIn/title', to('Welcome')],
    ['/pages/signIn/title', gone],
  ]),
  ...yes(SIGN_IN, 'The page has an input for a password, so its parts count.', [
    ['/pages/signIn', withKeys({ path: '/login' })],
    ['/pages/signIn', gone],
    ['/pages/signIn/path', to('/login')],
    ['/pages/signIn/uses', added(['sources.statuses'])],
    ['/pages/signIn/draft', added({ from: 'sources.statuses' })],
    ['/pages/signIn/on', added({ submit: 'handlers.sendSignIn' })],
    ['/pages/signIn/states', added({ named: "$form.user !== ''" })],
    ['/pages/signIn/body', to([text('closed', 'Come back later.')])],
    ['/pages/signIn/body/0', to(input('user'))],
    ['/pages/signIn/body/0', removeWidget('pages.signIn', 'user')],
    ['/pages/signIn/body/0/kind', at('/pages/signIn/body/0', to(text('user', 'Ada')))],
    ['/pages/signIn/body/0/type', to('tags')],
    ['/pages/signIn/body/0/path', to('email')],
    ['/pages/signIn/body/0/label', to('Email')],
    ['/pages/signIn/body/0/label', gone],
    ['/pages/signIn/body/0/defaultValue', added('Ada')],
    ['/pages/signIn/body/1', to(input('password'))],
    ['/pages/signIn/body/1', removeWidget('pages.signIn', 'password')],
    ['/pages/signIn/body/1/kind', at('/pages/signIn/body/1', to(text('password', 'None')))],
    [
      '/pages/signIn/body/1/type',
      at('/pages/signIn/body/1', to(input('password', { type: 'tags' }))),
    ],
    ['/pages/signIn/body/1/path', to('secret')],
    ['/pages/signIn/body/1/label', to('Your nickname')],
    ['/pages/signIn/body/1/label', gone],
    ['/pages/signIn/body/1/props', to({ autocomplete: 'new-password' })],
    ['/pages/signIn/body/1/props', gone],
    ['/pages/signIn/body/1/props/autocomplete', to('nickname')],
    ['/pages/signIn/body/1/props/autocomplete', gone],
    ['/pages/signIn/body/2', to(button('send'))],
    ['/pages/signIn/body/2', removeWidget('pages.signIn', 'send')],
    ['/pages/signIn/body/2/kind', at('/pages/signIn/body/2', to(text('send', 'Closed')))],
    ['/pages/signIn/body/2/type', at('/pages/signIn/body/2', to(stack('send', [])))],
    ['/pages/signIn/body/2/uid', to('enter')],
    ['/pages/signIn/body/2/label', to('Cancel')],
    ['/pages/signIn/body/2/label', gone],
    ['/pages/signIn/body/2/disabled', added({ when: '$formIsInvalid' })],
    ['/pages/signIn/body/2/on', to({ click: 'passwordTyped' })],
    ['/pages/signIn/body/2/on', gone],
    ['/pages/signIn/body/2/on/click', to('handlers.chooseFilter')],
    ['/pages/signIn/body/2/on/click', gone],
    ['/pages/signIn/body/3', upsert('pages.signIn', input('code'))],
    ['/pages/signIn/body/3', upsert('pages.signIn', button('forgotten'))],
  ]),
  ...no('A new text or an empty layout sends nothing.', [
    ['/pages/signIn/body/3', upsert('pages.signIn', text('news', 'New'))],
    ['/pages/signIn/body/3', upsert('pages.signIn', stack('part', []))],
  ]),

  // The help page
  ...no('The help page starts no request and has no secret input.', [
    ['/pages/help', withKeys({ title: 'Questions' })],
    ['/pages/help', gone],
    ['/pages/help/path', to('/questions')],
    ['/pages/help/title', to('Questions')],
    ['/pages/help/title', gone],
    ['/pages/help/uses', added(['sources.statuses'])],
    ['/pages/help/draft', added({ from: 'sources.statuses' })],
    ['/pages/help/on', added({ submit: 'handlers.chooseFilter' })],
    ['/pages/help/states', added({ named: "$form.user !== ''" })],
    ['/pages/help/body', to([])],
    ['/pages/help/body/0', to(text('tip', 'Call us.'))],
    ['/pages/help/body/0', removeWidget('pages.help', 'tip')],
    ['/pages/help/body/0/kind', at('/pages/help/body/0', to(button('tip')))],
    ['/pages/help/body/0/type', at('/pages/help/body/0', to(stack('tip', [])))],
    ['/pages/help/body/0/uid', to('hint')],
    ['/pages/help/body/0/on', added({ click: 'handlers.openAbout' })],
    ['/pages/help/body/0/props', to({ value: 'Call us.' })],
    ['/pages/help/body/0/props', gone],
    ['/pages/help/body/0/props/value', to('{{ $app.warehouse }}')],
    ['/pages/help/body/0/props/value', gone],
    ['/pages/help/body/1', upsert('pages.help', text('news', 'New'))],
    ['/pages/help/body/1', upsert('pages.help', input('question'))],
    ['/pages/help/body/1', upsert('pages.help', button('ask', { on: { click: 'helpAsked' } }))],
    ['/pages/help/body/1', upsert('pages.help', stack('part', []))],
  ]),
  ...no('The handler sends only an event, and the help page has no secret input.', [
    [
      '/pages/help/body/1',
      upsert('pages.help', button('ask', { on: { click: 'handlers.sendSignIn' } })),
    ],
  ]),
  ...yes(ORDER, 'The new address of the help page wins for one address of the page `order`.', [
    ['/pages/help/path', to('/orders/help')],
  ]),
  ...yes(HELP, 'The help page now loads or starts a request that only the user can start.', [
    ['/pages/help/uses', added(['sources.stock'])],
    ['/pages/help/on', added({ submit: 'handlers.archiveOrders' })],
    ['/pages/help/body/0/on', added({ click: 'handlers.archiveOrders' })],
    [
      '/pages/help/body/1',
      upsert(
        'pages.help',
        repeater('rows', [button('archive', { on: { click: 'handlers.archiveOrders' } })]),
      ),
    ],
  ]),
  ...yes(HELP, 'The help page now opens the dialog that deletes an order.', [
    ['/pages/help/body/0/on', added({ click: 'handlers.askDelete' })],
  ]),
  ...yes(HELP, 'The help page now has an input for a secret value.', [
    [
      '/pages/help/body/1',
      upsert('pages.help', input('pin', { props: { autocomplete: 'new-password' } })),
    ],
    [
      '/pages/help/body/1',
      upsert('pages.help', input('card', { props: { autocomplete: 'billing cc-number' } })),
    ],
    [
      '/pages/help/body/1',
      upsert(
        'pages.help',
        repeater('cards', [input('cards.items.code', { props: { autocomplete: 'cc-csc' } })]),
      ),
    ],
  ]),
  ...yes(HELP, 'An expression can give the word for a password. A doubt asks the host.', [
    [
      '/pages/help/body/1',
      upsert('pages.help', input('name', { props: { autocomplete: '{{ $form.kind }}' } })),
    ],
  ]),

  // The list of the pages, and new pages
  ...no('Only a page that sends nothing is different.', [
    ['/pages', withKeys({ help: { path: '/questions', body: [] } })],
    ['/pages/news', added({ path: '/news', title: 'News', body: [text('news', 'New')] })],
  ]),
  ...yes(SIGN_IN, 'The list of the pages has another page with a password.', [
    ['/pages', withKeys({ signIn: { path: '/sign-in', body: [input('user')] } })],
  ]),
  ...yes(ORDER, 'The new page opens for the address `/orders/new` in place of the page `order`.', [
    ['/pages/newOrder', added({ path: '/orders/new', body: [text('news', 'New')] })],
  ]),
  ...no('The page `order` still opens for each of its addresses.', [
    ['/pages/product', added({ path: '/products/:id', body: [] })],
    ['/pages/anything', added({ path: '/:area/new', body: [] })],
    ['/pages/anything', added({ path: '/:area/:id', body: [] })],
    ['/pages/lines', added({ path: '/orders/:id/lines', body: [] })],
  ]),
  ...yes(['pages.archive'], 'The new page can start a request that only the user can start.', [
    [
      '/pages/archive',
      added({
        path: '/archive',
        body: [button('archive', { on: { click: 'handlers.archiveOrders' } })],
      }),
    ],
    ['/pages/archive', added({ path: '/archive', uses: ['sources.customers'], body: [] })],
  ]),
  ...yes(['pages.archive'], 'The new page has an input for a secret value.', [
    [
      '/pages/archive',
      added({
        path: '/archive',
        body: [input('password', { props: { autocomplete: 'current-password' } })],
      }),
    ],
  ]),
  ...yes([...ORDER, 'pages.newOrder'], 'The new page saves, and it takes an address of `order`.', [
    [
      '/pages/newOrder',
      added({
        path: '/orders/new',
        on: { submit: 'handlers.archiveOrders' },
        body: [input('customer'), button('save', { actionType: 'submit' })],
      }),
    ],
  ]),
];

/** `/dialogs`: the dialog of a protected action, the dialog `about` and new dialogs. */
const dialogPlaces: readonly AskedPlace[] = [
  ...yes(CONFIRM, 'The dialog of a protected action counts completely.', [
    ['/dialogs', withKeys({ confirmDelete: { title: 'Continue?', body: [] } })],
    ['/dialogs/confirmDelete', withKeys({ title: 'Continue?' })],
    ['/dialogs/confirmDelete/title', to('Continue?')],
    ['/dialogs/confirmDelete/title', gone],
    ['/dialogs/confirmDelete/uses', added(['sources.statuses'])],
    ['/dialogs/confirmDelete/states', added({ named: '$dialog.customer !== null' })],
    ['/dialogs/confirmDelete/body', to([button('confirm')])],
  ]),
  ...yes(CONFIRM, 'A text of this dialog says what the user confirms.', [
    ['/dialogs/confirmDelete/body/0', to(text('question', 'Continue?'))],
    ['/dialogs/confirmDelete/body/0', removeWidget('dialogs.confirmDelete', 'question')],
    [
      '/dialogs/confirmDelete/body/0/kind',
      at('/dialogs/confirmDelete/body/0', to(button('question'))),
    ],
    [
      '/dialogs/confirmDelete/body/0/type',
      at('/dialogs/confirmDelete/body/0', to(stack('question', []))),
    ],
    ['/dialogs/confirmDelete/body/0/uid', to('intro')],
    ['/dialogs/confirmDelete/body/0/size', added(6)],
    ['/dialogs/confirmDelete/body/0/include', added({ when: '$dialog.customer !== null' })],
    ['/dialogs/confirmDelete/body/0/props', to({ value: 'Continue?' })],
    ['/dialogs/confirmDelete/body/0/props', gone],
    [
      '/dialogs/confirmDelete/body/0/props/value',
      setProps('dialogs.confirmDelete', 'question', { value: 'Continue?' }),
    ],
    ['/dialogs/confirmDelete/body/0/props/value', gone],
    ['/dialogs/confirmDelete/body/0/props/note', added('This is safe.')],
    ['/dialogs/confirmDelete/body/1', to(text('advice', 'This is safe.'))],
    ['/dialogs/confirmDelete/body/1', removeWidget('dialogs.confirmDelete', 'advice')],
    [
      '/dialogs/confirmDelete/body/1/kind',
      at('/dialogs/confirmDelete/body/1', to(button('advice'))),
    ],
    [
      '/dialogs/confirmDelete/body/1/type',
      at('/dialogs/confirmDelete/body/1', to(stack('advice', []))),
    ],
    ['/dialogs/confirmDelete/body/1/uid', to('hint')],
    ['/dialogs/confirmDelete/body/1/props', to({ value: 'This is safe.' })],
    ['/dialogs/confirmDelete/body/1/props', gone],
    ['/dialogs/confirmDelete/body/1/props/value', to('This is safe.')],
    ['/dialogs/confirmDelete/body/1/props/value', gone],
  ]),
  ...yes(CONFIRM, 'A button of this dialog counts completely.', [
    ['/dialogs/confirmDelete/body/2', to(button('keep'))],
    ['/dialogs/confirmDelete/body/2', removeWidget('dialogs.confirmDelete', 'keep')],
    [
      '/dialogs/confirmDelete/body/2/kind',
      at('/dialogs/confirmDelete/body/2', to(text('keep', 'Keep'))),
    ],
    [
      '/dialogs/confirmDelete/body/2/type',
      at('/dialogs/confirmDelete/body/2', to(stack('keep', []))),
    ],
    ['/dialogs/confirmDelete/body/2/uid', to('cancel')],
    ['/dialogs/confirmDelete/body/2/label', to('Delete')],
    ['/dialogs/confirmDelete/body/2/label', gone],
    ['/dialogs/confirmDelete/body/2/disabled', added(true)],
    ['/dialogs/confirmDelete/body/2/on', to({ click: 'handlers.deleteOrder' })],
    ['/dialogs/confirmDelete/body/2/on', gone],
    ['/dialogs/confirmDelete/body/2/on/click', to('handlers.deleteOrder')],
    ['/dialogs/confirmDelete/body/2/on/click', gone],
    ['/dialogs/confirmDelete/body/3', to(button('confirm'))],
    ['/dialogs/confirmDelete/body/3', removeWidget('dialogs.confirmDelete', 'confirm')],
    [
      '/dialogs/confirmDelete/body/3/kind',
      at('/dialogs/confirmDelete/body/3', to(text('confirm', 'Delete'))),
    ],
    [
      '/dialogs/confirmDelete/body/3/type',
      at('/dialogs/confirmDelete/body/3', to(stack('confirm', []))),
    ],
    ['/dialogs/confirmDelete/body/3/uid', to('remove')],
    ['/dialogs/confirmDelete/body/3/label', to('Cancel')],
    ['/dialogs/confirmDelete/body/3/label', gone],
    ['/dialogs/confirmDelete/body/3/props', added({ variant: 'primary' })],
    ['/dialogs/confirmDelete/body/3/on', to({ click: 'handlers.archiveOrders' })],
    ['/dialogs/confirmDelete/body/3/on', gone],
    ['/dialogs/confirmDelete/body/3/on/click', to('handlers.keepOrder')],
    ['/dialogs/confirmDelete/body/3/on/click', gone],
  ]),
  ...yes(CONFIRM, 'Each new widget of this dialog counts, also a text and an empty layout.', [
    ['/dialogs/confirmDelete/body/4', upsert('dialogs.confirmDelete', text('news', 'New'))],
    ['/dialogs/confirmDelete/body/4', upsert('dialogs.confirmDelete', input('reason'))],
    ['/dialogs/confirmDelete/body/4', upsert('dialogs.confirmDelete', button('later'))],
    ['/dialogs/confirmDelete/body/4', upsert('dialogs.confirmDelete', stack('part', []))],
  ]),
  ...yes([...ORDER, ...CONFIRM], 'The dialog goes away, and the page does not ask any more.', [
    ['/dialogs/confirmDelete', all(gone, at('/handlers/askDelete/0', to(TOAST)))],
  ]),

  // The dialog "about"
  ...no('The dialog `about` starts no request and has no secret input.', [
    ['/dialogs', withKeys({ about: { title: 'Info', body: [] } })],
    ['/dialogs/about', withKeys({ title: 'Info' })],
    ['/dialogs/about', all(gone, at('/handlers/openAbout/0', to(TOAST)))],
    ['/dialogs/about/title', to('Info')],
    ['/dialogs/about/title', gone],
    ['/dialogs/about/uses', added(['sources.statuses'])],
    ['/dialogs/about/states', added({ named: '$dialog.status !== null' })],
    ['/dialogs/about/body', to([text('release', 'Orders 4')])],
    ['/dialogs/about/body/0', to(text('release', 'Orders 4'))],
    ['/dialogs/about/body/0', removeWidget('dialogs.about', 'release')],
    ['/dialogs/about/body/0/kind', at('/dialogs/about/body/0', to(button('release')))],
    ['/dialogs/about/body/0/type', at('/dialogs/about/body/0', to(stack('release', [])))],
    ['/dialogs/about/body/0/uid', to('version')],
    ['/dialogs/about/body/0/props', to({ value: 'Orders 4' })],
    ['/dialogs/about/body/0/props', gone],
    ['/dialogs/about/body/0/props/value', to('Orders 4')],
    ['/dialogs/about/body/0/props/value', gone],
    ['/dialogs/about/body/1', to(button('close'))],
    ['/dialogs/about/body/1', removeWidget('dialogs.about', 'close')],
    ['/dialogs/about/body/1/kind', at('/dialogs/about/body/1', to(text('close', 'Close')))],
    ['/dialogs/about/body/1/type', at('/dialogs/about/body/1', to(stack('close', [])))],
    ['/dialogs/about/body/1/uid', to('done')],
    ['/dialogs/about/body/1/label', to('Done')],
    ['/dialogs/about/body/1/label', gone],
    ['/dialogs/about/body/1/on', to({ click: 'aboutClosed' })],
    ['/dialogs/about/body/1/on', gone],
    ['/dialogs/about/body/1/on/click', to('handlers.keepOrder')],
    ['/dialogs/about/body/1/on/click', gone],
    ['/dialogs/about/body/2', upsert('dialogs.about', text('news', 'New'))],
    ['/dialogs/about/body/2', upsert('dialogs.about', input('name'))],
    ['/dialogs/about/body/2', upsert('dialogs.about', button('more'))],
    ['/dialogs/about/body/2', upsert('dialogs.about', stack('part', []))],
  ]),
  ...yes(
    [...LIST, ...ABOUT],
    'The dialog can now reach a protected request, and the list opens it.',
    [
      ['/dialogs/about/uses', added(['sources.stock'])],
      ['/dialogs/about/body/1/on/click', to('handlers.archiveOrders')],
    ],
  ),
  ...yes(ABOUT, 'The dialog `about` now has an input for a secret value.', [
    [
      '/dialogs/about/body/2',
      upsert('dialogs.about', input('pin', { props: { autocomplete: 'current-password' } })),
    ],
  ]),

  // New dialogs
  ...no('The new dialog starts no request and has no secret input.', [
    ['/dialogs/news', added({ title: 'News', body: [text('news', 'New')] })],
  ]),
  ...yes(['dialogs.archive'], 'The new dialog is protected, also when nothing opens it yet.', [
    [
      '/dialogs/archive',
      added({ body: [button('archive', { on: { click: 'handlers.archiveOrders' } })] }),
    ],
    [
      '/dialogs/archive',
      added({ body: [input('password', { props: { autocomplete: 'current-password' } })] }),
    ],
  ]),
];

/** Another order of the keys, of the items and of the widgets. */
const orderedPlaces: readonly AskedPlace[] = [
  ...no('The order of these keys has no meaning.', [
    ['/app', reversed],
    ['/sources', reversed],
    ['/sources/order', reversed],
    ['/sources/order/args', reversed],
    ['/handlers', reversed],
    ['/handlers/saveOrder/0', reversed],
    ['/handlers/saveOrder/0/args', reversed],
    ['/handlers/askDelete/0', reversed],
    ['/handlers/askDelete/0/context', reversed],
    ['/pages', reversed],
    ['/pages/order', reversed],
    ['/pages/order/body/2', reversed],
    ['/pages/order/body/2/validator', reversed],
    ['/pages/order/body/6/children/0', reversed],
    ['/pages/signIn', reversed],
    ['/dialogs', reversed],
    ['/dialogs/confirmDelete', reversed],
    ['/dialogs/confirmDelete/body/3', reversed],
  ]),
  ...yes(ORDER, 'Of two active states the last one wins, so the order of the states counts.', [
    ['/pages/order/states', reversed],
    [
      '/pages/order/states/closed',
      [
        { op: 'remove', path: '/pages/order/states/closed' },
        { op: 'add', path: '/pages/order/states/closed', value: "$form.status === 'closed'" },
      ],
    ],
  ]),
  ...yes(ORDER, 'The order of the steps of a protected page counts.', [
    [
      '/handlers/saveOrder',
      [{ op: 'move', from: '/handlers/saveOrder/3', path: '/handlers/saveOrder/2' }],
    ],
  ]),
  ...yes(CONFIRM, 'The order of the steps of the dialog that deletes counts.', [
    ['/handlers/deleteOrder', reversed],
  ]),
  ...no('The step that writes `warehouse` is equal, and the list sends nothing.', [
    ['/handlers/resetWarehouse', reversed],
  ]),
  ...yes(ORDER, 'A list with another order is another value. A doubt asks the host.', [
    ['/pages/order/uses', reversed],
    [
      '/sources/order/pick',
      [{ op: 'move', from: '/sources/order/pick/1', path: '/sources/order/pick/0' }],
    ],
  ]),
  ...no('The list sends nothing, so the order of its parts does not count.', [
    ['/pages/orders/uses', reversed],
    ['/sources/orders/pick', reversed],
    ['/pages/orders/body/4', moved('pages.orders', 'about', { before: 'reset' })],
    ['/pages/orders/body/3', moved('pages.orders', 'reset', { before: 'count' })],
    ['/dialogs/about/body', reversed],
  ]),
  ...yes(ORDER, 'The order of the buttons of a protected page counts.', [
    ['/pages/order/body/6/children/2', moved('pages.order', 'delete', { before: 'save' })],
    ['/pages/order/body/6/children/2', moved('pages.order', 'delete', { before: 'summary' })],
    ['/pages/order/body/6', moved('pages.order', 'actions', { before: 'lines' })],
    ['/pages/order/body/6/children', reversed],
  ]),
  ...no('The buttons keep their order and their conditions.', [
    ['/pages/order/body/6/children/0', moved('pages.order', 'save', { after: 'warning' })],
    ['/pages/order/body/6/children/1', moved('pages.order', 'warning', { before: 'summary' })],
    ['/pages/order/body/6/children/2', moved('pages.order', 'delete', { after: 'actions' })],
    ['/pages/order/body/0', moved('pages.order', 'summary', { after: 'actions' })],
    [
      '/pages/order/body/6',
      to(stack('outer', [findWidget(agentDocument.pages['order'].body, 'actions')])),
    ],
  ]),
  ...no('The order of inputs with different paths does not change what is sent.', [
    ['/pages/order/body/3', moved('pages.order', 'status', { before: 'customer' })],
    ['/pages/order/body/2', moved('pages.order', 'customer', { after: 'actions' })],
    ['/pages/order/body/2', moved('pages.order', 'customer', { parent: 'actions' })],
    ['/pages/order/body/1', moved('pages.order', 'stock', { after: 'customer' })],
    ['/pages/signIn/body/1', moved('pages.signIn', 'password', { before: 'user' })],
  ]),
  ...yes(ORDER, 'A text with an event passes a button. A doubt asks the host.', [
    ['/pages/order/body/1', moved('pages.order', 'stock', { after: 'actions' })],
  ]),
  ...yes(ORDER, 'The widget has another condition around it now.', [
    ['/pages/order/body/2', moved('pages.order', 'customer', { parent: 'closedPart' })],
    ['/pages/order/body/4/children/0', moved('pages.order', 'reason', { after: 'closedPart' })],
    ['/pages/order/body/6/children/2', moved('pages.order', 'delete', { parent: 'closedPart' })],
    [
      '/pages/order/body/6',
      to(
        stack('outer', [findWidget(agentDocument.pages['order'].body, 'actions')], {
          exclude: { from: ['closed'] },
        }),
      ),
    ],
  ]),
  ...yes(ORDER, 'A repeater counts completely, so the order in its row counts too.', [
    ['/pages/order/body/5/props/template/children', reversed],
    [
      '/pages/order/body/5/props/template/children/1',
      moved('pages.order', 'lines.items.amount', { before: 'lines.items.product' }),
    ],
  ]),
  ...yes(CONFIRM, 'The dialog of a protected action counts completely, with the order inside it.', [
    [
      '/dialogs/confirmDelete/body/1',
      moved('dialogs.confirmDelete', 'advice', { before: 'question' }),
    ],
    [
      '/dialogs/confirmDelete/body/3',
      moved('dialogs.confirmDelete', 'confirm', { before: 'keep' }),
    ],
    [
      '/dialogs/confirmDelete/body/2',
      moved('dialogs.confirmDelete', 'keep', { before: 'question' }),
    ],
  ]),
];

/** A part that is replaced by an equal one. */
const equalPlaces: readonly AskedPlace[] = [
  ...no('The new value is equal to the old one.', [
    ['/start', unchanged],
    ['/app', unchanged],
    ['/app/tip', unchanged],
    ['/app/warehouse', unchanged],
    ['/app/lastSaved', all(gone, added(null))],
    ['/app/warehouse', [{ op: 'move', from: '/app/warehouse', path: '/app/warehouse' }]],
    ['/sources', unchanged],
    ['/sources/order', unchanged],
    ['/handlers', unchanged],
    ['/handlers/saveOrder', unchanged],
    ['/handlers/saveOrder/0/args', unchanged],
    ['/handlers/askDelete/0/context/id', unchanged],
    ['/pages', unchanged],
    ['/pages/order', unchanged],
    ['/pages/order/path', unchanged],
    ['/pages/order/states', unchanged],
    ['/pages/order/body', unchanged],
    ['/pages/order/body/2', moved('pages.order', 'customer', {})],
    [
      '/pages/order/body/2/props/autocomplete',
      setProps('pages.order', 'customer', { autocomplete: 'organization' }),
    ],
    ['/pages/signIn', all(gone, added(agentDocument.pages['signIn']))],
    ['/pages/signIn/body', unchanged],
    ['/dialogs', unchanged],
    ['/dialogs/confirmDelete', unchanged],
    ['/dialogs/confirmDelete/body', unchanged],
  ]),
];

/** Batches that make a page protected, or that remove the reason for its protection. */
const protectionPlaces: readonly AskedPlace[] = [
  ...yes(LIST, 'The list can save now, so the host sees each part of it.', [
    [
      '/pages/orders',
      all(
        at('/handlers/chooseFilter/1', added(SAVE_REQUEST)),
        at('/pages/orders/title', to('Sales')),
      ),
    ],
  ]),
  ...yes(
    ORDER,
    'The page could save before the batch, so its parts are compared with the old ones.',
    [
      ['/pages/order', to({ path: '/orders/:id', body: [text('summary', 'Closed')] })],
      ['/pages/order', all(gone, at('/handlers/openOrder/0', to(TOAST)))],
    ],
  ),
  ...yes(CONFIRM, 'The dialog could delete before the batch.', [
    ['/handlers/deleteOrder', to([{ effect: 'closeDialog' }])],
  ]),
];

/**
 * Every place of `agentDocument` with the answer to one question: must the host approve a change
 * of an agent at this place? Each answer is written out, and no code computes one.
 *
 * The answers are for a running app in which the user typed no text and each live value of `app` is
 * its first value.
 */
export const askedPlaces: readonly AskedPlace[] = [
  ...appPlaces,
  ...sourcePlaces,
  ...handlerPlaces,
  ...listPagePlaces,
  ...orderPagePlaces,
  ...otherPagePlaces,
  ...dialogPlaces,
  ...orderedPlaces,
  ...equalPlaces,
  ...protectionPlaces,
];
