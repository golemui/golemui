import { NgComponentOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  ErrorHandler,
  forwardRef,
  inject,
  Injector,
  input,
  NgZone,
  signal,
  type Type,
  untracked,
} from '@angular/core';
import {
  appTexts,
  type AppViewSource,
  connectAppRoot,
  createAppFormConfig,
  createAppViewSource,
  dialogTitleId,
  followVisibility,
  type GuiAppRuntime,
  isHidden,
  leaveTitleId,
} from '@golemui/apps/internals';
import type { WithWidget } from '@golemui/core';
import { GOLEMUI_WIDGET_SET } from '../form/widget-set-form.component';
import type { AngularItemRenderer } from '../item-renderers/item-renderer';
import { AppSurfaceComponent } from './app-surface.component';
import { AppViewContext } from './app-view-context';
import type {
  AppDialogInputs,
  AppErrorView,
  AppLeaveDialogInputs,
  AppWidgetSet,
  WidgetErrorView,
} from './app-widget-set';

/**
 * Shows a running app or a running page body with the widgets of the widget set that
 * `provideWidgetSet` provides. The widget set needs the parts of an {@link AppWidgetSet}.
 *
 * The host creates the runtime, and the component only shows it: it draws the page and the dialogs,
 * starts the runtime and stops it. The callbacks of the runtime tell the host everything, so the
 * component has no output.
 *
 * A widget set package wraps it in a component of its own with a typed `dependencies` input and the
 * host class `gui-app`, as `gui-app` of `@golemui/gui-angular` does.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 */
@Component({
  selector: 'gui-widget-set-app',
  standalone: true,
  imports: [AppSurfaceComponent, NgComponentOutlet],
  templateUrl: './widget-set-app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: AppViewContext, useExisting: forwardRef(() => WidgetSetAppComponent) }],
  host: { class: 'gui-app-part' },
})
export class WidgetSetAppComponent<Dependencies extends object = object> implements AppViewContext {
  /**
   * The runtime to show. The component starts it after its first draw, and stops it when Angular
   * destroys the component, when its elements leave the document, or when another runtime comes. With
   * `undefined` the component is empty. Give one runtime to one component at a time.
   *
   * With the runtime of an app, the component also shows the open dialog, the question about unsaved
   * changes and the messages for the user. It writes the title of the page into the title of the
   * document. A host that shows the messages or the title itself gives `onToast` or `onTitle` to the
   * runtime.
   */
  runtime = input.required<GuiAppRuntime | undefined>();
  /**
   * The code of the own widgets of the host, by widget type. A type that the widget set has too gets
   * the widget of the host. Give it before the runtime or together with it: a page with a type that
   * has no loader shows the error of the page.
   */
  customWidgetLoaders = input<{ [type: string]: () => Promise<Type<WithWidget>> } | undefined>();
  /** The views of list items, by the name that a widget has in `itemRenderer`. */
  itemRenderers = input<{ [name: string]: AngularItemRenderer<any> } | undefined>();
  /** The services that the widgets read, such as a Markdown parser. */
  dependencies = input<Dependencies | undefined>();
  /** Replaces the text for the user in the place of a page that has an error. */
  errorView = input<AppErrorView | undefined>();
  /** Replaces the text for the user in the place of one widget that has an error. */
  widgetErrorView = input<WidgetErrorView | undefined>();

  protected readonly widgetSet = injectAppWidgetSet();

  private readonly root: HTMLElement = inject(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly source = computed(() => {
    const runtime = this.runtime();
    return runtime && createAppViewSource(runtime);
  });
  /** The runtime is no signal, so each change of it writes this one. */
  private readonly runtimeChange = signal(0);
  private readonly state = computed(() => {
    this.runtimeChange();
    return this.source()?.getState();
  });
  /** `false` before the first draw too. */
  private readonly isInDocument = signal(false);
  /**
   * The number of the visit of the elements in the document: `1` for the first one, `2` after they
   * left it and came back. `undefined` before the runtime starts, and while they are out of it.
   */
  private readonly visit = signal<number | undefined>(undefined);
  private visitCount = 0;
  /** The app became hidden or visible while it has a dialog. */
  private readonly visibilityChange = signal(0);

  readonly runtimeView = computed(() => this.runtime()?.view);
  readonly texts = computed(() => this.state()?.texts ?? appTexts(undefined));
  readonly dir = computed(() => this.state()?.dir);

  private readonly formConfigOf = createAppFormConfig(this.widgetSet);
  readonly form = computed(() =>
    this.formConfigOf(
      {
        customWidgetLoaders: this.customWidgetLoaders(),
        itemRenderers: this.itemRenderers(),
        dependencies: this.dependencies(),
      },
      this.runtimeView()?.localization,
    ),
  );

  protected readonly pages = computed(() => this.surfacesOf('page'));

  protected readonly dialogs = computed(() => {
    const view = this.runtimeView();
    return this.surfacesOf('dialog').map((surface) => {
      const { title, id, store } = surface.view;
      const inputs: Omit<AppDialogInputs, 'content'> = {
        titleId: dialogTitleId(surface.view),
        // A dialog needs a name for a screen reader.
        title: title?.trim() ? title : id,
        onClose: () => {
          // The runtime can have closed this dialog, and another one can be open already.
          if (view?.surfaces().some((shown) => shown.store === store)) {
            view.closeDialog();
          }
        },
      };
      return { surface, ...inputs };
    });
  });

  /** The question about unsaved changes. Another question has another identity. */
  protected readonly questions = computed(() => {
    const view = this.runtimeView();
    const question = this.state()?.leaveQuestion;
    const page = this.pages().at(0);
    if (!question || !page) {
      return [];
    }
    const inputs: Omit<AppLeaveDialogInputs, 'texts'> = {
      titleId: leaveTitleId(page.view),
      onAnswer: (answer) => {
        // A question that the runtime ended has no answer any more.
        if (view?.leaveQuestion() === question) {
          view.answerLeave(answer);
        }
      },
    };
    return [{ identity: question, ...inputs }];
  });

  private readonly canDrawDialogs = computed(
    () => this.visit() !== undefined && this.dialogs().length + this.questions().length > 0,
  );
  /**
   * A modal dialog makes the rest of the web page inert, also when nobody sees the dialog. So a dialog
   * of an app in a hidden part of the web page waits until the app is visible. This reads the document
   * when a dialog comes, because the host can hide the app and open a dialog in one task.
   */
  private readonly showsDialogs = computed(() => {
    this.visibilityChange();
    return this.canDrawDialogs() && !isHidden(this.root);
  });
  /** One item while the dialogs can show, and another one for another visit. */
  protected readonly dialogGroups = computed(() =>
    this.showsDialogs() ? [{ visit: this.visit() }] : [],
  );

  private connectedSource: AppViewSource | undefined;
  private endConnection: () => void = () => undefined;

  constructor() {
    const injector = inject(Injector);
    let endFollowing: () => void = () => undefined;

    effect(() => {
      this.source();
      this.isInDocument();
      // The start comes after the draw. It never runs on a server.
      untracked(() => afterNextRender(() => this.updateConnection(), { injector }));
    });

    // Angular tells nothing to a component whose elements leave the document and come back, for
    // example with a `RouteReuseStrategy`. So this always follows the size, not only for a dialog.
    afterNextRender(() => {
      this.isInDocument.set(this.root.isConnected);
      endFollowing = followVisibility(this.root, (isRootHidden) => {
        this.isInDocument.set(this.root.isConnected);
        if (!this.isInDocument()) {
          // Angular runs no effect in a view that is out of the document.
          this.updateConnection();
        } else if (this.canDrawDialogs() && isRootHidden === this.showsDialogs()) {
          this.visibilityChange.update((count) => count + 1);
        }
      });
    });

    inject(DestroyRef).onDestroy(() => {
      endFollowing();
      this.endConnection();
    });
  }

  private surfacesOf(kind: 'page' | 'dialog') {
    return this.state()?.surfaces.filter(({ view }) => view.kind === kind) ?? [];
  }

  private readRuntimeAgain(): void {
    // A widget can change the runtime while Angular checks a template.
    untracked(() => this.runtimeChange.update((count) => count + 1));
  }

  /** Starts the runtime of now, and ends the one of before. Without a change it does nothing. */
  private updateConnection(): void {
    const { isConnected } = this.root;
    if (isConnected !== (this.visit() !== undefined)) {
      this.visit.set(isConnected ? ++this.visitCount : undefined);
    }
    const source = isConnected ? this.source() : undefined;
    if (source === this.connectedSource) {
      return;
    }
    this.connectedSource = source;
    // In the zone, because callbacks of the host run in the start and in the stop.
    this.zone.run(() => {
      try {
        this.endConnection();
        if (source) {
          this.connect(source, this.runtime() as GuiAppRuntime);
        }
      } catch (error) {
        this.errorHandler.handleError(error);
      }
    });
  }

  private connect(source: AppViewSource, runtime: GuiAppRuntime): void {
    let isEnded = false;
    const ends: (() => void)[] = [];
    const end = () => {
      isEnded = true;
      ends.splice(0).forEach((endPart) => endPart());
    };
    this.endConnection = end;
    ends.push(source.subscribe(() => this.readRuntimeAgain()));
    // The runtime can have changed after the last draw.
    this.readRuntimeAgain();
    try {
      ends.push(connectAppRoot(this.root, runtime, this.widgetSet));
    } catch (error) {
      end();
      throw error;
    }
    if (isEnded) {
      // A callback of the host removed the component during the start.
      end();
    }
  }
}

function injectAppWidgetSet(): AppWidgetSet {
  const widgetSet = inject(GOLEMUI_WIDGET_SET) as Partial<AppWidgetSet>;
  if (!widgetSet.dialog || !widgetSet.leaveDialog || !widgetSet.showMessage) {
    throw new Error(
      'WidgetSetAppComponent needs a widget set with `dialog`, `leaveDialog` and `showMessage`. ' +
        'Give an `AppWidgetSet` to `provideWidgetSet`.',
    );
  }
  return widgetSet as AppWidgetSet;
}
