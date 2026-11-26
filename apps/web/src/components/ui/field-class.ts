/**
 * Shared classes for Counter text inputs, selects and textareas (`brief.md §4.1`):
 * Filled (`--panel-raised`), no top/side border at rest, 2 px bottom line, full 2 px `--blue` outline on focus.
 */
export const FIELD_BASE =
  "counter-field w-full px-3.5 text-sm font-medium text-fg placeholder:text-muted/80 disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-text";

/** Standard 44px single-line field matching `Button` height. */
export const fieldClass = `h-11 ${FIELD_BASE}`;

/** Multi-line textarea field. */
export const textAreaClass = `min-h-24 py-2.5 ${FIELD_BASE}`;
