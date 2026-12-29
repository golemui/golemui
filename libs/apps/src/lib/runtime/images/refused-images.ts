import type { State } from '@golemui/core';
import { instancesByUid } from '@golemui/core/internals';
import { allowedOriginsSentence } from '../../validate/check-image-urls.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import type { NoteImages } from './image-props.js';
import {
  type ErrorContext,
  nameWithoutRows,
  pointerOfWidget,
  wordsForPlace,
} from '../surface/surface-errors.js';

/** The props of a page or dialog whose image the host does not allow now. */
export type RefusedImages = {
  /** The form computed a prop that can have an image. */
  readonly note: NoteImages;
  /**
   * Gives one issue for each prop of a widget. All rows of a repeater have one issue together.
   *
   * @param state - The state of the form.
   * @param context - The page or dialog.
   * @returns The issue of each prop, by a text that is the same while the fault lasts.
   */
  issues(state: State, context: ErrorContext): ReadonlyMap<string, AppRuntimeIssue>;
};

/**
 * Creates the record of the refused images of one page or dialog.
 *
 * @param imageOrigins - The option of the validator.
 * @returns A record with no image.
 */
export function createRefusedImages(imageOrigins: readonly string[] = []): RefusedImages {
  const refusedProps = new Map<string, Set<string>>();

  function issueOf(name: string, propName: string, context: ErrorContext): AppRuntimeIssue {
    return {
      code: 'ORIGIN_NOT_ALLOWED',
      severity: 'error',
      message:
        `The widget ${JSON.stringify(name)}${wordsForPlace(context.place)} does not load an ` +
        `image, because the computed address in "props.${propName}" is not allowed.` +
        `${allowedOriginsSentence(new Set(imageOrigins))} This message leaves the address out, ` +
        'because it can have a value that the user typed.',
      ...pointerOfWidget(name, context),
      ...context.place,
      uid: name,
    };
  }

  return {
    note(uid, propName, hasRefusedImage) {
      const known = refusedProps.get(uid);
      if (hasRefusedImage) {
        refusedProps.set(uid, (known ?? new Set()).add(propName));
      } else {
        known?.delete(propName);
      }
    },
    issues(state, context) {
      const issues = new Map<string, AppRuntimeIssue>();
      if (refusedProps.size === 0) {
        return issues;
      }
      const instances = instancesByUid(state.instances);
      for (const [uid, propNames] of refusedProps) {
        const instance = instances.get(uid);
        if (instance === undefined || instance.flags?.hidden === true || propNames.size === 0) {
          // The form does not compute a widget that is gone or hidden.
          refusedProps.delete(uid);
          continue;
        }
        const name = nameWithoutRows(uid, instance.rowIndexes);
        for (const propName of propNames) {
          const key = JSON.stringify([name, propName]);
          if (!issues.has(key)) {
            issues.set(key, issueOf(name, propName, context));
          }
        }
      }
      return issues;
    },
  };
}
