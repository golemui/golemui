import { type Uid } from '../shared.js';
import { type State } from '../store/model.js';
import { messagesOf } from '../utils/messages.js';
import { type WidgetInstance } from './widget-instance.js';

/** A layout around an input, and the child of this layout that has the input in it. */
export type LayoutAround = {
  readonly layoutUid: Uid;
  readonly layoutType: string;
  readonly childUid: Uid;
};

/**
 * Finds the inputs that stop a submit, in the order of the document. These are the visible inputs
 * with a message, and the visible inputs that show a fallback, because a widget with no computed
 * values has no field that the user can correct.
 *
 * Each message counts, so the state must be the one after a `VALIDATE_ALL`. This action removes the
 * messages that do not stop a submit.
 *
 * @param state - The form state.
 * @returns The layouts around each of these inputs, the outermost first. The root layout is one of
 *   them.
 *
 * @example
 * ```ts
 * // The input "city" is in the tab "two" of the tabs "parts".
 * layoutsAroundWrongInputs(state);
 * // [[
 * //   { layoutUid: '#0', layoutType: 'grid', childUid: 'parts' },
 * //   { layoutUid: 'parts', layoutType: 'tabs', childUid: 'two' },
 * // ]]
 * ```
 */
export function layoutsAroundWrongInputs(state: State): (readonly LayoutAround[])[] {
  const found: (readonly LayoutAround[])[] = [];

  const visit = (
    { uid, source, path, flags, error, children, rows }: WidgetInstance,
    layouts: readonly LayoutAround[],
    isAncestorUnavailable: boolean,
  ) => {
    if (flags?.hidden === true) {
      return;
    }
    const isUnavailable = isAncestorUnavailable || error?.hasGoodUpdate === false;
    if (path !== undefined && (isUnavailable || hasMessage(state, path))) {
      found.push(layouts);
    }
    for (const child of children) {
      const layout = { layoutUid: uid, layoutType: source.type, childUid: child.uid };
      visit(child, [...layouts, layout], isUnavailable);
    }
    for (const row of rows) {
      visit(row, layouts, isUnavailable);
    }
  };

  if (state.instances.root !== undefined) {
    visit(state.instances.root, [], false);
  }
  return found;
}

function hasMessage(state: State, path: string): boolean {
  return (
    messagesOf(state.validations[path]).length > 0 ||
    messagesOf(state.injectedValidations[path]).length > 0
  );
}
