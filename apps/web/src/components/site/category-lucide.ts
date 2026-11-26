import { Box, Cable, CircuitBoard, Cpu, Fan, Gamepad2, Gpu, HardDrive, Headphones, Keyboard, Laptop, MemoryStick, Monitor, Mouse, PcCase, Wifi, Zap, type LucideIcon } from "lucide-react";
import type { CategoryIconKey } from "../ui/category-icon-rules";

/** The owner's category icon keys drawn with the design system's one icon set. */
export const CATEGORY_LUCIDE: Record<CategoryIconKey, LucideIcon> = {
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
  accessories: Box
};
