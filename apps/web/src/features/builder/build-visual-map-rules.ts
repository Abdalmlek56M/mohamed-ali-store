import type { Evaluation } from "./builder-summary.ts";
import { powerAdvice, powerFillPercent, type PowerAdvice } from "./builder-summary.ts";
import { buildStatus, pieceCount, slotSeverities, type CompatibilityStatus, type Severity } from "./builder-view-rules.ts";
import type { SlotInfo } from "./SlotList.tsx";

export type VisualNodeStatus = "empty" | "picked" | "warning" | "conflict";
export type VisualEdgeState = "idle" | "active" | "warning" | "conflict";

export interface GridPosition {
  row: 1 | 2 | 3;
  col: 1 | 2 | 3;
}

export interface VisualMapNode {
  slot: string;
  name: string;
  position: GridPosition | null;
  isHub: boolean;
  status: VisualNodeStatus;
  active: boolean;
  partsCount: number;
  unitCount: number;
  thumbnailStorageKey: string | null;
  modelLabel: string | null;
  shortBadge: string | null;
}

export interface VisualMapEdge {
  id: string;
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  state: VisualEdgeState;
  isPowerRail: boolean;
}

export interface VisualMapModel {
  hub: VisualMapNode | null;
  peripheralNodes: VisualMapNode[];
  gridNodes: VisualMapNode[];
  extraNodes: VisualMapNode[];
  edges: VisualMapEdge[];
  filledCount: number;
  totalCount: number;
  status: CompatibilityStatus;
  powerAdvice: PowerAdvice;
  powerFillPercent: number;
}

/**
 * 3x3 hardware topology centered on BOARD:
 * Row 1: COOL (col 1) | CPU (col 2)   | SSD (col 3)
 * Row 2: GPU  (col 1) | BOARD (col 2) | RAM (col 3)
 * Row 3: CASE (col 1) | PSU (col 2)   | FAN (col 3)
 */
const SLOT_POSITIONS: Readonly<Record<string, GridPosition>> = {
  COOL: { row: 1, col: 1 },
  CPU: { row: 1, col: 2 },
  SSD: { row: 1, col: 3 },
  GPU: { row: 2, col: 1 },
  BOARD: { row: 2, col: 2 },
  RAM: { row: 2, col: 3 },
  CASE: { row: 3, col: 1 },
  PSU: { row: 3, col: 2 },
  FAN: { row: 3, col: 3 }
};

const MOBILE_PERIPHERAL_ORDER = ["CPU", "COOL", "GPU", "RAM", "SSD", "PSU", "CASE", "FAN"] as const;

const COL_X: Record<1 | 2 | 3, number> = { 1: 16, 2: 50, 3: 84 };
const ROW_Y: Record<1 | 2 | 3, number> = { 1: 16, 2: 50, 3: 84 };

const EDGE_DEFINITIONS: readonly { from: string; to: string; isPowerRail?: boolean }[] = [
  { from: "CPU", to: "BOARD" },
  { from: "COOL", to: "CPU" },
  { from: "COOL", to: "BOARD" },
  { from: "RAM", to: "BOARD" },
  { from: "GPU", to: "BOARD" },
  { from: "SSD", to: "BOARD" },
  { from: "PSU", to: "BOARD", isPowerRail: true },
  { from: "CASE", to: "BOARD" },
  { from: "FAN", to: "BOARD" }
];

const FALLBACK_SPEC_LABELS: Readonly<Record<"ar" | "en", Readonly<Record<string, string>>>> = {
  ar: {
    socket: "السوكت",
    cores: "الأنوية",
    threads: "المسارات",
    integrated_gpu: "معالج رسومي مدمج",
    power_w: "الطاقة",
    base_clock: "التردد الأساسي",
    cache: "الذاكرة المؤقتة",
    cooler_included: "مبرد مرفق",
    vram: "الذاكرة",
    vram_type: "نوع الذاكرة",
    gpu_maker: "المصنع",
    length: "الطول",
    fans: "المراوح",
    power_connectors: "وصلات الطاقة",
    memory_type: "نوع الرامات",
    form_factor: "المقاس",
    chipset: "الشريحة",
    memory_slots: "فتحات الرام",
    m2_slots: "فتحات M.2",
    wifi: "واي فاي",
    capacity: "السعة",
    speed: "السرعة",
    modules: "عدد الشرائح",
    latency: "زمن الاستجابة",
    rgb: "إضاءة RGB",
    storage_type: "النوع",
    interface: "الواجهة",
    read_speed: "سرعة القراءة",
    efficiency: "الشهادة",
    modular: "نوع الكابلات",
    fan_size: "حجم المروحة",
    pcie_connectors: "وصلات كرت الشاشة",
    case_size: "حجم الكيسة",
    side_panel: "الجانب",
    fans_included: "المراوح المرفقة",
    max_length: "أقصى طول للكرت",
    tdp: "قدرة التبريد",
    radiator: "حجم الردياتير",
    supported_sockets: "السوكتات المدعومة",
    cooler_type: "النوع"
  },
  en: {
    socket: "Socket",
    cores: "Cores",
    threads: "Threads",
    integrated_gpu: "Integrated GPU",
    power_w: "Power",
    base_clock: "Base clock",
    cache: "Cache",
    cooler_included: "Cooler included",
    vram: "Memory",
    vram_type: "Memory type",
    gpu_maker: "GPU maker",
    length: "Length",
    fans: "Fans",
    power_connectors: "Power connectors",
    memory_type: "Memory type",
    form_factor: "Form factor",
    chipset: "Chipset",
    memory_slots: "Memory slots",
    m2_slots: "M.2 slots",
    wifi: "Wi-Fi",
    capacity: "Capacity",
    speed: "Speed",
    modules: "Modules",
    latency: "Latency (CL)",
    rgb: "RGB",
    storage_type: "Type",
    interface: "Interface",
    read_speed: "Read speed",
    efficiency: "Certification",
    modular: "Modular",
    fan_size: "Fan size",
    pcie_connectors: "GPU connectors",
    case_size: "Case size",
    side_panel: "Side panel",
    fans_included: "Fans included",
    max_length: "Max GPU length",
    tdp: "Cooling TDP",
    radiator: "Radiator",
    supported_sockets: "Supported sockets",
    cooler_type: "Type"
  }
};

/** Resolves a human-readable spec label without ever exposing raw snake_case keys to customers. */
export function resolveBuilderSpecLabel(key: string, specNames: Readonly<Record<string, string>>, locale: string): string {
  const fromMap = specNames[key]?.trim();
  if (fromMap) return fromMap;
  const lang = locale === "ar" ? "ar" : "en";
  const fromFallback = FALLBACK_SPEC_LABELS[lang][key.toLowerCase()];
  if (fromFallback) return fromFallback;
  return key.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Formats raw numeric spec values with proper hardware units while preserving already-unitized values. */
export function formatBuilderSpecValue(key: string, value: string): string {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
  const lower = key.toLowerCase();
  if (lower === "power_w" || lower === "tdp" || lower.includes("power") || lower.includes("watt")) return `${trimmed} W`;
  if (lower === "vram" || lower === "capacity" || lower.includes("_gb")) return `${trimmed} GB`;
  if (lower === "cache" || lower.includes("_mb")) return `${trimmed} MB`;
  if (lower === "speed" || lower.includes("mhz")) return `${trimmed} MHz`;
  if (lower === "base_clock" || lower.includes("ghz")) return `${trimmed} GHz`;
  if (lower === "length" || lower === "max_length" || lower === "fan_size" || lower === "radiator") return `${trimmed} mm`;
  if (lower === "read_speed") return `${trimmed} MB/s`;
  if (lower === "refresh_rate") return `${trimmed} Hz`;
  if (lower === "response_time") return `${trimmed} ms`;
  if (lower === "size") return `${trimmed}"`;
  return trimmed;
}

/** Picks a crisp, short spec badge (e.g. "AM5", "12 GB", "650 W") for a slot's visual map node. */
export function extractSlotShortBadge(
  slot: string,
  held: readonly { quantity: number; item: { specs: Record<string, string> } }[]
): string | null {
  if (held.length === 0) return null;
  const firstSpecs = held[0]?.item.specs ?? {};
  const totalQty = pieceCount(held);

  const pickSpec = (...keys: string[]): string | null => {
    for (const key of keys) {
      const val = firstSpecs[key]?.trim();
      if (val) return formatBuilderSpecValue(key, val);
    }
    return null;
  };

  switch (slot) {
    case "CPU":
      return pickSpec("socket", "base_clock", "power_w");
    case "BOARD": {
      const socket = pickSpec("socket");
      const mem = pickSpec("memory_type");
      if (socket && mem) return `${socket} · ${mem}`;
      return socket ?? mem ?? pickSpec("form_factor", "chipset");
    }
    case "RAM": {
      const capRaw = firstSpecs.capacity?.trim();
      if (capRaw && /^\d+(?:\.\d+)?$/.test(capRaw)) {
        const totalGb = Math.round(Number(capRaw) * totalQty);
        return `${totalGb} GB`;
      }
      return pickSpec("capacity", "memory_type", "speed");
    }
    case "GPU":
      return pickSpec("vram", "vram_type", "power_w");
    case "SSD": {
      const capacities = held
        .map((part) => {
          const cap = part.item.specs.capacity?.trim();
          return cap && /^\d+(?:\.\d+)?$/.test(cap) ? Number(cap) * part.quantity : null;
        })
        .filter((n): n is number => n !== null);
      if (capacities.length > 0 && capacities.length === held.length) {
        const sumGb = Math.round(capacities.reduce((a, b) => a + b, 0));
        return sumGb >= 1000 && sumGb % 1000 === 0 ? `${sumGb / 1000} TB` : `${sumGb} GB`;
      }
      if (held.length > 1) return `×${totalQty}`;
      return pickSpec("capacity", "storage_type", "interface");
    }
    case "PSU":
      return pickSpec("power_w", "efficiency", "modular");
    case "COOL":
      return pickSpec("radiator", "cooler_type", "tdp");
    case "CASE":
      return pickSpec("form_factor", "case_size");
    case "FAN":
      if (totalQty > 1) return `×${totalQty}`;
      return pickSpec("fan_size");
    default: {
      if (totalQty > 1) return `×${totalQty}`;
      for (const [k, v] of Object.entries(firstSpecs)) {
        const formatted = formatBuilderSpecValue(k, v);
        if (formatted && formatted.length <= 16) return formatted;
      }
      return null;
    }
  }
}

function nodeStatus(
  slot: string,
  heldCount: number,
  severity: Severity | undefined,
  advice: PowerAdvice
): VisualNodeStatus {
  if (severity === "conflict") return "conflict";
  if (slot === "PSU" && heldCount > 0 && advice.state === "over") return "conflict";
  if (severity === "warning") return "warning";
  if (slot === "PSU" && (advice.state === "near" || advice.state === "noSupply" || advice.state === "missingCapacity")) return "warning";
  if (slot === "GPU" && advice.state === "unverified") return "warning";
  return heldCount > 0 ? "picked" : "empty";
}

function edgeState(from: VisualMapNode | undefined, to: VisualMapNode | undefined): VisualEdgeState {
  if (!from || !to) return "idle";
  const fromPicked = from.partsCount > 0;
  const toPicked = to.partsCount > 0;
  if (!fromPicked && !toPicked) return "idle";
  if ((fromPicked && from.status === "conflict") || (toPicked && to.status === "conflict")) {
    if (fromPicked && toPicked) return "conflict";
  }
  if (fromPicked && toPicked) {
    if (from.status === "warning" || to.status === "warning") return "warning";
    return "active";
  }
  return "idle";
}

export function buildVisualMapModel({
  slots,
  evaluation,
  openSlot
}: {
  slots: readonly SlotInfo[];
  evaluation: Pick<Evaluation, "parts" | "issues" | "powerEstimateWatts" | "psuCapacityWatts">;
  openSlot: string | null;
}): VisualMapModel {
  const severities = slotSeverities(evaluation.issues);
  const advice = powerAdvice(evaluation);
  const fillPercent = powerFillPercent(advice);
  const status = buildStatus(evaluation);

  const bySlot = new Map<string, VisualMapNode>();
  const extraNodes: VisualMapNode[] = [];

  for (const entry of slots) {
    const held = evaluation.parts.filter((part) => part.slot === entry.slot);
    const position = Object.hasOwn(SLOT_POSITIONS, entry.slot) ? SLOT_POSITIONS[entry.slot]! : null;
    const firstPart = held[0];
    const node: VisualMapNode = {
      slot: entry.slot,
      name: entry.name,
      position,
      isHub: entry.slot === "BOARD",
      status: nodeStatus(entry.slot, held.length, severities.get(entry.slot), advice),
      active: openSlot === entry.slot,
      partsCount: held.length,
      unitCount: pieceCount(held),
      thumbnailStorageKey: firstPart?.item.thumbnailStorageKey ?? null,
      modelLabel: firstPart ? (held.length > 1 ? `${firstPart.item.modelName} (+${held.length - 1})` : firstPart.item.modelName) : null,
      shortBadge: extractSlotShortBadge(entry.slot, held)
    };
    bySlot.set(entry.slot, node);
    if (!position) extraNodes.push(node);
  }

  const hub = bySlot.get("BOARD") ?? null;
  const gridNodes = [...bySlot.values()]
    .filter((node) => node.position !== null)
    .sort((a, b) => (a.position!.row - b.position!.row) || (a.position!.col - b.position!.col));

  const orderedPeripherals: VisualMapNode[] = [];
  for (const slot of MOBILE_PERIPHERAL_ORDER) {
    const node = bySlot.get(slot);
    if (node) orderedPeripherals.push(node);
  }
  for (const node of extraNodes) orderedPeripherals.push(node);

  const edges: VisualMapEdge[] = [];
  for (const def of EDGE_DEFINITIONS) {
    const fromNode = bySlot.get(def.from);
    const toNode = bySlot.get(def.to);
    if (!fromNode?.position || !toNode?.position) continue;
    edges.push({
      id: `${def.from}->${def.to}`,
      from: def.from,
      to: def.to,
      x1: COL_X[fromNode.position.col],
      y1: ROW_Y[fromNode.position.row],
      x2: COL_X[toNode.position.col],
      y2: ROW_Y[toNode.position.row],
      state: edgeState(fromNode, toNode),
      isPowerRail: Boolean(def.isPowerRail)
    });
  }

  const filledCount = new Set(evaluation.parts.map((part) => part.slot)).size;

  return {
    hub,
    peripheralNodes: orderedPeripherals,
    gridNodes,
    extraNodes,
    edges,
    filledCount,
    totalCount: slots.length,
    status,
    powerAdvice: advice,
    powerFillPercent: fillPercent
  };
}
