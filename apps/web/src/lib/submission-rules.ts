/** Keep the exact body in the mounted form only. A retry must never pick up new totals. */
export type Submission<T> = {
  signature: string;
  body: T & { idempotencyKey: string };
};

export function newSubmission<T extends object>(signature: string, body: T): Submission<T> {
  return { signature, body: { ...body, idempotencyKey: crypto.randomUUID() } };
}

/** A deterministic signature of the form's ordered fields, not a value sent to the API. */
export function sameSubmission<T>(previous: Submission<T> | null, signature: string) {
  return previous?.signature === signature ? previous : null;
}
