export const Debug = {
  log: <T>(value: T, label?: string) => {
    if (label) {
      console.log(label, value);
    } else {
      console.log(value);
    }
    return value;
  },
  /** The `$log` of a form that writes no value to the console. */
  pass: <T>(value: T) => value,
};
