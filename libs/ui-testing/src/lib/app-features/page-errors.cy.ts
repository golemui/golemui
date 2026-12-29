import type { AppWidgetError, PageRuntime } from '@golemui/apps/runtime';
import { enableDevMode } from '@golemui/core';
import { isDevMode } from '@golemui/core/internals';
import { afterTwoFrames, dictionaryTranslator } from '../utils';
import {
  type AppTestHost,
  BADGE_CLASS,
  type MountedApp,
  OWN_ERROR_VIEW_CLASS,
  OWN_WIDGET_ERROR_VIEW_CLASS,
} from './app-test-host';
import {
  badgeOf,
  createPageTools,
  elementsNow,
  errorsOf,
  expectFocus,
  field,
  htmlText,
  INJECTED_CLASS,
  nameInput,
  PAGE_NAME,
  save,
  saveButton,
  storeOf,
  textOf,
  type WidgetJson,
} from './page-tools';

const PAGE_ERROR_TEXT = 'This page cannot be shown.';
const WIDGET_ERROR_TEXT = 'This part cannot be shown.';
const TOO_MANY_ROWS_TEXT = 'The data has too many rows for this page.';

/** A message that only a developer can use. A code below 1000 belongs to the library. */
const TECHNICAL_TEXT = 'The parser stopped at the token 42';
const LIBRARY_CODE = 20;

/** One kind of error of a page, and what the user sees for it. */
type PageErrorCase = {
  /** The end of the title of its test. */
  what: string;
  /** The first data. */
  data?: { [key: string]: unknown };
  /** Starts the error. A page whose first data is wrong has the error from the start. */
  startError?(runtime: PageRuntime): void;
  endError?(runtime: PageRuntime): void;
  text: string;
  page: 'hidden' | 'inert';
  /** The text for a developer, which stands in the page only in the dev mode. */
  detail?: string;
};

const setLibraryError = (runtime: PageRuntime, message: string) =>
  storeOf(runtime).dispatch({
    type: 'SET_FORM_HEALTH',
    payload: { formHealth: { status: 'errored', message, code: LIBRARY_CODE } },
  });

const endLibraryError = (runtime: PageRuntime) =>
  storeOf(runtime).dispatch({
    type: 'SET_FORM_HEALTH',
    payload: { formHealth: { status: 'ok' } },
  });

const hostError = (error: { message: string; code?: number }) => ({
  startError: (runtime: PageRuntime) => runtime.setError(error),
  endError: (runtime: PageRuntime) => runtime.setError(null),
});

const PAGE_ERRORS: readonly PageErrorCase[] = [
  {
    what: 'a code of the library',
    startError: (runtime) => setLibraryError(runtime, TECHNICAL_TEXT),
    endError: endLibraryError,
    text: PAGE_ERROR_TEXT,
    page: 'hidden',
    detail: TECHNICAL_TEXT,
  },
  {
    what: 'first data with too many rows',
    data: { rows: Array.from({ length: 10_001 }, () => ({ product: 'pen' })) },
    text: TOO_MANY_ROWS_TEXT,
    page: 'hidden',
    detail: TOO_MANY_ROWS_TEXT,
  },
  {
    what: 'a message of the host',
    ...hostError({ message: 'The shop is closed.' }),
    text: 'The shop is closed.',
    page: 'inert',
  },
  {
    what: 'a message of the host with a code',
    ...hostError({ message: 'The shop is closed.', code: 1000 }),
    text: 'The shop is closed.',
    page: 'inert',
  },
  {
    what: 'an empty message of the host',
    ...hostError({ message: '' }),
    text: PAGE_ERROR_TEXT,
    page: 'inert',
  },
];

const rowsInput: WidgetJson = {
  uid: 'rows',
  kind: 'input',
  type: 'repeater',
  path: 'rows',
  props: {
    template: {
      kind: 'layout',
      type: 'grid',
      children: [
        {
          uid: 'product',
          kind: 'input',
          type: 'textinput',
          path: 'rows.items.product',
          label: 'Product',
        },
      ],
    },
  },
};

/**
 * A loader that fails a number of times, and the number of its calls. Each call needs some frames,
 * so that a page that goes away for one load is seen.
 */
const failingLoad = (failures: number) => {
  let calls = 0;
  return {
    load: async () => {
      calls += 1;
      const fails = calls <= failures;
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (fails) {
        throw new Error('The code of the badge did not arrive');
      }
    },
    calls: () => calls,
  };
};

/** Records the key of the page at each change of the runtime. */
const recordKeys = (runtime: PageRuntime): string[] => {
  const keyNow = () => runtime.view.surfaces()[0].key;
  const keys = [keyNow()];
  runtime.view.subscribe(() => {
    if (keys[keys.length - 1] !== keyNow()) {
      keys.push(keyNow());
    }
  });
  return keys;
};

/** Collects the element of each page that the component draws, also of one that is gone again. */
const recordDrawnPages = () => {
  const pages = new Set<Element>();
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap(({ addedNodes }) => [...addedNodes])) {
      if (node instanceof HTMLElement) {
        const inside = [...node.querySelectorAll('.gui-app-surface')];
        [node, ...inside]
          .filter((element) => element.matches('.gui-app-surface'))
          .forEach((page) => pages.add(page));
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true });
  return { count: () => pages.size, end: () => observer.disconnect() };
};

/**
 * Looks at the page in each frame after it appeared the first time.
 *
 * @returns `end` gives the number of the frames, and how many of them had an error box or no page
 * that the user can use.
 */
const watchPage = () => {
  const seen = { frames: 0, withError: 0, withNoPage: 0 };
  let runs = true;
  const look = () => {
    const [input] = elementsNow('.gui-app-surface [data-cy="name_textinput"]');
    const isUsable = input?.checkVisibility() === true && input.closest('[inert]') === null;
    if (isUsable || seen.frames > 0) {
      seen.frames += 1;
      seen.withError += errorBoxes().length > 0 ? 1 : 0;
      seen.withNoPage += isUsable ? 0 : 1;
    }
    if (runs) {
      requestAnimationFrame(look);
    }
  };
  requestAnimationFrame(look);
  return {
    end: () => {
      runs = false;
      return seen;
    },
  };
};

/** The alerts with a text. An input keeps an empty one for its errors. */
const errorBoxes = () =>
  elementsNow('[role="alert"]').filter(({ textContent }) => textContent?.trim() !== '');

const expectBefore = (first: Element, second: Element) => {
  const position = first.compareDocumentPosition(second);
  expect(position & Node.DOCUMENT_POSITION_FOLLOWING, 'the first element comes before').to.equal(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
};

/** Fails when the user can reach the input with a click or give it the focus. */
const expectNoUse = (input: HTMLInputElement) => {
  input.scrollIntoView({ block: 'center' });
  const box = input.getBoundingClientRect();
  const clicked = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  expect(clicked?.closest('.gui-app-surface') ?? null, 'the place of a click').to.equal(null);
  input.focus();
  expect(document.activeElement === input, 'the focus').to.equal(false);
};

/**
 * Registers the tests for the errors in a running page body: a widget whose expression throws, a
 * widget whose code does not load, and an error of the complete page.
 *
 * @param host - What the package of the framework gives.
 */
export const runPageErrorTests = (host: AppTestHost): void => {
  describe('The errors in a running page body', () => {
    const page = createPageTools(host);

    it('[widget-error] keeps the last good text of a widget that throws, and shows a view only in the place of a widget with no good text', () => {
      const onWidgetErrors = cy.stub().as('onWidgetErrors');
      const runtime = page.runtime(
        [
          { uid: 'search', kind: 'input', type: 'textinput', path: 'search', label: 'Search' },
          textOf('found', 'Found: {{ $fn.find($form.search) }}'),
          textOf('never', 'Never: {{ $fn.find("wrong") }}'),
          nameInput,
        ],
        {
          functions: {
            find: (text: unknown) => {
              if (text === 'wrong') {
                throw new Error(TECHNICAL_TEXT);
              }
              return 'nothing';
            },
          },
          onWidgetErrors,
        },
      );
      const uidsOfLastErrors = () =>
        (onWidgetErrors.lastCall.args[0] as AppWidgetError[]).map(({ uid }) => uid);

      page.mount({ runtime }).then((app) => {
        cy.get(`#${PAGE_NAME}-found`).should('have.text', 'Found: nothing');
        cy.get('.gui-app-widget-error').should('have.length', 1);
        cy.get('.gui-app-widget-error p').should('have.text', WIDGET_ERROR_TEXT);
        cy.get('.gui-app-widget-error').should('not.have.attr', 'role');
        cy.then(() => expect(uidsOfLastErrors()).to.deep.equal(['never']));

        field('search').type('wrong');
        cy.get('@onWidgetErrors').should(() => {
          expect(uidsOfLastErrors()).to.deep.equal(['found', 'never']);
        });
        cy.then(afterTwoFrames).then(() => {
          expect(elementsNow('.gui-app-widget-error')).to.have.length(1);
          expect(errorBoxes()).to.have.length(0);
          expect(app.root().outerHTML).not.to.include(TECHNICAL_TEXT);
        });
        cy.get(`#${PAGE_NAME}-found`).should('have.text', 'Found: nothing');
        field('name').type('Ada').should('have.value', 'Ada');

        field('search').type('!');
        cy.get('@onWidgetErrors').should(() => {
          expect(uidsOfLastErrors()).to.deep.equal(['never']);
        });
      });
    });

    it('[load-fails] draws the page one time more for a widget whose code never loads, and then shows the error of the page', () => {
      const onHealth = cy.stub().as('onHealth');
      const { load, calls } = failingLoad(Number.POSITIVE_INFINITY);
      const runtime = page.runtime([nameInput, badgeOf('New')], { onHealth });
      const keys = recordKeys(runtime);
      const drawnPages = recordDrawnPages();

      page.mount({ runtime, loadBadge: load });
      cy.get('.gui-app-error p').should('have.text', PAGE_ERROR_TEXT);
      cy.get('.gui-app-surface').should('have.length', 1).and('not.be.visible');
      cy.then(afterTwoFrames).then(() => {
        const [surface] = runtime.view.surfaces();
        expect(surface.health.code).to.equal(30);
        expect(keys).to.have.length(2);
        expect(onHealth.lastCall.args[0]).to.include({ status: 'errored', code: 30 });
        expect(errorBoxes()).to.have.length(1);
        expect(elementsNow(`.${BADGE_CLASS}`)).to.have.length(0);

        // The component does not ask for the code again. The wait is longer than the half second
        // before a second load.
        const callsNow = calls();
        cy.wait(1000).then(() => {
          drawnPages.end();
          expect(calls()).to.equal(callsNow);
          expect(keys).to.have.length(2);
          expect(drawnPages.count()).to.equal(2);
        });
      });
    });

    [1, 2].forEach((failures) => {
      it(`[load-recovers] shows two widgets whose code loads after ${failures} failed calls, draws the page one time more at most, and shows no error and no empty page before it`, () => {
        const { load, calls } = failingLoad(failures);
        // Both widgets report the failed load, and this is still one failure.
        const badges = [badgeOf('New'), { ...badgeOf('Sale'), uid: 'second-badge' }];
        const runtime = page.runtime([nameInput, ...badges]);
        const keys = recordKeys(runtime);
        const drawnPages = recordDrawnPages();
        const watchedPage = watchPage();

        page.mount({ runtime, loadBadge: load });
        cy.get(`.${BADGE_CLASS}`).should('have.length', 2).first().should('have.text', 'New');
        cy.then(afterTwoFrames).then(() => {
          drawnPages.end();
          const seen = watchedPage.end();
          expect(seen.frames).to.be.greaterThan(0);
          expect(seen).to.include({ withError: 0, withNoPage: 0 });
          expect(calls()).to.equal(failures + 1);
          expect(keys.length).to.be.at.most(2);
          expect(drawnPages.count()).to.equal(keys.length);
          expect(errorBoxes()).to.have.length(0);
          expect(elementsNow('.gui-app-surface')).to.have.length(1);
          expect(runtime.view.surfaces()[0].health).to.deep.equal({ status: 'ok' });
        });
        field('name').should('be.visible').type('Ada').should('have.value', 'Ada');
      });
    });

    it('[own-error-views] draws the two error views of the host, and keeps the typed text and the input while a view changes its element', () => {
      const runtime = page.runtime([nameInput, textOf('total', 'Total: {{ $fn.total() }}')], {
        functions: {
          total: () => {
            throw new Error(TECHNICAL_TEXT);
          },
        },
      });
      const ownViews = { errorView: 'own', widgetErrorView: 'own' } as const;

      page.mount({ runtime, ...ownViews }).then((app) => {
        cy.get(`.${OWN_WIDGET_ERROR_VIEW_CLASS}`)
          .should('have.length', 1)
          .and('contain.text', "own: total: [40] Failed to evaluate '{{$fn.total()}}'")
          // A thrown text can have a value of the form.
          .and('not.contain.text', TECHNICAL_TEXT);
        field('name').type('Ada');
        field('name').then(($input) => {
          const expectSameInput = () => {
            expect(elementsNow('[data-cy="name_textinput"]')[0] === $input[0]).to.equal(true);
            expect($input.val()).to.equal('Ada');
          };
          const ownView = () => cy.get(`.${OWN_ERROR_VIEW_CLASS}`).should('have.length', 1);

          cy.then(() => runtime.setError({ message: 'Offline' }));
          ownView().should('match', 'p').and('have.text', 'own: Offline').then(expectSameInput);
          cy.get('.gui-app-surface').should('have.prop', 'inert', true);

          cy.then(() => runtime.setError({ message: 'Busy', code: 1001 }));
          ownView().should('match', 'section').and('have.text', 'own: Busy').then(expectSameInput);
          cy.get('.gui-app-surface').should('have.prop', 'inert', true);

          // The host can take its views away while the page has an error.
          cy.then(() => app.show({ runtime }));
          cy.get('.gui-app-error').should('contain.text', 'Busy').then(expectSameInput);
          cy.get(`.${OWN_ERROR_VIEW_CLASS}`).should('not.exist');
          cy.then(() => app.show({ runtime, ...ownViews }));
          ownView().should('match', 'section');
          cy.get('.gui-app-error, .gui-app-widget-error').should('not.exist');

          cy.then(() => runtime.setError(null));
          cy.get(`.${OWN_ERROR_VIEW_CLASS}`).should('not.exist');
          cy.get('.gui-app-surface').should('have.prop', 'inert', false).then(expectSameInput);
          field('name').type('!').should('have.value', 'Ada!');
        });
      });
    });

    [
      { what: 'an error of the host', ...hostError({ message: 'Offline' }) },
      {
        what: 'an error of the library that hides the page',
        startError: (runtime: PageRuntime) => setLibraryError(runtime, TECHNICAL_TEXT),
        endError: endLibraryError,
      },
    ].forEach(({ what, startError, endError }) => {
      it(`[focus-after-error] gives the focus and the caret back to the input after ${what}, and leaves a focus that the user moved`, () => {
        const runtime = page.runtime([nameInput]);
        const outside = document.createElement('button');
        outside.textContent = 'Outside';
        page.addElement().append(outside);
        page.mount({ runtime });

        field('name').type('Ada{leftArrow}');
        cy.then(() => startError(runtime));
        cy.get('.gui-app-error').should('be.visible');
        expectFocus('body');
        cy.then(() => endError(runtime));
        cy.get('.gui-app-error').should('not.exist');
        expectFocus('[data-cy="name_textinput"]');
        field('name').should('have.prop', 'selectionStart', 2);

        cy.then(() => startError(runtime));
        cy.contains('button', 'Outside').focus();
        cy.then(() => endError(runtime));
        cy.get('.gui-app-error').should('not.exist');
        cy.then(afterTwoFrames);
        expectFocus('button', 'Outside');
      });
    });

    // The dev mode has no end, so the tests with the dev mode are the last ones of the file.
    [false, true].forEach((devMode) => {
      PAGE_ERRORS.forEach(({ what, data, startError, endError, text, page: pageIs, detail }) => {
        it(`[error-texts] shows one error box before the form for ${what}${devMode ? ' in the dev mode' : ''}`, () => {
          if (devMode) {
            enableDevMode();
          }
          expect(isDevMode()).to.equal(devMode);
          const shownDetail = devMode ? detail : undefined;
          const runtime = page.runtime([nameInput, rowsInput, saveButton], { data });

          page.mount({ runtime }).then((app) => {
            if (startError !== undefined) {
              field('name').type('Ada');
              cy.then(() => startError(runtime));
            }
            cy.get('.gui-app-error').should('have.length', 1);
            cy.get('.gui-app-error p').should('have.text', text);
            cy.get('.gui-app-surface').should('have.length', 1);
            cy.then(afterTwoFrames).then(() => {
              const root = app.root();
              const boxes = errorBoxes();
              expect(boxes).to.have.length(1);
              expect(boxes[0].matches('.gui-app-error')).to.equal(true);
              const surface = root.querySelector<HTMLElement>('.gui-app-surface');
              const form = root.querySelector('form');
              expect(surface?.contains(boxes[0])).to.equal(false);
              expect(surface?.contains(form)).to.equal(true);
              expectBefore(boxes[0], form as Element);

              const details = [...root.querySelectorAll('.gui-app-error pre')];
              expect(details.map((element) => element.textContent)).to.deep.equal(
                shownDetail === undefined ? [] : [shownDetail],
              );
              if (detail !== text && shownDetail === undefined && detail !== undefined) {
                expect(root.outerHTML).not.to.include(detail);
              }
            });

            if (pageIs === 'hidden') {
              cy.get('.gui-app-surface').should('not.be.visible');
              save().should('not.be.visible');
            } else {
              cy.get('.gui-app-surface').should('be.visible');
              field('name').should('be.visible');
              field('name').then(($input) => expectNoUse($input[0] as HTMLInputElement));
            }

            if (endError !== undefined) {
              cy.then(() => endError(runtime));
              cy.get('.gui-app-error').should('not.exist');
              cy.then(() => expect(errorBoxes()).to.have.length(0));
              field('name').should('be.visible').and('have.value', 'Ada');
              field('name').type('!').should('have.value', 'Ada!');
              errorsOf('name').should('not.exist');
            }
          });
        });
      });
    });

    it('[html-as-text] shows the HTML in each text of an error as characters, also in the dev mode', () => {
      enableDevMode();
      const localization = dictionaryTranslator('en', {
        en: {
          'golemui.app.pageError': htmlText('page error'),
          'golemui.app.widgetError': htmlText('widget error'),
        },
      });
      // The error of a widget shows its expression, and leaves out the thrown text.
      const expression = `$fn.total('${htmlText('expression')}')`;
      const runtime = page.runtime([nameInput, textOf('total', `Total: {{ ${expression} }}`)], {
        localization,
        functions: {
          total: () => {
            throw new Error(htmlText('thrown'));
          },
        },
      });
      const expectNoElement = (app: MountedApp) =>
        expect(app.root().querySelectorAll(`.${INJECTED_CLASS}`)).to.have.length(0);

      page.mount({ runtime }).then((app) => {
        cy.get('.gui-app-widget-error p').should('have.text', htmlText('widget error'));
        cy.get('.gui-app-widget-error pre')
          .should('contain.text', htmlText('expression'))
          .and('not.contain.text', htmlText('thrown'))
          .then(() => expectNoElement(app));

        cy.then(() => runtime.setError({ message: htmlText('host') }));
        cy.get('.gui-app-error p')
          .should('have.text', htmlText('host'))
          .then(() => expectNoElement(app));

        cy.then(() => {
          runtime.setError(null);
          setLibraryError(runtime, htmlText('technical'));
        });
        cy.get('.gui-app-error p').should('have.text', htmlText('page error'));
        cy.get('.gui-app-error pre')
          .should('have.text', htmlText('technical'))
          .then(() => expectNoElement(app));
      });
    });
  });
};
