// ─── Public API ───────────────────────────────────────────────────────────
//
// The end-user surface: the form config type, the dependency types and the form composition
// utils. Building blocks and the types for framework adapters are not exported here. They are
// in `./internals` (see `internals.ts`), and renderer and adapter libraries import them from
// `@golemui/gui-shared/internals`.

// --- form config ---
export type { GuiFormInitConfig } from './lib/form-init-config.js';

// ─── shared (external libs dependency injection) ───
export type {
  ChartContext,
  ChartHandle,
  ChartPick,
  ChartRenderer,
  ChartSelectDetail,
  ChartSpec,
  Dependencies,
  FileItem,
  FileStatus,
  MarkdownParser,
  RowPickDetail,
  SanitizedHtml,
  UploadService,
} from './lib/shared.js';
export type { ExpressionFunction, ExpressionFunctions } from '@golemui/core';

// ─── utils (form composition) ───
export { resolveChunkRefs } from './lib/utils/schema.js';
