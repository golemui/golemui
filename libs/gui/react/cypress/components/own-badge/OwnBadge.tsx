import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/react';
import { BADGE_CLASS } from '@golemui/ui-testing/app-features';

/** The own widget of a host in the tests of a running app: a text in a `span`. */
export function OwnBadge({ widget }: WithWidget) {
  const { templateData } = useDisplayWidget<{ text: string }>(widget as DisplayWidget<string>);
  return <span className={BADGE_CLASS}>{templateData.text}</span>;
}
