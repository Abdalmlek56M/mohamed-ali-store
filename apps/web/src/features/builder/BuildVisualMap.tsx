"use client";

import { Check, ChevronDown, Cpu, TriangleAlert, Zap } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Progress } from "@/components/ds/Progress";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import {
  buildVisualMapModel,
  type VisualEdgeState,
  type VisualMapEdge,
  type VisualMapNode,
  type VisualNodeStatus
} from "./build-visual-map-rules";
import type { Evaluation, PowerState } from "./builder-summary";
import { powerTone, type CompatibilityStatus } from "./builder-view-rules";
import { PartPhoto } from "./PartPhoto";
import { SlotIcon } from "./SlotIcon";
import type { SlotInfo } from "./SlotList";

interface BuildVisualMapProps {
  slots: readonly SlotInfo[];
  evaluation: Evaluation;
  openSlot: string | null;
  onSelectSlot: (slot: string) => void;
}

const STATUS_TONE: Record<CompatibilityStatus, BadgeTone> = {
  none: "neutral",
  ok: "success",
  warning: "warning",
  conflict: "danger"
};

const NODE_FRAME: Record<VisualNodeStatus, string> = {
  empty: "border-dashed border-border-strong bg-surface-2 hover:border-primary/70 hover:bg-surface",
  picked: "border-solid border-primary/65 bg-surface shadow-sm ring-2 ring-primary/15 hover:border-primary hover:shadow-md",
  warning: "border-solid border-warning bg-surface shadow-sm ring-2 ring-warning/25 hover:bg-warning-soft",
  conflict: "border-solid border-danger bg-surface shadow-sm ring-2 ring-danger/25 hover:bg-danger-soft"
};

const EDGE_STROKE: Record<VisualEdgeState, string> = {
  idle: "stroke-border-strong/70",
  active: "stroke-primary",
  warning: "stroke-warning",
  conflict: "stroke-danger"
};

const PACKET_FILL: Record<VisualEdgeState, string> = {
  idle: "fill-border-strong",
  active: "fill-primary",
  warning: "fill-warning",
  conflict: "fill-danger"
};

const POWER_TEXT: Record<PowerState, string> = {
  ok: "text-success",
  near: "text-warning",
  over: "text-danger",
  noSupply: "text-warning",
  unknown: "text-text-3"
};

function statusDotClass(status: VisualNodeStatus): string {
  if (status === "conflict") return "bg-danger";
  if (status === "warning") return "bg-warning";
  if (status === "picked") return "bg-primary";
  return "bg-border-strong";
}

/** Orthogonal / chamfered PCB trace path between two nodes in 0..100 SVG space. */
function pcbTracePath(edge: VisualMapEdge): string {
  const { x1, y1, x2, y2 } = edge;
  if (x1 === x2 || y1 === y2) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const midY = (y1 + y2) / 2;
  return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
}

function edgeStateForNode(hub: VisualMapNode | null, node: VisualMapNode): VisualEdgeState {
  if (!hub) return node.partsCount > 0 ? "active" : "idle";
  const hubPicked = hub.partsCount > 0;
  const nodePicked = node.partsCount > 0;
  if (!hubPicked && !nodePicked) return "idle";
  if ((node.status === "conflict" || hub.status === "conflict") && (nodePicked || hubPicked)) return "conflict";
  if (node.status === "warning" && (nodePicked || hubPicked)) return "warning";
  if (hubPicked && nodePicked) return "active";
  return "idle";
}

interface NodeCardProps {
  node: VisualMapNode;
  emptyLabel: string;
  onSelect: (slot: string) => void;
  onHover?: (slot: string | null) => void;
  highlighted?: boolean;
  dimmed?: boolean;
  compact?: boolean;
}

function compactModelLabel(label: string | null): string | null {
  if (!label) return null;
  return label
    .replace(/^NVIDIA\s+GeForce\s+/i, "")
    .replace(/^AMD\s+Radeon\s+/i, "")
    .replace(/^Intel\s+Core\s+/i, "Core ")
    .replace(/^AMD\s+Ryzen\s+/i, "Ryzen ");
}

function ArchitectureNode({
  node,
  emptyLabel,
  onSelect,
  onHover,
  highlighted = false,
  dimmed = false,
  compact = false
}: NodeCardProps) {
  const picked = node.partsCount > 0;
  const hubHighlighted = node.isHub;
  const shownLabel = compactModelLabel(node.modelLabel);

  const badge = node.shortBadge ? (
    <span
      dir="ltr"
      className={cx(
        "shrink-0 rounded-full px-2 py-0.5 font-price text-[11px] font-bold leading-none tabular-nums [unicode-bidi:isolate]",
        node.status === "conflict"
          ? "bg-danger-soft text-danger"
          : node.status === "warning"
            ? "bg-warning-soft text-warning"
            : "bg-primary-soft text-link"
      )}
    >
      {node.shortBadge}
    </span>
  ) : null;

  const iconBox = (
    <div className="relative inline-flex shrink-0">
      {picked && node.thumbnailStorageKey ? (
        <PartPhoto
          storageKey={node.thumbnailStorageKey}
          sizes="48px"
          className={cx("rounded-lg border border-border/60", compact ? "size-9" : "size-12")}
        />
      ) : (
        <span
          className={cx(
            "inline-flex items-center justify-center rounded-lg transition-colors duration-200 ease-standard",
            compact ? "size-9" : "size-12",
            picked || hubHighlighted
              ? "bg-primary-soft text-link"
              : "bg-surface text-text-3 group-hover/node:bg-primary-soft/70 group-hover/node:text-link"
          )}
        >
          <SlotIcon slot={node.slot} className={cx("transition-transform duration-200 group-hover/node:scale-110", compact ? "size-4.5" : "size-5.5")} />
        </span>
      )}
      <span
        aria-hidden="true"
        className={cx(
          "absolute -end-1 -top-1 size-2.5 rounded-full ring-2 ring-surface transition-colors duration-200",
          statusDotClass(node.status),
          picked && node.status === "picked" && "animate-signal-pulse"
        )}
      />
    </div>
  );

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onSelect(node.slot)}
        aria-pressed={node.active}
        className={cx(
          "group/node relative z-10 flex min-h-[86px] w-full min-w-0 flex-col justify-between gap-2 rounded-xl border p-2.5 text-start transition-[border-color,box-shadow,background-color,transform] duration-200 ease-standard active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          hubHighlighted && "border-primary/45 shadow-sm",
          NODE_FRAME[node.status],
          node.active && "border-primary ring-4 ring-primary/20"
        )}
      >
        <div className="flex w-full items-center justify-between gap-1.5">
          {iconBox}
          {badge}
        </div>
        <div className="flex w-full min-w-0 flex-col gap-0.5">
          <span className="line-clamp-1 text-caption font-bold leading-snug text-text">{node.name}</span>
          <span dir="auto" className={cx("line-clamp-1 text-[11px] leading-snug", picked ? "font-medium text-text-2" : "text-text-3")}>
            <bdi>{shownLabel ?? emptyLabel}</bdi>
          </span>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(node.slot)}
      onMouseEnter={onHover ? () => onHover(node.slot) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
      onFocus={onHover ? () => onHover(node.slot) : undefined}
      onBlur={onHover ? () => onHover(null) : undefined}
      aria-pressed={node.active}
      className={cx(
        "group/node relative z-10 flex min-h-[86px] w-full min-w-0 items-center gap-2.5 rounded-xl border p-3 text-start transition-[border-color,box-shadow,background-color,transform,opacity] duration-200 ease-standard active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        hubHighlighted && "shadow-sm",
        NODE_FRAME[node.status],
        highlighted && "border-primary shadow-md ring-2 ring-primary/30",
        dimmed && "opacity-75",
        node.active && "border-primary ring-4 ring-primary/20"
      )}
    >
      {iconBox}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-small font-bold leading-tight text-text">{node.name}</span>
          {badge}
        </div>
        <span dir="auto" title={node.modelLabel ?? undefined} className={cx("line-clamp-2 text-caption [overflow-wrap:anywhere]", picked ? "font-medium text-text-2" : "text-text-3")}>
          <bdi>{shownLabel ?? emptyLabel}</bdi>
        </span>
      </div>
    </button>
  );
}

/**
 * Flagship Interactive Hardware PCB Map (Desktop 3x3 + Mobile Hub-and-Spine SVG Circuit):
 * - Chamfered PCB traces with animated bidirectional energy/data pulse packets on BOTH Desktop & Mobile 360px.
 * - Hover/focus bus highlighting illuminates connected hardware lanes in real time.
 * - Live status rings, real thumbnails, short spec badges, wattage rail, and 1-tap slot jump.
 */
export function BuildVisualMap({ slots, evaluation, openSlot, onSelectSlot }: BuildVisualMapProps) {
  const t = useTranslations("builder.map");
  const ts = useTranslations("builder.summary");
  const tp = useTranslations("builder.power");
  const [expanded, setExpanded] = useState(true);
  const [hoveredSlot, setHoveredSlot] = useState<string | null>(null);

  const model = buildVisualMapModel({ slots, evaluation, openSlot });
  const advice = model.powerAdvice;
  const loadPercent =
    advice.estimate !== null && advice.capacity !== null && advice.capacity > 0
      ? Math.round((advice.estimate / advice.capacity) * 100)
      : null;

  const focusSlot = hoveredSlot ?? openSlot;
  const connectedToFocus = new Set<string>();
  if (focusSlot) {
    connectedToFocus.add(focusSlot);
    for (const edge of model.edges) {
      if (edge.from === focusSlot) connectedToFocus.add(edge.to);
      if (edge.to === focusSlot) connectedToFocus.add(edge.from);
    }
  }

  // Group mobile peripheral nodes into 2-column rows so the central SVG PCB spine branches cleanly into every row
  const mobileRows: [VisualMapNode, VisualMapNode | null][] = [];
  for (let i = 0; i < model.peripheralNodes.length; i += 2) {
    mobileRows.push([model.peripheralNodes[i]!, model.peripheralNodes[i + 1] ?? null]);
  }
  const hasAnyActiveMobileBranch = model.peripheralNodes.some((node) => edgeStateForNode(model.hub, node) === "active");

  return (
    <section
      aria-label={t("label")}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-shadow duration-300 ease-standard"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 bg-surface-2/65 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-link max-sm:hidden">
            <Cpu className="size-4.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {model.filledCount > 0 ? (
              <span aria-hidden="true" className="animate-signal-pulse absolute -end-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-surface" />
            ) : null}
          </span>
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate font-display text-h4 font-bold text-text">{t("title")}</h2>
            <p className="truncate text-caption text-text-3">{t("subtitle")}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            dir="ltr"
            hidden={model.filledCount > 0}
            style={{ direction: "ltr", unicodeBidi: "bidi-override" }}
            className="items-center rounded-full bg-surface px-2.5 py-1 font-price text-caption font-bold text-text-2 tabular-nums ring-1 ring-border/70 lg:hidden"
          >
            {model.filledCount}/{model.totalCount}
          </span>
          <Badge
            tone={STATUS_TONE[model.status]}
            icon={model.status === "ok" ? Check : model.status === "none" ? undefined : TriangleAlert}
          >
            {ts(`status.${model.status}`)}
          </Badge>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? t("collapse") : t("expand")}
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface text-text-2 transition-colors duration-200 hover:border-border-strong hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <ChevronDown
              className={cx("size-4 transition-transform duration-200 ease-standard", expanded && "rotate-180")}
              strokeWidth={ICON_STROKE}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Collapsible body */}
      <div
        className={cx(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-standard motion-reduce:transition-none",
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="overflow-hidden">
          <div
            className="flex flex-col gap-4 p-3.5 sm:p-5"
            style={{
              backgroundImage: "radial-gradient(color-mix(in srgb, var(--color-border-strong) 45%, transparent) 1px, transparent 1px)",
              backgroundSize: "18px 18px"
            }}
          >
            {/* Desktop / Tablet: Spatial 3x3 PCB Architecture Map with animated bidirectional signal packets */}
            <div className="relative hidden sm:block">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full rtl:-scale-x-100"
              >
                {model.edges.map((edge, idx) => {
                  const d = pcbTracePath(edge);
                  const active = edge.state === "active";
                  const warningOrConflict = edge.state === "warning" || edge.state === "conflict";
                  const edgeHighlighted = focusSlot !== null && (edge.from === focusSlot || edge.to === focusSlot);
                  const dimmed = focusSlot !== null && !edgeHighlighted && edge.state === "idle";
                  const pulsePathId = `mas-pcb-edge-${idx}`;
                  return (
                    <g key={edge.id} className={cx("transition-opacity duration-200", dimmed && "opacity-35")}>
                      <path
                        id={pulsePathId}
                        d={d}
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                        strokeWidth={active || edgeHighlighted ? 2.6 : 1.75}
                        strokeDasharray={edge.state === "idle" && !edgeHighlighted ? "4 4" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={cx(
                          "transition-colors duration-300 ease-standard",
                          edgeHighlighted && edge.state === "idle" ? "stroke-primary/60" : EDGE_STROKE[edge.state]
                        )}
                      />
                      {active || warningOrConflict ? (
                        <>
                          <path
                            d={d}
                            fill="none"
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={edge.isPowerRail ? 3.4 : 2.6}
                            strokeDasharray="5 11"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={cx(
                              edge.isPowerRail ? "animate-power-flow" : "animate-power-flow-reverse",
                              edge.state === "conflict"
                                ? "stroke-danger opacity-85"
                                : edge.state === "warning"
                                  ? "stroke-warning opacity-85"
                                  : "stroke-cyan opacity-90"
                            )}
                          />
                          <circle r="1.1" className={cx(PACKET_FILL[edge.state], "motion-reduce:hidden")}>
                            <animateMotion dur={edge.isPowerRail ? "1.6s" : "2.2s"} repeatCount="indefinite" path={d} />
                          </circle>
                          {active ? (
                            <circle r="0.85" className="fill-cyan opacity-85 motion-reduce:hidden">
                              <animateMotion dur="2.6s" begin="0.9s" repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" calcMode="linear" path={d} />
                            </circle>
                          ) : null}
                        </>
                      ) : null}
                    </g>
                  );
                })}
              </svg>

              <div className="relative z-10 grid grid-cols-3 grid-rows-3 gap-3.5 md:gap-4">
                {model.gridNodes.map((node) => (
                  <div
                    key={node.slot}
                    style={{ gridRowStart: node.position!.row, gridColumnStart: node.position!.col }}
                    className="min-w-0"
                  >
                    <ArchitectureNode
                      node={node}
                      emptyLabel={t("tapToPick")}
                      onSelect={onSelectSlot}
                      onHover={setHoveredSlot}
                      highlighted={hoveredSlot !== null && connectedToFocus.has(node.slot)}
                      dimmed={hoveredSlot !== null && !connectedToFocus.has(node.slot) && node.status === "empty"}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Mobile (< sm / 360px): Live Animated Central PCB Spine & Branch Traces from Motherboard Hub */}
            <div className="flex flex-col sm:hidden">
              {model.hub ? (
                <div className="relative">
                  <ArchitectureNode node={model.hub} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} compact />
                  {/* Bus connector trunk leaving the Motherboard hub into the central spine */}
                  <div className="flex justify-center" aria-hidden="true">
                    <svg viewBox="0 0 24 22" className="h-5.5 w-6 overflow-visible">
                      <line
                        x1="12"
                        y1="0"
                        x2="12"
                        y2="22"
                        strokeWidth={hasAnyActiveMobileBranch ? 2.5 : 1.75}
                        strokeDasharray={hasAnyActiveMobileBranch ? undefined : "3 3"}
                        className={hasAnyActiveMobileBranch ? "stroke-primary" : "stroke-border-strong"}
                      />
                      {hasAnyActiveMobileBranch ? (
                        <>
                          <line
                            x1="12"
                            y1="0"
                            x2="12"
                            y2="22"
                            strokeWidth="2.5"
                            strokeDasharray="4 8"
                            className="animate-power-flow stroke-cyan"
                          />
                          <circle cx="12" cy="4" r="2.5" className="fill-primary motion-reduce:hidden">
                            <animate attributeName="cy" values="2;20" dur="1.2s" repeatCount="indefinite" />
                          </circle>
                        </>
                      ) : null}
                      <circle
                        cx="12"
                        cy="2"
                        r="3"
                        className={model.hub.partsCount > 0 ? "fill-primary" : "fill-border-strong"}
                      />
                    </svg>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col">
                {mobileRows.map(([firstNode, secondNode], rowIdx) => {
                  const firstState = edgeStateForNode(model.hub, firstNode);
                  const secondState = secondNode ? edgeStateForNode(model.hub, secondNode) : "idle";
                  const rowActive = firstState === "active" || secondState === "active";
                  const isLast = rowIdx === mobileRows.length - 1;
                  return (
                    <div key={firstNode.slot} className="grid grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)] items-stretch pb-2.5 last:pb-0">
                      <div className="min-w-0">
                        <ArchitectureNode node={firstNode} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} compact />
                      </div>

                      {/* Central animated PCB spine + left/right bus branches */}
                      <div className="relative flex items-center justify-center" aria-hidden="true">
                        <svg viewBox="0 0 28 100" preserveAspectRatio="none" className="h-[calc(100%+10px)] w-7 overflow-visible rtl:-scale-x-100">
                          {/* Vertical spine */}
                          <line
                            x1="14"
                            y1="0"
                            x2="14"
                            y2={isLast ? 50 : 100}
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={rowActive || hasAnyActiveMobileBranch ? 2.2 : 1.5}
                            strokeDasharray={rowActive || hasAnyActiveMobileBranch ? undefined : "3 4"}
                            className={rowActive || hasAnyActiveMobileBranch ? "stroke-primary/80" : "stroke-border-strong/80"}
                          />
                          {hasAnyActiveMobileBranch ? (
                            <line
                              x1="14"
                              y1="0"
                              x2="14"
                              y2={isLast ? 50 : 100}
                              vectorEffect="non-scaling-stroke"
                              strokeWidth="2.2"
                              strokeDasharray="4 10"
                              className="animate-power-flow stroke-cyan/85"
                            />
                          ) : null}

                          {/* Branch to Start-side card (firstNode) */}
                          <line
                            x1="14"
                            y1="48"
                            x2="0"
                            y2="48"
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={firstState === "active" ? 2.4 : 1.5}
                            strokeDasharray={firstState === "idle" ? "3 3" : undefined}
                            className={EDGE_STROKE[firstState]}
                          />
                          {firstState !== "idle" ? (
                            <circle cx="14" cy="48" r="2.2" className={cx(PACKET_FILL[firstState], "motion-reduce:hidden")}>
                              <animate attributeName="cx" values="14;2;14" dur="1.7s" repeatCount="indefinite" />
                            </circle>
                          ) : null}

                          {/* Branch to End-side card (secondNode) */}
                          {secondNode ? (
                            <>
                              <line
                                x1="14"
                                y1="48"
                                x2="28"
                                y2="48"
                                vectorEffect="non-scaling-stroke"
                                strokeWidth={secondState === "active" ? 2.4 : 1.5}
                                strokeDasharray={secondState === "idle" ? "3 3" : undefined}
                                className={EDGE_STROKE[secondState]}
                              />
                              {secondState !== "idle" ? (
                                <circle cx="14" cy="48" r="2.2" className={cx(PACKET_FILL[secondState], "motion-reduce:hidden")}>
                                  <animate attributeName="cx" values="14;26;14" dur="1.9s" repeatCount="indefinite" />
                                </circle>
                              ) : null}
                            </>
                          ) : null}

                          {/* PCB Junction Via node */}
                          <circle
                            cx="14"
                            cy="48"
                            r="2.8"
                            className={
                              firstState === "conflict" || secondState === "conflict"
                                ? "fill-danger"
                                : firstState === "warning" || secondState === "warning"
                                  ? "fill-warning"
                                  : rowActive
                                    ? "fill-primary"
                                    : "fill-border-strong"
                            }
                          />
                        </svg>
                      </div>

                      <div className="min-w-0">
                        {secondNode ? (
                          <ArchitectureNode node={secondNode} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} compact />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Auxiliary custom slots if the store added any beyond the standard 9 */}
            {model.extraNodes.length > 0 ? (
              <div className="hidden gap-3 sm:grid sm:grid-cols-3">
                {model.extraNodes.map((node) => (
                  <ArchitectureNode key={node.slot} node={node} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} />
                ))}
              </div>
            ) : null}

            {/* Live Wattage & Power Rail Strip */}
            <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface/95 px-3.5 py-2.5 shadow-2xs lg:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-caption font-semibold text-text">
                  <Zap className={cx("size-4 shrink-0", POWER_TEXT[advice.state])} strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{tp("label")}</span>
                </span>
                <span className={cx("flex items-center gap-2 text-caption font-bold", POWER_TEXT[advice.state])}>
                  {advice.estimate === null ? (
                    "—"
                  ) : (
                    <>
                      <span>
                        <bdi className="font-price tabular-nums">{advice.estimate}</bdi>
                        {advice.capacity !== null ? (
                          <>
                            {" / "}
                            <bdi className="font-price tabular-nums">{advice.capacity}</bdi>
                          </>
                        ) : null}{" "}
                        {tp("unit")}
                      </span>
                      {loadPercent !== null ? (
                        <span dir="ltr" className="rounded-xs bg-surface px-1.5 py-0.5 font-price text-[11px] tabular-nums ring-1 ring-border/60">
                          {loadPercent}%
                        </span>
                      ) : null}
                    </>
                  )}
                </span>
              </div>
              <Progress value={model.powerFillPercent} label={tp("meter")} tone={powerTone(advice.state)} />
              <p className={cx("text-caption", POWER_TEXT[advice.state])}>
                {tp(advice.state, { watts: advice.recommended ?? 0 })}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
