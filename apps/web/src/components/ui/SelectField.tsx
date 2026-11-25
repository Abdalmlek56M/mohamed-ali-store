import { Select, type SelectProps } from "./Select";

/** Backward-compatible alias for `Select`. */
export function SelectField<T extends string>(props: SelectProps<T>) {
  return <Select {...props} />;
}
