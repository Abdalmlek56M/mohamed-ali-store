"use client";

import { useState, type ReactNode } from "react";

export interface LatestTab {
  id: string;
  label: string;
  content: ReactNode;
}

/** Temporary non-sliding tab switch until Phase 1 replaces the home page with the dated arrivals list. */
export function LatestTabs({ title, groupLabel, tabs }: { title: string; groupLabel: string; tabs: LatestTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2">
        <h2 className="m-0 type-display-title">{title}</h2>
        <div role="group" aria-label={groupLabel} className="flex gap-1">
          {tabs.map((tab) => {
            const isCurrent = tab.id === active;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isCurrent}
                onClick={() => setActive(tab.id)}
                className={`h-9 rounded-sm border px-3 text-xs font-bold transition-colors duration-150 ${
                  isCurrent ? "border-blue bg-blue-soft text-fg" : "border-line bg-panel text-muted hover:text-fg"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} hidden={tab.id !== active}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}
