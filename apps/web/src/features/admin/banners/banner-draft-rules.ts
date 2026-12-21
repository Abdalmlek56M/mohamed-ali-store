import type { BannerTargetDevice } from "./banner-rules.ts";

export type ArtworkDraft<T> = Partial<Record<BannerTargetDevice, T | null>>;

/** An omitted device keeps its artwork. Null explicitly removes the saved file. */
export async function saveBannerDraft<T, B extends { isActive: boolean }>(
  changes: ArtworkDraft<T>,
  active: boolean,
  actions: {
    save: (active: boolean) => Promise<B>;
    artwork: (banner: B, device: BannerTargetDevice, file: T | null) => Promise<B>;
    applied: (banner: B, device?: BannerTargetDevice) => void;
    wasLive: boolean;
    publish: (banner: B) => Promise<B>;
  }
) {
  const devices = (["desktop", "mobile"] as const).filter((device) => changes[device] !== undefined);
  // New or inactive banners must stay private until both uploads succeed.
  const defer = !actions.wasLive && active && devices.length > 0;
  let banner = await actions.save(active && !defer);
  actions.applied(banner);
  for (const device of devices) {
    banner = await actions.artwork(banner, device, changes[device] ?? null);
    actions.applied(banner, device);
  }
  if (defer) {
    banner = await actions.publish(banner);
    actions.applied(banner);
  }
  return banner;
}
