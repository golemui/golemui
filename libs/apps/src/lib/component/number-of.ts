const numbers = new WeakMap<object, number>();
let lastNumber = 0;

/**
 * Gives an object a number, for a framework that needs a text or a number as the key of an element.
 * Two objects with the same content have two numbers.
 *
 * @param object - The object, for example a runtime or a question about unsaved changes.
 * @returns The same number for the same object, as long as the program runs.
 */
export function numberOf(object: object): number {
  let number = numbers.get(object);
  if (number === undefined) {
    lastNumber += 1;
    number = lastNumber;
    numbers.set(object, number);
  }
  return number;
}
