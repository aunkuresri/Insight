import { useEffect, useRef } from "react";
import { getAppConfig } from "@/config/app-config";
import { ADMIN_LEVELS, scaleToLevel, type LocationFilters } from "@/config/layers";
import { whereForLevel } from "@/lib/gis/where";
import { getMapController } from "@/lib/gis/map-controller";
import { useAppStore } from "@/store/app-store";

// SEE ARTIFACTS analytics-map-preview.tsx FOR FULL FILE IF THIS FAILS
export function AnalyticsMapPreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  return (
    <div className="analytics-map-preview">
      <div ref={hostRef} className="analytics-map-preview-host" aria-label="Web map preview" />
    </div>
  );
}
