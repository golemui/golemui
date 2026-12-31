import type { PageErrorContent, TextDirection, WidgetErrorContent } from '@golemui/apps/internals';

/**
 * The error view of a page or dialog of a component with no `errorView`.
 *
 * @param props - `content`: what the view shows. `dir`: the text direction of the runtime. The view
 * stands outside the form, so it needs its own one. With none, it has the one of the web page.
 */
export function DefaultAppErrorView({
  content,
  dir,
}: {
  content: PageErrorContent;
  dir: TextDirection | undefined;
}) {
  return (
    <div className="gui-app-error" role="alert" dir={dir}>
      <p>{content.text}</p>
      {content.detail === undefined ? null : <pre>{content.detail}</pre>}
    </div>
  );
}

/**
 * The error view of one widget of a component with no `widgetErrorView`. It is no live region: a
 * page with ten broken widgets would interrupt a screen reader ten times.
 *
 * @param props - `content`: what the view shows.
 */
export function DefaultWidgetErrorView({ content }: { content: WidgetErrorContent }) {
  return (
    <div className="gui-app-widget-error">
      <p>{content.text}</p>
      {content.detail === undefined ? null : <pre>{content.detail}</pre>}
    </div>
  );
}
