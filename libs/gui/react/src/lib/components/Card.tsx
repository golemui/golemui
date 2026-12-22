import type { LayoutWidget, WithWidget } from '@golemui/core';
import { useLayoutWidget, WidgetRenderer } from '@golemui/react';
import {
  cardClasses,
  cardHeadingTag,
  cardRegions,
  warnCardProblems,
  type CardProps,
} from '@golemui/gui-shared/internals';

/**
 * The card layout widget: the `.gui-card` classes, with the child each of `media`, `body` and
 * `footer` names in its region, and the title and subtitle in the header.
 */
export function Card(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as LayoutWidget;
  const { uid, domId, templateData } = useLayoutWidget<CardProps>(widget);
  const { media, body, footer, problems } = cardRegions(
    widget.uid,
    templateData,
    widget.children,
    templateData.children,
  );
  warnCardProblems(widget.uid, problems);
  const Title = cardHeadingTag(templateData.headingLevel);
  const { title, subtitle } = templateData;

  return (
    <div className="gui-card-field gui-field">
      <div id={domId} className={cardClasses(templateData.variant)}>
        {media ? (
          <div className="gui-card__media" data-cy={`${uid}_media`}>
            <WidgetRenderer widget={media} />
          </div>
        ) : null}
        {title ? (
          <div className="gui-card__header">
            <Title className="gui-card__title" data-cy={`${uid}_title`}>
              {title as string}
            </Title>
            {subtitle ? (
              <p className="gui-card__subtitle" data-cy={`${uid}_subtitle`}>
                {subtitle as string}
              </p>
            ) : null}
          </div>
        ) : null}
        {body ? (
          <div className="gui-card__body" data-cy={`${uid}_body`}>
            <WidgetRenderer widget={body} />
          </div>
        ) : null}
        {footer ? (
          <div className="gui-card__footer" data-cy={`${uid}_footer`}>
            <WidgetRenderer widget={footer} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
