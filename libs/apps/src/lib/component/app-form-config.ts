import type { I18nTranslator } from '@golemui/core';
import {
  buildWidgetSetForm,
  type WidgetSetDefinition,
  type WidgetSetFormBundle,
} from '@golemui/core/internals';

/** The props of the component that the form component reads. */
export type AppFormProps = {
  /** The code of the own widgets of the host, by widget type. */
  readonly customWidgetLoaders?: { readonly [type: string]: () => Promise<unknown> };
  /** The views of list items, by the name that a widget uses. */
  readonly itemRenderers?: { readonly [name: string]: unknown };
  /** The services that the widgets read. */
  readonly dependencies?: object;
};

/** One config and what it was made of. */
type KnownConfig = {
  readonly props: AppFormProps;
  readonly localization: I18nTranslator | undefined;
  readonly bundle: WidgetSetFormBundle;
};

/**
 * More than one, because React can render with new props, throw this render away, and render with
 * the props of before.
 */
const MOST_KNOWN_CONFIGS = 4;

/**
 * Gives a function that makes the config of the form component. All pages and dialogs of one
 * component use one config.
 *
 * The form component builds each widget again for a new config object, and the input with the focus
 * loses it. So the function gives the same object while the props are equal, and also when the
 * props of one of the last calls come back. Two maps are equal when they have the same keys and the
 * same values, also as two objects.
 *
 * @param widgetSet - The widget loaders and the default dependencies of the widget set.
 * @returns The function. Each component needs its own.
 */
export function createAppFormConfig(
  widgetSet: WidgetSetDefinition<any, any>,
): (props: AppFormProps, localization: I18nTranslator | undefined) => WidgetSetFormBundle {
  // The last used one is first.
  let knownConfigs: readonly KnownConfig[] = [];

  function newConfig(props: AppFormProps, localization: I18nTranslator | undefined): KnownConfig {
    // Copies, because a host can change its map in place and render again.
    const copies = {
      customWidgetLoaders: { ...props.customWidgetLoaders },
      itemRenderers: { ...props.itemRenderers },
      dependencies: { ...props.dependencies },
    };
    // The definition and the values are in the started store. The form does not read them here.
    const bundle = buildWidgetSetForm(widgetSet, { formDef: {}, ...copies, localization });
    return { props: copies, localization, bundle };
  }

  return (props, localization) => {
    const config =
      knownConfigs.find(
        (known) =>
          known.localization === localization &&
          hasSameEntries(known.props.customWidgetLoaders, props.customWidgetLoaders) &&
          hasSameEntries(known.props.itemRenderers, props.itemRenderers) &&
          hasSameEntries(known.props.dependencies, props.dependencies),
      ) ?? newConfig(props, localization);
    knownConfigs = [config, ...knownConfigs.filter((known) => known !== config)].slice(
      0,
      MOST_KNOWN_CONFIGS,
    );
    return config.bundle;
  };
}

// A template does not check the types, so a host can give `null` for no map.
function hasSameEntries(before?: object | null, now?: object | null): boolean {
  const entriesBefore = new Map<string, unknown>(Object.entries(before ?? {}));
  const entriesNow = Object.entries(now ?? {});
  return (
    entriesBefore.size === entriesNow.length &&
    entriesNow.every(([key, value]) => entriesBefore.has(key) && entriesBefore.get(key) === value)
  );
}
