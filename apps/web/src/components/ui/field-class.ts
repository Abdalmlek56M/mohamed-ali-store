/** Shared classes for text inputs, selects and textareas: 10px radius (`rounded-sm`), crisp outline, unified height. */
export const FIELD_BASE =
  "w-full rounded-sm border border-line-strong bg-canvas px-3.5 text-sm font-normal text-fg placeholder:text-muted hover:border-muted disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-text";

/** Standard 48px single-line field. */
export const fieldClass = `h-12 ${FIELD_BASE}`;

/** Multi-line textarea field. */
export const textAreaClass = `min-h-24 py-2.5 ${FIELD_BASE}`;
