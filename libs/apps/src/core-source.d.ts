// The type check of this package reads the source files of `@golemui/core`. They need the
// declarations of the expression parser and the type of `console.warn`. This package has no DOM
// types and no Node types, so it declares them here.

// An import makes this file a module, and a module declares no global name.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../core/src/types/subscript__justin.d.ts" />

interface Console {
  warn(...data: unknown[]): void;
}
// Only a `var` merges with the `console` of a program that has the DOM types or the Node types.
// eslint-disable-next-line no-var
declare var console: Console;
