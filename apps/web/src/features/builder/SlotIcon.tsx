import { Box, CircuitBoard, Cpu, Fan, Gpu, HardDrive, MemoryStick, PcCase, Snowflake, Zap } from "lucide-react";
import { ICON_STROKE } from "@/components/ds/variants";

/** The icon of a builder slot; a slot the store added later gets a plain box. */
export function SlotIcon({ slot, className }: { slot: string; className?: string }) {
  const props = { className, strokeWidth: ICON_STROKE, "aria-hidden": true as const };
  switch (slot) {
    case "CPU":
      return <Cpu {...props} />;
    case "BOARD":
      return <CircuitBoard {...props} />;
    case "RAM":
      return <MemoryStick {...props} />;
    case "GPU":
      return <Gpu {...props} />;
    case "SSD":
      return <HardDrive {...props} />;
    case "PSU":
      return <Zap {...props} />;
    case "COOL":
      return <Snowflake {...props} />;
    case "CASE":
      return <PcCase {...props} />;
    case "FAN":
      return <Fan {...props} />;
    default:
      return <Box {...props} />;
  }
}
