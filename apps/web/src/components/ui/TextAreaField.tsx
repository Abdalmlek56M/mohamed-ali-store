import { TextArea, type TextAreaProps } from "./Field";

export type TextAreaFieldProps = TextAreaProps;

/** Backward-compatible alias for `TextArea`. */
export function TextAreaField(props: TextAreaProps) {
  return <TextArea {...props} />;
}
