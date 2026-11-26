"use client";

import { useState, type ReactNode } from "react";
import { Tabs } from "@/components/ds/Tabs";

export interface ArrivalTab {
  value: string;
  label: string;
  /** The server-rendered grid of that tab. */
  content: ReactNode;
}

const PREFIX = "arrivals";

/** All / New / Used tabs over grids the server already rendered. */
export function ArrivalTabs({ tabs, label }: { tabs: ArrivalTab[]; label: string }) {
  const [value, setValue] = useState(tabs[0]?.value ?? "");

  return (
    <div className="flex flex-col gap-4">
      <Tabs items={tabs.map(({ value: tabValue, label: tabLabel }) => ({ value: tabValue, label: tabLabel }))} value={value} onValueChange={setValue} label={label} idPrefix={PREFIX} />
      {tabs.map((tab) => (
        <div key={tab.value} role="tabpanel" id={`${PREFIX}-panel-${tab.value}`} aria-labelledby={`${PREFIX}-tab-${tab.value}`} hidden={tab.value !== value}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}
