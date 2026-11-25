/**
 * Deprecated decorative atmosphere layer from the previous UI.
 * Kept as a no-op until Phases 1–4 remove its imports from page views (`brief.md §3`: no ambient glows or particle/circuit canvases).
 */
export function Atmosphere({ cover }: { cover?: boolean }) {
  return cover ? null : null;
}
