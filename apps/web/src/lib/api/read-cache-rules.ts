/** Cache public stock, checkout settings and scheduled campaigns at one layer only. */
export function isLiveRead(url: string): boolean {
  const path = new URL(url, "http://localhost").pathname;
  return /^\/api\/v1\/(?:store|catalog|storefront)\//.test(path)
    || /^\/api\/v1\/content\/(?:offers|banners)(?:\/|$)/.test(path);
}
