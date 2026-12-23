import type { ChartRenderer, MarkdownParser, UploadService } from '@golemui/gui-components';

// The file value and service types belong to the gui-* elements.
export type {
  ChartContext,
  ChartHandle,
  ChartPick,
  ChartRenderer,
  ChartSelectDetail,
  ChartSpec,
  FileItem,
  FileStatus,
  MarkdownParser,
  RowPickDetail,
  SanitizedHtml,
  UploadService,
} from '@golemui/gui-components';

/**
 * Dependencies are any 3rd party service components may need internally.
 * e.g. a markdown parser for the Markdown component
 *
 * This type lists the dependency keys that the gui components read.
 */
export type Dependencies = {
  /**
   * The markdown parser used by the markdown and markdownText components. Its output is inserted
   * as HTML without sanitizing, see `MarkdownParser`.
   */
  markdown?: MarkdownParser;
  /**
   * The upload transport used by the fileUpload and multiFileUpload components.
   */
  uploadService?: UploadService;
  /**
   * The renderer that draws the chart widgets with the host's charts library, or a function that
   * loads it, so the library loads only when a chart renders. GolemUI ships no renderer: the host
   * writes one, see `ChartRenderer`. Without it a chart shows a message in place of the chart.
   */
  charts?: ChartRenderer | (() => Promise<ChartRenderer>);
};
