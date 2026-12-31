import {
  type AppViewSurface,
  connectAppRoot,
  createAppFormConfig,
  createAppViewSource,
  dialogTitleId,
  followVisibility,
  isHidden,
  leaveTitleId,
  numberOf,
} from '@golemui/apps/internals';
import type { FormInitConfig, WithWidget } from '@golemui/core';
import {
  type Component,
  computed,
  defineComponent,
  h,
  onActivated,
  onDeactivated,
  onMounted,
  shallowRef,
  toRaw,
  triggerRef,
  watch,
} from 'vue';
import type {
  AppWidgetSet,
  WidgetSetAppComponent,
  WidgetSetAppProps,
} from './AppComponent.types.js';
import AppSurface from './AppSurface.vue';

/**
 * Makes a component that shows a running app or a running page body with the widgets of one widget
 * set.
 *
 * The host creates the runtime, and the component only shows it: it draws the page and the dialogs,
 * starts the runtime and stops it. The callbacks of the runtime tell the host everything, so the
 * component has no event of its own.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 * @param widgetSet - The widgets of the widget set, and the parts that draw with them.
 * @returns The component.
 *
 * @example
 * export const MyApp = createAppComponent<MyDependencies>({
 *   widgetLoaders,
 *   validators,
 *   dialog: MyDialog,
 *   leaveDialog: MyLeaveDialog,
 *   showMessage,
 * });
 */
export function createAppComponent<Dependencies extends object = object>(
  widgetSet: AppWidgetSet,
): WidgetSetAppComponent<Dependencies> {
  const component = defineComponent({
    name: 'WidgetSetApp',
    props: [
      'runtime',
      'customWidgetLoaders',
      'itemRenderers',
      'dependencies',
      'errorView',
      'widgetErrorView',
    ],
    // The props array has no types. The cast below gives them to the host, and this one to the code.
    setup(untypedProps) {
      const props = untypedProps as WidgetSetAppProps<Dependencies>;
      const root = shallowRef<HTMLElement | null>(null);
      /** `false` before the first draw, and while `<KeepAlive>` has the elements out of the document. */
      const isInDocument = shallowRef(false);
      onMounted(() => (isInDocument.value = true));
      onActivated(() => (isInDocument.value = true));
      onDeactivated(() => (isInDocument.value = false));

      // A host can keep the runtime in a `ref()`, and the prop is then a proxy of the runtime.
      const runtime = computed(() => toRaw(props.runtime));
      const source = computed(() => runtime.value && createAppViewSource(runtime.value));
      /** The runtime is no reactive object, so each change of it triggers this. */
      const runtimeChange = shallowRef();
      const state = computed(() => {
        void runtimeChange.value;
        return source.value?.getState();
      });

      const formConfigOf = createAppFormConfig(widgetSet);
      const form = computed(() => formConfigOf(props, runtime.value?.view.localization));

      const page = computed(() => state.value?.surfaces.find(({ view }) => view.kind === 'page'));
      const dialog = computed(() =>
        state.value?.surfaces.find(({ view }) => view.kind === 'dialog'),
      );
      const question = computed(() => (page.value ? state.value?.leaveQuestion : undefined));

      // A modal dialog makes the rest of the web page inert, also when nobody sees the dialog. So a
      // dialog of an app in a hidden part of the web page waits until the app is visible. This watcher
      // runs before the draw.
      const isAppHidden = shallowRef(false);
      const canDrawDialogs = computed(
        () => isInDocument.value && Boolean(dialog.value || question.value),
      );
      watch(canDrawDialogs, (canDraw, _before, onCleanup) => {
        if (canDraw && root.value) {
          isAppHidden.value = isHidden(root.value);
          onCleanup(
            followVisibility(root.value, (isRootHidden) => (isAppHidden.value = isRootHidden)),
          );
        }
      });

      // The start comes after the draw. Callbacks of the host run in it, and a watcher does not follow
      // what they read.
      watch(
        () => (isInDocument.value ? source.value : undefined),
        (shownSource, _before, onCleanup) => {
          if (!shownSource || !runtime.value || !root.value) {
            return;
          }
          let isEnded = false;
          const ends: (() => void)[] = [];
          const end = () => {
            isEnded = true;
            ends.splice(0).forEach((endPart) => endPart());
          };
          onCleanup(end);
          ends.push(shownSource.subscribe(() => triggerRef(runtimeChange)));
          // The runtime can have changed after the last draw.
          triggerRef(runtimeChange);
          try {
            ends.push(connectAppRoot(root.value, runtime.value, widgetSet));
          } catch (error) {
            end();
            throw error;
          }
          if (isEnded) {
            // A callback of the host removed the component during the start.
            end();
          }
        },
        { flush: 'post' },
      );

      function drawParts() {
        if (!runtime.value || !state.value) {
          return [];
        }
        const { view } = runtime.value;
        const { texts, dir } = state.value;
        const drawSurface = (surface: AppViewSurface) =>
          h(AppSurface, {
            key: surface.key,
            surface,
            texts,
            dir,
            runtimeView: view,
            // The bundle has untyped loaders. The ones of this widget set give Vue components.
            config: form.value.initConfig as FormInitConfig<Component<WithWidget>>,
            validators: form.value.validators,
            errorView: props.errorView,
            widgetErrorView: props.widgetErrorView,
          });

        function drawDialog(dialog: AppViewSurface) {
          const { title, id, store } = dialog.view;
          return h(
            widgetSet.dialog,
            {
              key: dialog.key,
              titleId: dialogTitleId(dialog.view),
              // A dialog needs a name for a screen reader.
              title: title?.trim() ? title : id,
              onClose: () => {
                // The runtime can have closed this dialog, and another one can be open already.
                if (view.surfaces().some((surface) => surface.store === store)) {
                  view.closeDialog();
                }
              },
            },
            () => drawSurface(dialog),
          );
        }

        function drawQuestion(question: { readonly page: string }, page: AppViewSurface) {
          return h(widgetSet.leaveDialog, {
            key: `question:${numberOf(question)}`,
            titleId: leaveTitleId(page.view),
            texts,
            onAnswer: (answer: 'leave' | 'stay') => {
              // A question that the runtime ended has no answer any more.
              if (view.leaveQuestion() === question) {
                view.answerLeave(answer);
              }
            },
          });
        }

        return [
          page.value && drawSurface(page.value),
          canDrawDialogs.value && !isAppHidden.value
            ? h('div', { key: 'dialogs', class: 'gui-app-dialogs', dir }, [
                dialog.value && drawDialog(dialog.value),
                page.value && question.value && drawQuestion(question.value, page.value),
              ])
            : undefined,
          h('div', { key: `messages:${numberOf(runtime.value)}`, class: 'gui-app-messages', dir }),
        ];
      }

      return () => h('div', { ref: root, class: 'gui-app' }, drawParts());
    },
  });

  // The component is written with untyped props. This cast gives the host the typed ones.
  return component as unknown as WidgetSetAppComponent<Dependencies>;
}
