/**
 * Shared classes for Counter text inputs, selects and textareas (`brief.md §4.1`):
 * Filled (`--panel-raised`), no top/side border at rest, 2 px bottom line, full 2 px `--blue` outline on focus.
 */
export const FIELD_BASE =
  "w-full rounded-sm border border-border-strong bg-surface px-3.5 text-body font-medium text-text placeholder:text-text-3 transition-colors duration-120 ease-standard hover:border-text-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-3 disabled:text-text-3";

/** Standard 44px single-line field matching `Button` height. */
export const fieldClass = `h-11 ${FIELD_BASE}`;

/** Multi-line textarea field. */
export const textAreaClass = `min-h-24 py-2.5 ${FIELD_BASE}`;
