import { childPointer } from '../../decode/json-pointer.js';
import type { AppPage } from '../../format/app-document.js';
import type { AppEffectName, HandlerStep } from '../../format/handler-steps.js';
import type { DialogReference } from '../../format/references.js';
import { pathsThatWinAgainst } from '../routes/page-addresses.js';
import { idOfReference } from '../state/app-scope.js';
import {
  type ComparedPart,
  type ComparedParts,
  contentOfSurface,
  inputsOfSurface,
  pointerOfSurface,
  startersOf,
} from './compared-parts.js';
import {
  type DocumentReader,
  everyStep,
  type PlacedStep,
  type SurfaceReference,
} from './document-reader.js';

/**
 * A part of a document that decides a value which a step sends, or if the step runs. The parts and
 * their reads are a graph, and a read can go back to a part before it.
 */
export type DecidingPart = {
  /** The parts of two documents with one key are compared. */
  readonly key: string;
  /** What the comparison compares. A part with none only names other parts. */
  readonly compared?: ComparedPart;
  /** The page or dialog that has the part. */
  readonly surface?: SurfaceReference;
  /** The parts that decide this one. */
  reads(): readonly DecidingPart[];
  /**
   * The sources, and the states of handlers, that only decide which rows a widget of a page lists,
   * or if a button is there. A new live value needs no answer for them: the text and the id of a
   * row come from the server together, so a filter cannot put the id of one row behind the text of
   * another.
   */
  shows?(): readonly DecidingPart[];
};

/** Gives the parts of one document. The same call gives the same object. */
export type DecidingParts = {
  appKey(key: string): DecidingPart;
  source(id: string): DecidingPart;
  /** The complete handler. */
  handler(id: string): DecidingPart;
  /** What decides `$handlers.<id>`: the steps, and who starts them, also on another page. */
  state(id: string): DecidingPart;
  /** What the user sees of a page or a dialog, and what the app puts into its inputs. */
  shown(reference: SurfaceReference): DecidingPart;
  /** What decides one step, without the steps before it. */
  ofStep(step: HandlerStep, handler: string): readonly DecidingPart[];
  /** What decides if a submit starts the handler, because its form can be invalid. */
  formsOfSubmit(handler: string): readonly DecidingPart[];
};

const MESSAGE_EFFECTS: ReadonlySet<AppEffectName> = new Set(['toast', 'emit']);

/** A message can end a run only when an expression of it fails or needs too much work. */
const isFixedMessage = (step: HandlerStep) =>
  MESSAGE_EFFECTS.has(step.effect) &&
  step.when === undefined &&
  !JSON.stringify(step).includes('{{');

/** The names in a widget that read its form. What the inputs allow decides each of them. */
const NAMES_OF_FORM: readonly string[] = ['$form', '$errors', '$formIsInvalid'];

/** The ones that a step `formErrors` can change too. */
const NAMES_OF_ERRORS: readonly string[] = ['$errors', '$formIsInvalid'];

const EFFECTS_THAT_END_A_DIALOG: readonly AppEffectName[] = [
  'closeDialog',
  'openDialog',
  'navigate',
];

type StepSearch = (step: HandlerStep) => boolean;

const hasEffect =
  (effect: AppEffectName): StepSearch =>
  (step) =>
    step.effect === effect;

const pointerOfHandler = (id: string) => childPointer('/handlers', id);

const placeOfDraft = (surface: SurfaceReference) =>
  childPointer(pointerOfSurface(surface), 'draft');

const isDialog = (reference: SurfaceReference): reference is DialogReference =>
  reference.startsWith('dialogs.');

const handlersOfSteps = (placed: readonly PlacedStep[]) => [
  ...new Set(placed.map(({ handler }) => handler)),
];

/**
 * Finds what decides each part of a document. The comparison of two documents and the search for a
 * new live value follow the same reads.
 *
 * @param reader - The document.
 * @returns The parts, the same object at each call.
 * @example
 * // The steps that write `app.city`, what the user presses to start them, and what they read.
 * decidingPartsOf(reader).appKey('city').reads();
 */
export function decidingPartsOf(reader: DocumentReader): DecidingParts {
  return reader.once('the deciding parts', () => createDecidingParts(reader));
}

function createDecidingParts(reader: DocumentReader): DecidingParts {
  const known = new Map<string, DecidingPart>();
  /** Creates each part one time, because each page that shares it asks for it. */
  function partOf(key: string, create: () => Omit<DecidingPart, 'key'>): DecidingPart {
    const knownPart = known.get(key);
    if (knownPart !== undefined) {
      return knownPart;
    }
    const { reads, ...others } = create();
    let found: readonly DecidingPart[] | undefined;
    const part = { key, reads: () => (found ??= reads()), ...others };
    known.set(key, part);
    return part;
  }

  function appKey(key: string): DecidingPart {
    const pointer = childPointer('/app', key);
    return partOf(pointer, () => {
      const { app = {} } = reader.document;
      const steps = reader.stepsThatSet(key);
      return {
        reads: () => runsThatReach(steps),
        compared: {
          value: [Object.hasOwn(app, key) ? app[key] : undefined, steps],
          places: [pointer, ...handlersOfSteps(steps).map(pointerOfHandler)],
        },
      };
    });
  }

  function source(id: string): DecidingPart {
    const pointer = childPointer('/sources', id);
    return partOf(pointer, () => {
      const value = reader.source(id);
      return {
        // Without these steps the source keeps its old data.
        reads: () => [...partsReadIn(value), ...runsThatReach(reader.stepsThatLoad(id))],
        ...(value === undefined ? {} : { compared: { value, places: [pointer] } }),
      };
    });
  }

  function handler(id: string): DecidingPart {
    const pointer = pointerOfHandler(id);
    return partOf(pointer, () => {
      const steps = reader.handler(id);
      const startedBy = reader.surfacesThatStart(id);
      return {
        reads: () => [
          ...partsReadBySteps(steps ?? []),
          // What a page loads itself counts with the page. A dialog has the path and the sources of
          // a page.
          ...startedBy.flatMap((surface) =>
            isDialog(surface)
              ? partsOfPlace(steps, surface)
              : loadsOfOtherPages(surface, reader.sourceIdsIn(steps)),
          ),
        ],
        ...(steps === undefined ? {} : { compared: { value: steps, places: [pointer] } }),
      };
    });
  }

  /** The state of a handler, which an expression can read. */
  function state(id: string): DecidingPart {
    return partOf(`the state of ${pointerOfHandler(id)}`, () => ({
      reads: () => [
        handler(id),
        ...startersIn(id),
        ...partsOfStart(reader.handler(id) ?? [], id),
        // A run with old steps decides the state too.
        ...reader.runs
          .filter((run) => run.handlerId === id && run.handler !== id)
          .map((run) => state(run.handler)),
      ],
    }));
  }

  /**
   * The parts of each step of a handler. Each one also reads the step before it, because the run
   * can end there. With this chain, a handler with many steps that write a key has few reads.
   */
  function partsOfHandler(id: string): ReadonlyMap<HandlerStep, DecidingPart> {
    return reader.once(`the steps of ${pointerOfHandler(id)}`, () => {
      const parts = new Map<HandlerStep, DecidingPart>();
      const addParts = (steps: readonly HandlerStep[], list: string, stepBefore?: DecidingPart) => {
        let last = stepBefore;
        steps
          .filter((step) => !isFixedMessage(step))
          .forEach((step, index) => {
            const before = last === undefined ? [] : [last];
            const { onError = [], ...ownKeys } = step;
            const key = childPointer(list, index);
            last = partOf(key, () => ({
              reads: () => [...ofStep(step, id), ...before],
              compared: { value: ownKeys, places: [pointerOfHandler(id)] },
            }));
            parts.set(step, last);
            addParts(onError, `${key}/onError`, last);
          });
      };
      addParts(reader.handler(id) ?? [], pointerOfHandler(id));
      return parts;
    });
  }

  /** What decides if a run reaches each wanted step of a handler, and what the step does. */
  const until = (isWanted: StepSearch, id: string): DecidingPart[] =>
    [...partsOfHandler(id)].flatMap(([step, part]) => (isWanted(step) ? [part] : []));

  /** What decides if a run reaches one of the steps, with what the user presses to start it. */
  const runsThatReach = (steps: readonly PlacedStep[]): DecidingPart[] => [
    ...steps.flatMap(({ step, handler: id }) => partsOfHandler(id).get(step) ?? []),
    ...handlersOfSteps(steps).flatMap(startersIn),
  ];

  /**
   * What the user presses to start a handler, and what the user reads there. With another text
   * there, the user can start it by mistake.
   */
  function startersIn(id: string): DecidingPart[] {
    return (startersOf(reader).get(id) ?? []).map(({ surface, compared, needsValidForm }) => {
      const changesIt: StepSearch = (step) =>
        step.effect === 'formProp' && compared.widgets?.has(step.uid) === true;
      return isDialog(surface)
        ? shown(surface)
        : visible(`what starts ${pointerOfHandler(id)} in ${surface}`, surface, compared, () => [
            ...handlersWith(changesIt, surface),
            // An input can decide which one of two buttons is there.
            ...partsOfForm(compared.value, surface),
            ...(needsValidForm ? [form(surface)] : []),
          ]);
    });
  }

  /** The inputs of each page whose submit starts the handler. An invalid form starts nothing. */
  const formsOfSubmit = (id: string): DecidingPart[] =>
    (startersOf(reader).get(id) ?? []).flatMap(({ surface, needsValidForm }) =>
      needsValidForm ? [form(surface)] : [],
    );

  /** What the expressions of a widget read of the form around it. */
  const partsOfForm = (value: unknown, surface: SurfaceReference): DecidingPart[] => {
    const isReadHere = (name: string) => reader.readsName(value, name);
    return [
      ...(NAMES_OF_FORM.some(isReadHere) ? [form(surface)] : []),
      ...(NAMES_OF_ERRORS.some(isReadHere) ? handlersWith(hasEffect('formErrors'), surface) : []),
      ...(isReadHere('$item') ? [rowsOf(surface)] : []),
    ];
  };

  /** What expressions read of the page around them: its address, and which sources it loads. */
  function partsOfPlace(
    value: unknown,
    surface: SurfaceReference,
    otherSources: readonly string[] = [],
  ): DecidingPart[] {
    const sources = [...new Set([...reader.sourceIdsIn(value), ...otherSources])];
    const readsRoute = [value, ...sources.map(reader.source)].some((each) =>
      reader.readsName(each, '$route'),
    );
    return [
      ...(sources.length > 0 ? [usesOf(surface, sources)] : []),
      ...(readsRoute ? [addressOf(surface)] : []),
    ];
  }

  /** A part that the user sees. */
  function visible(
    key: string,
    surface: SurfaceReference,
    compared: ComparedPart | undefined,
    more: () => readonly DecidingPart[] = () => [],
  ): DecidingPart {
    const { value, valueForClick } = compared ?? {};
    return partOf(key, () => ({
      reads: () => [
        ...keysReadIn(value),
        ...partsReadIn(valueForClick),
        ...partsOfForm(valueForClick, surface),
        ...partsOfPlace(value, surface),
        ...more(),
      ],
      surface,
      compared,
      shows: () => [...sourcesReadIn(value), ...reader.handlerIdsIn(value).map(state)],
    }));
  }

  function shown(surface: SurfaceReference): DecidingPart {
    return partOf(`what ${surface} shows`, () => ({
      reads: () => [
        visible(surface, surface, contentOfSurface(reader, surface)),
        ...partsThatFill(surface),
        ...textsOfErrors(surface),
      ],
      surface,
      // The steps before it only decide if the text is there.
      shows: () => handlersWith(hasEffect('formErrors'), surface),
    }));
  }

  /** The handlers of a page or a dialog, and the ones with the old steps of its open runs. */
  const handlersAndRunsOf = (surface: SurfaceReference): string[] => {
    const runs = reader.runs.filter((run) => run.surface === surface);
    return [...new Set([...reader.handlersOf(surface), ...runs.map((run) => run.handler)])];
  };

  /** What the texts of a step `formErrors` read. */
  const textsOfErrors = (surface: SurfaceReference): DecidingPart[] =>
    handlersAndRunsOf(surface).flatMap((id) =>
      reader
        .stepsOf(id)
        .flatMap(({ step }) => (step.effect === 'formErrors' ? ofStep(step, id) : [])),
    );

  /** What the app puts into the inputs. In a dialog also what it puts into the texts. */
  const partsThatFill = (surface: SurfaceReference): DecidingPart[] => [
    ...(isDialog(surface) ? [openers(surface)] : []),
    ...handlersWith(hasEffect('formData'), surface),
    ...handlersWith(hasEffect('formProp'), surface),
  ];

  /** The data of an event has what the user typed and what the app put into the inputs before. */
  function form(surface: SurfaceReference): DecidingPart {
    return partOf(`the data of ${surface}`, () => {
      const draft = draftOf(surface);
      const sourceIds = draft === undefined ? [] : [idOfReference(draft.from)];
      return {
        reads: () => [
          visible(`the inputs of ${surface}`, surface, inputsOfSurface(reader, surface)),
          ...partsThatFill(surface),
          ...sourceIds.map(source),
          ...partsOfPlace(undefined, surface, sourceIds),
        ],
        surface,
        compared: { value: draft, places: [placeOfDraft(surface)] },
      };
    });
  }

  function draftOf(surface: SurfaceReference): AppPage['draft'] {
    const part = reader.surface(surface);
    return part !== undefined && 'draft' in part ? part.draft : undefined;
  }

  /**
   * What the user reads in a dialog and presses there decides the result of the step. A dialog that
   * opens another one, or another page, ends with the result `null`.
   */
  function answer(dialog: DialogReference): DecidingPart {
    return partOf(`the answer of ${dialog}`, () => ({
      reads: () => [
        shown(dialog),
        ...EFFECTS_THAT_END_A_DIALOG.flatMap((effect) => handlersWith(hasEffect(effect), dialog)),
      ],
      surface: dialog,
    }));
  }

  /** The steps that open a dialog, with the button for each one. */
  function openers(dialog: DialogReference): DecidingPart {
    return partOf(`the steps that open ${dialog}`, () => {
      const steps = reader.stepsThatOpen(dialog);
      const readsResults = ({ step }: PlacedStep) =>
        reader.readsName(step, '$results') || reader.readsName(step, '$error');
      return {
        reads: () =>
          steps.flatMap((placed) => [
            ...ofStep(placed.step, placed.handler),
            ...startersIn(placed.handler),
            // The results come from the steps before it.
            ...(readsResults(placed) ? until(hasEffect('openDialog'), placed.handler) : []),
          ]),
        surface: dialog,
        compared: { value: steps, places: handlersOfSteps(steps).map(pointerOfHandler) },
      };
    });
  }

  /** The handlers of a page or dialog that have a wanted step, and what starts them there. */
  function handlersWith(isWanted: StepSearch, surface: SurfaceReference): DecidingPart[] {
    return handlersAndRunsOf(surface)
      .filter((id) => reader.stepsOf(id).some(({ step }) => isWanted(step)))
      .flatMap((id) => [
        ...until(isWanted, id),
        ...startersIn(id).filter((starters) => starters.surface === surface),
      ]);
  }

  const sourcesReadIn = (value: unknown) => reader.sourceIdsIn(value).map(source);

  const keysReadIn = (value: unknown) => reader.appKeysIn(value).map(appKey);

  const partsReadIn = (value: unknown) => [
    ...keysReadIn(value),
    ...sourcesReadIn(value),
    ...reader.handlerIdsIn(value).map(state),
  ];

  /** What steps read, except the page or the dialog that starts them. */
  const partsReadBySteps = (steps: readonly HandlerStep[]): DecidingPart[] => [
    ...partsReadIn(steps),
    ...[...everyStep(steps)].flatMap((step): DecidingPart[] => {
      if (step.effect === 'reload') {
        return [source(idOfReference(step.source))];
      }
      if (step.effect === 'set') {
        // A path such as `app.filter.page` fails when the value at `app.filter` is a text.
        const [key, ...below] = idOfReference(step.path).split('.');
        return below.length > 0 ? [appKey(key)] : [];
      }
      // The run waits for a dialog only when the step has an `id`.
      return step.effect === 'openDialog' && step.id !== undefined ? [answer(step.dialog)] : [];
    }),
  ];

  /**
   * What steps read of the page or the dialog that starts them. The widget that sends the event and
   * the texts of the dialog are in `startersIn`.
   */
  function partsOfStart(steps: readonly HandlerStep[], id: string): DecidingPart[] {
    const startedBy = [...new Set(reader.surfacesThatStart(id).map(reader.starterOf))];
    // A run with old steps has its event already.
    const isOldRun = reader.runs.some((run) => run.handler === id && run.handlerId !== id);
    const ofEvent = isOldRun ? new Set<string>() : reader.keysIn(steps, '$event');
    const readsForm = ofEvent === 'every' || ofEvent.has('data');
    const readsRow = ofEvent === 'every' || ofEvent.has('row');
    const allSteps = [...everyStep(steps)];
    // A step `validate` ends the run for an invalid form. A step `navigate` ends it when the user
    // stays on the page because of unsaved text.
    const canEnd = allSteps.some(({ effect }) => effect === 'validate' || effect === 'navigate');
    // A page that does not have the source loads nothing.
    const reloaded = allSteps.flatMap((step) =>
      step.effect === 'reload' ? [idOfReference(step.source)] : [],
    );
    return [
      ...(readsForm || canEnd ? startedBy.map(form) : []),
      ...(readsRow ? startedBy.map(rowsOf) : []),
      ...startedBy.flatMap((surface) => partsOfPlace(steps, surface, reloaded)),
    ];
  }

  /**
   * The rows of the lists of a page. The user sees the new rows of a source before the click. A
   * step can write rows whose index says something else.
   */
  const rowsOf = (surface: SurfaceReference): DecidingPart =>
    partOf(`the rows of ${surface}`, () => ({
      reads: () => partsThatFill(surface),
      surface,
      shows: () => [form(surface)],
    }));

  /**
   * The pages behind a dialog, and the dialogs before it. A run can open another page before it.
   */
  const surfacesBehind = (dialog: DialogReference): SurfaceReference[] =>
    reader
      .stepsThatOpen(dialog)
      .flatMap(({ handler: id }) => [
        ...reader.surfacesThatStart(id).map(reader.starterOf),
        ...reader
          .stepsOf(id)
          .flatMap(({ step }) => (step.effect === 'navigate' ? [step.page] : [])),
      ]);

  /**
   * Says which of the sources a page has. The steps and the widgets of a dialog also read the
   * sources of the page behind it.
   */
  function usesOf(surface: SurfaceReference, sources: readonly string[]): DecidingPart {
    return partOf(`the use of ${sources.join()} in ${surface}`, () => {
      const known = reader.sourcesOf(surface);
      return {
        reads: () =>
          isDialog(surface)
            ? surfacesBehind(surface).map((behind) => usesOf(behind, sources))
            : loadsOfOtherPages(surface, sources),
        surface,
        compared: {
          value: sources.map((id) => known.includes(id)),
          places: [childPointer(pointerOfSurface(surface), 'uses'), placeOfDraft(surface)],
        },
      };
    });
  }

  /**
   * What decides the data of the sources that a page does not load itself. A source keeps its data
   * after the page that loaded it closes.
   */
  const loadsOfOtherPages = (page: SurfaceReference, sources: readonly string[]) =>
    sources
      .filter((id) => !reader.sourcesOf(page).includes(id) || reader.source(id)?.auto !== true)
      .map(pagesThatLoad);

  /** The pages that load a source when they open. */
  function pagesThatLoad(id: string): DecidingPart {
    return partOf(`the pages that load ${childPointer('/sources', id)}`, () => {
      const isAuto = reader.source(id)?.auto === true;
      const pages = reader.surfaces.filter((surface) =>
        isAuto
          ? reader.sourcesOf(surface).includes(id)
          : draftOf(surface)?.from === `sources.${id}`,
      );
      return {
        reads: () => (reader.readsName(reader.source(id), '$route') ? pages.map(addressOf) : []),
        compared: {
          // The order of the pages in the document decides nothing here.
          value: [...pages].sort(),
          places: pages.flatMap((page) => [
            childPointer(pointerOfSurface(page), 'uses'),
            placeOfDraft(page),
          ]),
        },
      };
    });
  }

  /** The path of a page says which part of an address is which param. */
  function addressOf(surface: SurfaceReference): DecidingPart {
    return partOf(`the path of ${surface}`, () => {
      const part = reader.surface(surface);
      return {
        reads: () => (isDialog(surface) ? surfacesBehind(surface).map(addressOf) : []),
        surface,
        compared: {
          value: part !== undefined && 'path' in part ? part.path : undefined,
          places: [childPointer(pointerOfSurface(surface), 'path')],
        },
      };
    });
  }

  function ofStep(step: HandlerStep, id: string): readonly DecidingPart[] {
    // A run with old steps can have the same step object as the handler of now.
    const knownSteps = reader.once(
      `what the steps of ${pointerOfHandler(id)} read`,
      () => new Map<HandlerStep, readonly DecidingPart[]>(),
    );
    const { onError: _onError, ...ownKeys } = step;
    const parts = knownSteps.get(step) ?? [
      ...partsReadBySteps([ownKeys]),
      ...partsOfStart([ownKeys], id),
    ];
    knownSteps.set(step, parts);
    return parts;
  }

  return { appKey, source, handler, state, shown, ofStep, formsOfSubmit };
}

/**
 * Lists what decides what some pages and dialogs send, when and where: their widgets and their
 * other keys, their handlers, their sources, the steps that open them, and each part of the
 * document that decides a value which one of them reads.
 *
 * @param reader - The document.
 * @param references - The pages and the dialogs. One that the document does not have adds nothing.
 * @param hasOwnReason - Says if the comparison looks at another page or dialog itself. Its parts
 * are left out here. The answer is the same for the document before and the one after.
 * @returns The parts. A part that two pages share is the same object for both.
 */
export function comparedPartsOf(
  reader: DocumentReader,
  references: readonly SurfaceReference[],
  hasOwnReason: (other: SurfaceReference) => boolean = () => false,
): ComparedParts {
  const compared = new Map<string, ComparedPart>();
  const parts = decidingPartsOf(reader);
  const own = new Set(references.filter((reference) => reader.surface(reference) !== undefined));
  const waiting = [...own].flatMap((reference) => [
    parts.shown(reference),
    ...reader.handlersOf(reference).map(parts.handler),
    ...reader.sourcesOf(reference).map(parts.source),
    // The page that stands for a run has nothing of the page that started it.
    ...reader.runs
      .filter(({ page }) => page === reference)
      .map(({ handler }) => parts.state(handler)),
  ]);
  const visited = new Set<DecidingPart>();
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    const { key, surface } = next;
    if (
      visited.has(next) ||
      (surface !== undefined && !own.has(surface) && hasOwnReason(surface))
    ) {
      continue;
    }
    visited.add(next);
    if (next.compared !== undefined) {
      compared.set(key, next.compared);
    }
    for (const read of [...next.reads(), ...(next.shows?.() ?? [])]) {
      waiting.push(read);
    }
  }
  return compared;
}

/**
 * Says which addresses open a page: the pages that take one of its addresses, and `start`, whose
 * page also opens for each address with no page.
 *
 * @param reader - The document.
 * @param reference - The page. For a dialog the list is empty.
 * @returns The two parts.
 */
export function addressesOf(reader: DocumentReader, reference: SurfaceReference): ComparedParts {
  const { pages, start } = reader.document;
  if (isDialog(reference) || reader.surface(reference) === undefined) {
    return new Map();
  }
  const winners = pathsThatWinAgainst(pages, idOfReference(reference));
  return new Map([
    [
      `the pages that take the addresses of ${reference}`,
      {
        value: winners.map(({ path }) => path),
        places: winners.map(({ id }) => childPointer('/pages', id)),
      },
    ],
    [
      `the start page ${reference}`,
      {
        value: start === reference,
        places: start === reference ? ['/start'] : [],
      },
    ],
  ]);
}
