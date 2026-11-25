import { Field, type FieldProps } from "./Field";

export type TextFieldProps = FieldProps;

/** Backward-compatible alias for `Field`. */
export function TextField(props: FieldProps) {
  return <Field {...props} />;
}
