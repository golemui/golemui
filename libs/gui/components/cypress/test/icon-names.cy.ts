import type { ReactiveElement } from 'lit';
import { elements } from '../support/elements';

/** The icon properties of an element, such as `icon` and `removeIcon`. */
const iconPropertiesOf = (tag: string) => {
  const { elementProperties } = customElements.get(tag) as unknown as {
    elementProperties: Map<PropertyKey, unknown>;
  };
  return [...elementProperties.keys()].map(String).filter((name) => /icon$/i.test(name));
};

// Each case of an element with icons. Every icon property gets the name.
const cases = elements
  .map(({ tag, props }) => ({ tag, props, iconProperties: iconPropertiesOf(tag) }))
  .filter(({ iconProperties }) => iconProperties.length > 0);

// The name of an icon comes from a document that a person, a model or a host writes.
describe('icon names', () => {
  for (const [index, { tag, props, iconProperties }] of cases.entries()) {
    describe(`${tag}, case ${index + 1}`, () => {
      const mountWith = (icon: unknown) =>
        cy.document().then(async (page) => {
          const element = page.createElement(tag) as ReactiveElement;
          const setIcon = async (name: unknown) => {
            Object.assign(
              element,
              Object.fromEntries(iconProperties.map((property) => [property, name])),
            );
            // Rejects when the element throws while it updates.
            await element.updateComplete;
          };
          Object.assign(element, props);
          page.querySelector('[data-cy-root]')?.replaceChildren(element);
          await setIcon(icon);
          const shownNames = () =>
            [...element.querySelectorAll<HTMLElement>('.gui-widget-icon[data-icon]')].map(
              ({ dataset }) => dataset['icon'],
            );
          expect(shownNames().length, 'icons after the first render').to.be.greaterThan(0);
          return {
            setIcon,
            shownNames,
            classesOf: (name: string) => [
              ...(element.querySelector(`.gui-widget-icon[data-icon="${name}"]`)?.classList ?? []),
            ],
          };
        });

      it('shows each name after an update, also one that is no class name', () => {
        mountWith('home').then(async ({ setIcon, shownNames }) => {
          const count = shownNames().length;

          for (const name of ['Arrow Back', 'arrow\tback', ' home ', ' ', 5, 'home']) {
            await setIcon(name);
            expect(shownNames(), `icons of ${JSON.stringify(name)}`).to.deep.equal(
              Array(count).fill(String(name)),
            );
          }
        });
      });

      it('shows no icon for an empty name, and shows the next one', () => {
        mountWith('home').then(async ({ setIcon, shownNames }) => {
          const shown = shownNames();
          await setIcon('');
          expect(shownNames()).to.deep.equal([]);
          await setIcon('home');
          expect(shownNames()).to.deep.equal(shown);
        });
      });

      it('gives the icon the same classes at the first render and after an update', () => {
        mountWith('home').then(async ({ setIcon, classesOf }) => {
          const classes = classesOf('home');

          await setIcon('arrow_back');
          expect(classesOf('arrow_back')).to.deep.equal(
            classes.map((name) => (name === 'home' ? 'arrow_back' : name)),
          );
          await setIcon('home');
          expect(classesOf('home')).to.deep.equal(classes);
        });
      });
    });
  }
});
