// TODO: This shouldn't be required. There's something in this project's config that breaks subscript's typings
declare module 'subscript/justin' {
  // AST node types
  export type Identifier = string;
  export type Literal = [undefined, any];
  export type Operation = [string, ...AST[]];
  export type AST = Identifier | Literal | Operation;

  // Evaluator function
  export type Evaluator = (ctx?: any) => any;

  /** Compiles one kind of node: it gets the operands of the node and returns its evaluator. */
  export type Operator = (...operands: any[]) => Evaluator | undefined;

  export function parse(s: string): AST;
  export namespace parse {
    /**
     * Reads the next part of the text. A package can replace it with a function that calls the
     * one before it.
     *
     * @param left - What the parser read before this part, if anything.
     * @param precedence - The function reads only an operator with a higher precedence.
     * @param character - The code of the next character.
     * @param parseRight - Reads the right operand of an operator.
     * @returns The node, or nothing when no operator and no name starts here.
     */
    let step: (
      left: AST | undefined,
      precedence: number,
      character: number,
      parseRight: (precedence?: number, end?: number) => AST | undefined,
    ) => AST | null | undefined;
  }
  /** Throws the `SyntaxError` of the parser at the place that it reads. */
  export function err(message?: string): never;
  export function compile(node: AST): Evaluator;
  /** The operator of each node kind. `compile` reads it when it compiles a node. */
  export const operators: Record<string, Operator | undefined>;
}

declare module 'subscript/eval/access.js' {
  /**
   * Tells whether subscript never reads or calls a member name.
   *
   * @param key - The member name.
   * @returns True for `__*`, `constructor` and `prototype`.
   */
  export function unsafeName(key: unknown): boolean;
}
