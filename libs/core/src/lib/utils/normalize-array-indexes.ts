const NUMERIC_INDEX = /(\?\.|\.)(\d+)/g;

/**
 * Converts the numeric dot indexes of an expression to bracket indexes, because the expression
 * parser reads only those. A decimal number, the text in quotes, the text of a template literal
 * and a comment stay as written. A `?.` before a digit is always an index, so a ternary needs the
 * zero of the decimal: `$form.member ? 0.5 : 1`.
 *
 * @param expression - The expression as written.
 * @returns The expression with bracket indexes.
 *
 * @example
 * ```ts
 * normalizeArrayIndexes('$form.teams.1.developers?.0?.name'); // '$form.teams[1].developers?.[0]?.name'
 * normalizeArrayIndexes('$form.total * 0.15'); // '$form.total * 0.15'
 * normalizeArrayIndexes("$errors['users.0.name']"); // "$errors['users.0.name']"
 * ```
 */
export function normalizeArrayIndexes(expression: string): string {
  if (expression.search(NUMERIC_INDEX) === -1) {
    return expression;
  }
  const ranges = textRanges(expression);
  let nextRange = 0;
  return expression.replace(NUMERIC_INDEX, (match, dot: string, digits: string, offset: number) => {
    // The matches come in the order of the expression, so a range before this one is done.
    while (nextRange < ranges.length && ranges[nextRange].end <= offset) {
      nextRange++;
    }
    const isInText = nextRange < ranges.length && ranges[nextRange].start <= offset;
    if (isInText || (dot === '.' && isDecimalPoint(expression, offset))) {
      return match;
    }
    return dot === '?.' ? `?.[${digits}]` : `[${digits}]`;
  });
}

/** A part of an expression that is no code. `end` is the offset after its last character. */
type TextRange = { start: number; end: number };

/**
 * Finds the texts in quotes, the texts of the template literals and the comments, in the order of
 * the expression. The slot `${ }` of a template literal is code, so it is in no range. A part that
 * is not closed ends with the expression.
 */
function textRanges(expression: string): TextRange[] {
  const ranges: TextRange[] = [];
  // One entry for each slot around the offset, the innermost last: the number of its open braces.
  const openBracesOfSlots: number[] = [];
  let offset = 0;
  while (offset < expression.length) {
    const character = expression[offset];
    const innermostSlot = openBracesOfSlots.length - 1;
    let end = offset;
    if (character === "'" || character === '"') {
      end = endOfQuotedText(expression, offset);
    } else if (character === '`') {
      end = endOfTemplateText(expression, offset);
    } else if (character === '/' && expression[offset + 1] === '/') {
      end = endAfter(expression, '\n', offset + 2);
    } else if (character === '/' && expression[offset + 1] === '*') {
      end = endAfter(expression, '*/', offset + 2);
    } else if (character === '{' && innermostSlot >= 0) {
      openBracesOfSlots[innermostSlot]++;
    } else if (character === '}' && innermostSlot >= 0) {
      if (openBracesOfSlots[innermostSlot] > 0) {
        openBracesOfSlots[innermostSlot]--;
      } else {
        // The brace closes the slot, and the text of the template literal continues.
        openBracesOfSlots.pop();
        end = endOfTemplateText(expression, offset);
      }
    }

    if (end === offset) {
      offset++;
      continue;
    }
    ranges.push({ start: offset, end });
    // Only the text of a template literal before a slot ends with a brace.
    if (expression[end - 1] === '{') {
      openBracesOfSlots.push(0);
    }
    offset = end;
  }
  return ranges;
}

function endOfQuotedText(expression: string, start: number): number {
  const quote = expression[start];
  let offset = start + 1;
  while (offset < expression.length && expression[offset] !== quote) {
    // A backslash and the character after it are one character of the text.
    offset += expression[offset] === '\\' ? 2 : 1;
  }
  return Math.min(offset + 1, expression.length);
}

/** The end is after the backtick that closes the template literal, or after the `${` of a slot. */
function endOfTemplateText(expression: string, start: number): number {
  let offset = start + 1;
  while (offset < expression.length) {
    if (expression[offset] === '`') {
      return offset + 1;
    }
    if (expression[offset] === '$' && expression[offset + 1] === '{') {
      return offset + 2;
    }
    offset += expression[offset] === '\\' ? 2 : 1;
  }
  return expression.length;
}

function endAfter(expression: string, endMark: string, from: number): number {
  const position = expression.indexOf(endMark, from);
  return position === -1 ? expression.length : position + endMark.length;
}

// Decides whether the dot at `dotIndex` is the decimal point of a number
// literal ('0.15', '* .5') rather than a path index separator ('teams.1',
// 'teams.1.0', 'item2.0').
function isDecimalPoint(expression: string, dotIndex: number): boolean {
  let i = dotIndex - 1;
  let hasDigitsBefore = false;
  while (i >= 0 && expression[i] >= '0' && expression[i] <= '9') {
    hasDigitsBefore = true;
    i--;
  }
  if (i < 0) {
    // The expression starts with a number ('0.15') or a bare decimal ('.5').
    return true;
  }
  const charBeforeNumber = expression[i];
  if (hasDigitsBefore) {
    // Digits before the dot are a path segment when they follow another dot
    // ('teams.1.0') or an identifier tail ('item2.0'); otherwise they are the
    // integer part of a number literal ('35 * 0.02').
    return !/[\w$.\]]/.test(charBeforeNumber);
  }
  // No digits before the dot: member access on an identifier, call result or
  // index result keeps index behavior ('teams.1'); anything else is a
  // leading-dot decimal ('* .5').
  return !/[\w$)\]]/.test(charBeforeNumber);
}
