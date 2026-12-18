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
  empty: "border-dashed border-border-strong bg-surface-2 hover:border-primary/65 hover:bg-surface",
  picked: "border-solid border-primary/60 bg-surface shadow-xs ring-2 ring-primary/12 hover:border-primary hover:shadow-sm",
  warning: "border-solid border-warning bg-surface shadow-xs ring-2 ring-warning/25 hover:bg-warning-soft",
  conflict: "border-solid border-danger bg-surface shadow-xs ring-2 ring-danger/25 hover:bg-danger-soft"
};

const EDGE_STROKE: Record<VisualEdgeState, string> = {
  idle: "stroke-border-strong/70",
  active: "stroke-primary",
  warning: "stroke-warning",
  conflict: "stroke-danger"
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

function edgePath(edge: VisualMapEdge): string {
  return `M ${edge.x1} ${edge.y1} L ${edge.x2} ${edge.y2}`;
}

interface NodeCardProps {
  node: VisualMapNode;
  emptyLabel: string;
  onSelect: (slot: string) => void;
  compact?: boolean;
}

function ArchitectureNode({ node, emptyLabel, onSelect, compact = false }: NodeCardProps) {
  const picked = node.partsCount > 0;
  const hubHighlighted = node.isHub;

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
    <div className="relative shrink-0">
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
          statusDotClass(node.status)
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
          hubHighlighted && "shadow-sm",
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
            <bdi>{node.modelLabel ?? emptyLabel}</bdi>
          </span>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(node.slot)}
      aria-pressed={node.active}
      className={cx(
        "group/node relative z-10 flex min-h-[84px] w-full min-w-0 items-center gap-2.5 rounded-xl border p-3 text-start transition-[border-color,box-shadow,background-color,transform] duration-200 ease-standard active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        hubHighlighted && "shadow-sm",
        NODE_FRAME[node.status],
        node.active && "border-primary ring-4 ring-primary/20"
      )}
    >
      {iconBox}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-small font-bold leading-tight text-text">{node.name}</span>
          {badge}
        </div>
        <span dir="auto" className={cx("truncate text-caption", picked ? "font-medium text-text-2" : "text-text-3")}>
          <bdi>{node.modelLabel ?? emptyLabel}</bdi>
        </span>
      </div>
    </button>
  );
}

/**
 * Flagship Interactive PC Architecture Map:
 * - Connects CPU, Cooling, RAM, GPU, Storage, PSU, Case & Fans visually to the central Motherboard hub.
 * - Live status rings, real part thumbnails, short spec pills, animated power-flow rails, and instant slot jump on click.
 * - Collapses into a thumb-friendly 2-column hub & bus diagram on 360px mobile without losing any feature.
 */
export function BuildVisualMap({ slots, evaluation, openSlot, onSelectSlot }: BuildVisualMapProps) {
  const t = useTranslations("builder.map");
  const ts = useTranslations("builder.summary");
  const tp = useTranslations("builder.power");
  const [expanded, setExpanded] = useState(true);

  const model = buildVisualMapModel({ slots, evaluation, openSlot });
  const advice = model.powerAdvice;
  const loadPercent =
    advice.estimate !== null && advice.capacity !== null && advice.capacity > 0
      ? Math.round((advice.estimate / advice.capacity) * 100)
      : null;

  return (
    <section
      aria-label={t("label")}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs transition-shadow duration-300 ease-standard"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-surface-2/60 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-link">
            <Cpu className="size-4.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate font-display text-h4 font-bold text-text">{t("title")}</h2>
            <p className="truncate text-caption text-text-3">{t("subtitle")}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            dir="ltr"
            className="inline-flex items-center rounded-full bg-surface px-2.5 py-1 font-price text-caption font-bold text-text-2 tabular-nums ring-1 ring-border/70 [unicode-bidi:isolate]"
          >
            {model.filledCount} / {model.totalCount}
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
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-surface text-text-2 transition-colors duration-200 hover:border-border-strong hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
          <div className="flex flex-col gap-4 p-3.5 sm:p-5">
            {/* Desktop / Tablet: Spatial 3x3 Architecture Map with live SVG connection lines */}
            <div className="relative hidden sm:block">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full rtl:-scale-x-100"
              >
                {model.edges.map((edge) => {
                  const d = edgePath(edge);
                  const active = edge.state === "active";
                  return (
                    <g key={edge.id}>
                      <path
                        d={d}
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                        strokeWidth={active ? 2.5 : 1.75}
                        strokeDasharray={edge.state === "idle" ? "4 4" : undefined}
                        strokeLinecap="round"
                        className={cx("transition-colors duration-300 ease-standard", EDGE_STROKE[edge.state])}
                      />
                      {active ? (
                        <path
                          d={d}
                          fill="none"
                          vectorEffect="non-scaling-stroke"
                          strokeWidth={edge.isPowerRail ? 3.5 : 2.5}
                          strokeDasharray="6 10"
                          strokeLinecap="round"
                          className="animate-power-flow stroke-primary-hover/85 opacity-80"
                        />
                      ) : null}
                    </g>
                  );
                })}
              </svg>

              <div className="relative z-10 grid grid-cols-3 grid-rows-3 gap-3 md:gap-4">
                {model.gridNodes.map((node) => (
                  <div
                    key={node.slot}
                    style={{ gridRowStart: node.position!.row, gridColumnStart: node.position!.col }}
                    className="min-w-0"
                  >
                    <ArchitectureNode node={node} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} />
                  </div>
                ))}
              </div>
            </div>

            {/* Mobile (360px): Motherboard Hub + 2-column connected hardware bus */}
            <div className="flex flex-col gap-2.5 sm:hidden">
              {model.hub ? (
                <ArchitectureNode node={model.hub} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} compact />
              ) : null}
              <div className="relative grid grid-cols-2 gap-2.5 pt-1">
                {model.peripheralNodes.map((node) => (
                  <ArchitectureNode key={node.slot} node={node} emptyLabel={t("tapToPick")} onSelect={onSelectSlot} compact />
                ))}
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
            <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface-2/75 px-3.5 py-2.5">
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
