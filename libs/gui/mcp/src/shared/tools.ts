import { GET_CONCEPT_TOOL, getConcept } from './get-concept.js';
import { defineTool, type ToolEntry } from './tool.js';

/**
 * Cross-cutting reference tools. `get_concept` explains behavior that spans widgets
 * (conditional rendering, per-state props, the reactive scope).
 */
export const sharedTools: ToolEntry[] = [
  defineTool(GET_CONCEPT_TOOL, (input: { concept: string }) => getConcept(input).markdown),
];
