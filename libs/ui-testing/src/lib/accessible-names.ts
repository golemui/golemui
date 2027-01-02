/**
 * Reads the accessible names that the browser computes, through the Chrome DevTools Protocol. The
 * name then has the text that a stylesheet writes into `::before`, as a screen reader gets it.
 *
 * Firefox has no DevTools Protocol in Cypress: a spec that needs these runs in Chromium only.
 */

const ICON_NAMES_STYLE_ID = 'gui-test-icon-names';

/**
 * Whether a test can read accessible names in this browser.
 *
 * @returns True in Chromium browsers.
 */
export const givesAccessibleNames = () => Cypress.isBrowser({ family: 'chromium' });

const send = (command: string, params: Record<string, unknown>) =>
  Cypress.automation('remote:debugger:protocol', { command, params });

/**
 * Writes the name of each icon into its element, as the stylesheet of an app with an icon font does.
 * Without this rule an icon has no text, and a wrong accessible name does not show.
 *
 * All tests of a file share one page, so call {@link clearIconNames} after the test.
 *
 * @returns The chain of the command.
 */
export const drawIconNames = () =>
  cy.document({ log: false }).then((page) => {
    const style = page.createElement('style');
    style.id = ICON_NAMES_STYLE_ID;
    style.textContent = '.gui-widget-icon[data-icon]::before { content: attr(data-icon); }';
    page.head.append(style);
  });

/**
 * Removes the rule of {@link drawIconNames}.
 *
 * @returns The chain of the command.
 */
export const clearIconNames = () =>
  cy.document({ log: false }).then((page) => page.getElementById(ICON_NAMES_STYLE_ID)?.remove());

/**
 * The accessible name of each element that a selector finds, in the order of the page. An element
 * with no name gives an empty text.
 *
 * @param selector - Finds the elements. It must match at least one.
 * @returns The names.
 * @example
 * accessibleNames('.gui-repeater__add-btn').should('deep.equal', ['Add']);
 */
export const accessibleNames = (selector: string): Cypress.Chainable<string[]> =>
  cy.get(selector).then(async ({ length }) => {
    const names: string[] = [];
    for (let index = 0; index < length; index++) {
      // The page under test is in a frame of the runner, and the protocol starts at the runner.
      const element = `document.querySelector('iframe.aut-iframe').contentDocument.querySelectorAll(${JSON.stringify(selector)})[${index}]`;
      const { result } = await send('Runtime.evaluate', { expression: element });
      const { nodes } = await send('Accessibility.getPartialAXTree', {
        objectId: result.objectId,
        fetchRelatives: false,
      });
      names.push(nodes[0].name?.value ?? '');
    }
    return names;
  });
