import type { ComponentType, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

type TileIcon = ComponentType<{ size?: number }>;

interface TileLook {
  icon: TileIcon;
  label: string;
  note?: string;
  badge?: ReactNode;
  selected: boolean;
  compact?: boolean;
  className?: string;
}

const TILE_BASE = "choice-card press relative flex min-w-0 cursor-pointer items-center justify-center rounded-md border border-line bg-panel text-center";
const TILE_FULL = "min-h-[84px] flex-col gap-1.5 px-3 py-3";
const TILE_COMPACT = "min-h-9 gap-1.5 px-2.5 py-1 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']";

const tileClass = ({ compact }: Pick<TileLook, "compact">) => `${TILE_BASE} ${compact ? TILE_COMPACT : TILE_FULL}`;

function TileBody({ icon: TileIconComponent, label, note, badge, selected, compact }: TileLook) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`flex ${compact ? "size-6 max-sm:hidden" : "size-9"} shrink-0 items-center justify-center rounded-sm transition-colors duration-150 ${selected ? "bg-blue text-on-blue" : "bg-panel-raised text-muted"}`}
      >
        <TileIconComponent size={compact ? 14 : 18} />
      </span>
      <span className={`flex items-center justify-center gap-1.5 text-[13px] font-bold leading-snug ${compact ? "whitespace-nowrap" : "flex-wrap"}`}>
        {label}
        {badge}
      </span>
      {note ? <span className="text-xs leading-5 text-muted">{note}</span> : null}
    </>
  );
}

interface ChoiceTileProps extends TileLook {
  onSelect: () => void;
  disabled?: boolean;
}

/** Multi-option choice tile (condition, delivery/pickup, payment method, build visibility) styled with Phase 0 tokens. */
export function ChoiceTile({ onSelect, disabled = false, className = "", ...look }: ChoiceTileProps) {
  return (
    <button type="button" aria-pressed={look.selected} disabled={disabled} onClick={onSelect} className={`${tileClass(look)} ${className}`}>
      <TileBody {...look} />
    </button>
  );
}

interface ChoiceRadioTileProps extends TileLook {
  name: string;
  value: string;
  onSelect: () => void;
}

export function ChoiceRadioTile({ name, value, onSelect, className = "", ...look }: ChoiceRadioTileProps) {
  return (
    <label className={`${tileClass(look)} has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${className}`}>
      <input type="radio" name={name} value={value} checked={look.selected} onChange={onSelect} className="sr-only" />
      <TileBody {...look} />
    </label>
  );
}

interface ChoiceLinkTileProps extends TileLook {
  href: string;
}

export function ChoiceLinkTile({ href, className = "", ...look }: ChoiceLinkTileProps) {
  return (
    <Link href={href} aria-current={look.selected ? "true" : undefined} className={`${tileClass(look)} ${className}`}>
      <TileBody {...look} />
    </Link>
  );
}
