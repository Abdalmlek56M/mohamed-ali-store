import {
  Cable,
  CircuitBoard,
  Cpu,
  Fan,
  Gamepad2,
  Gpu,
  HardDrive,
  Headphones,
  Keyboard,
  Laptop,
  MemoryStick,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Wifi,
  Zap,
  type LucideIcon
} from "lucide-react";
import { categoryIconKey, type CategoryIconKey } from "@/lib/category-icon-rules";
import { ICON_STROKE } from "./variants";

const ICONS: Record<CategoryIconKey, LucideIcon> = {
  cpu: Cpu,
  gpu: Gpu,
  motherboard: CircuitBoard,
  ram: MemoryStick,
  storage: HardDrive,
  power: Zap,
  cooling: Fan,
  case: PcCase,
  monitor: Monitor,
  keyboard: Keyboard,
  mouse: Mouse,
  headset: Headphones,
  gamepad: Gamepad2,
  laptop: Laptop,
  network: Wifi,
  cable: Cable,
  accessories: Package
};

/** A category's icon: the one the owner picked in the admin (`icon`), else one guessed from its slug. */
export function CategoryIcon({ slug, icon, size = 20 }: { slug: string; icon?: string | null; size?: number }) {
  const Match = ICONS[categoryIconKey(slug, icon)];
  return <Match size={size} strokeWidth={ICON_STROKE} aria-hidden="true" className="shrink-0" />;
}

/** One icon of the ready set by its key (the admin picker draws every key). */
export function CategoryIconByKey({ iconKey, size = 20 }: { iconKey: CategoryIconKey; size?: number }) {
  const Match = ICONS[iconKey];
  return <Match size={size} strokeWidth={ICON_STROKE} aria-hidden="true" className="shrink-0" />;
}
