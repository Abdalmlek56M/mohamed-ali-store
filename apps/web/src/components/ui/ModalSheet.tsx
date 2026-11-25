import { Sheet, type SheetProps } from "./Sheet";

export type ModalSheetProps = Omit<SheetProps, "edge"> & { edge: "start" | "end" | "center" };

/** Backward-compatible alias for `Sheet`. */
export function ModalSheet(props: ModalSheetProps) {
  return <Sheet {...props} />;
}
