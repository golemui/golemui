import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppState, OpenSurface, RuntimeCore } from '../runtime-core.js';
import type { Surface, WrittenValues } from '../surface/surface.js';

/** The values that a page reads. */
type PageValues = Pick<AppState, 'route' | 'sources' | 'app'>;

/**
 * The page or dialog of a run, which can be gone while the run goes on. A page whose form shows
 * another record is gone too, because the values of the run belong to the record of the event.
 */
export type RunPlace = {
  /** The form of the page or dialog. `undefined` when it is gone. */
  form(): Surface | undefined;
  /**
   * `true` when the page is still open and shows another record than the one of the event, also
   * when the run itself changed it. The data of the event says nothing about this record.
   */
  hasOtherRecord(): boolean;
  /**
   * The values of `$route` and `$sources`. After the page is gone, they are the ones that the run
   * saw last on it. The page below a dialog is still there after the dialog closed. `app` belongs to
   * these values, and `$app` of a step is always the one of now.
   */
  pageValues(): PageValues;
  /** The value of `$dialog`. It is `undefined` for a run of a page. */
  readonly dialog: JsonObject | undefined;
  /**
   * `true` when a step can open or close a page or a dialog. After the user left, a run must not
   * move the user again.
   */
  canMoveUser(): boolean;
  /** Call it after a step of the run opened or closed something, so that the next one can too. */
  movedUser(): void;
  /**
   * Call it before a step changes the app or the address. The page can show another record then.
   *
   * @returns The function to call after the change. The new record belongs to the run.
   */
  startChange(): () => void;
  /**
   * Call it after a step of the run opened a dialog.
   *
   * @param dialogKey - The key of this dialog.
   */
  openedDialog(dialogKey: string): void;
  /**
   * `false` while another dialog is open than the one of the event or the last one of the run. The
   * user can have typed text in it.
   */
  canCloseDialog(): boolean;
  /** The page or dialog that opens a dialog now. */
  opener(): OpenSurface;
  /** Writes a value into the form, and notes that it is no change of the user. */
  write(form: Surface, path: string, value: JsonValue): void;
  /** The values that the run wrote, as a request sends them. */
  written(): WrittenValues;
};

/**
 * Follows the page or dialog of a run.
 *
 * @param core - What the part gets from the runtime.
 * @param surface - The page or dialog of the event.
 * @returns The place. Create it at the moment of the event, also for a start that waits.
 */
export function createRunPlace(core: RuntimeCore, surface: Surface): RunPlace {
  const { key } = surface;
  const recordOf = (surfaceKey: string) => core.surface(surfaceKey)?.recordKey();
  /** Names the page on the screen with its record. */
  const pageNow = () => recordOf(core.getState().page.key);

  const { route, sources, app, dialog } = core.getState();
  let values: PageValues = { route, sources, app };
  const recordOfEvent = surface.recordKey();
  let record = recordOfEvent;
  /** The page of the event, or the page below its dialog. */
  let pageOfEvent = pageNow();
  /** The page that the run itself opened, or that it shows after it closed its dialog. */
  let ownPage: string | undefined;
  let ownDialogKey = key;
  let written: WrittenValues = {};

  const form = () => (recordOf(key) === record ? core.surface(key) : undefined);
  return {
    form,
    hasOtherRecord: () => (recordOf(key) ?? recordOfEvent) !== recordOfEvent,
    pageValues() {
      const state = core.getState();
      if (form() !== undefined) {
        values = { route: state.route, sources: state.sources, app: state.app };
      } else if (pageNow() === pageOfEvent) {
        // The sources that only the dialog used have no record any more.
        const ownSources = { ...values.sources, ...state.sources };
        values = { route: state.route, sources: ownSources, app: state.app };
      }
      return values;
    },
    dialog: dialog?.key === key ? dialog.context : undefined,
    canMoveUser: () => form() !== undefined || (ownPage !== undefined && pageNow() === ownPage),
    movedUser() {
      if (form() === undefined) {
        ownPage = pageNow();
      }
    },
    startChange() {
      const isThere = form() !== undefined;
      const isOnPage = pageNow() === pageOfEvent;
      const isOnOwnPage = pageNow() === ownPage;
      const { key: openPage } = core.getState().page;
      return () => {
        if (isThere) {
          record = recordOf(key) ?? record;
        }
        if (core.getState().page.key !== openPage) {
          return;
        }
        if (isOnPage) {
          pageOfEvent = pageNow();
        }
        if (isOnOwnPage) {
          ownPage = pageNow();
        }
      };
    },
    openedDialog(dialogKey) {
      ownDialogKey = dialogKey;
    },
    canCloseDialog() {
      const { dialog: openDialog } = core.getState();
      return openDialog === null || openDialog.key === ownDialogKey;
    },
    opener() {
      const { key: openerKey, id } = form() ?? core.getState().page;
      return { key: openerKey, id };
    },
    write(openForm, path, value) {
      openForm.setData({ [path]: value });
      const { [path]: _before, ...others } = written;
      written = { ...others, [path]: openForm.data() };
    },
    written: () => written,
  };
}
