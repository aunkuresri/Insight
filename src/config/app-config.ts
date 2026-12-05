/**
 * Runtime application configuration.
 *
 * Change portal / web map / branding here (or override at runtime with
 * `window.APP_CONFIG`) to reuse this workbench for a different scenario.
 */

export const APP_CONFIG = {
  portalUrl: "https://dev.esribangladesh.com/portal",
  webmapId: "681e0dc56df3495db7232db5bc84860c",
  /** Set a registered OAuth app id to enable IdentityManager. Leave blank for public web maps. */
  oauthAppId: "", /**"RftqYktNS3HSPyy2",*/
  title: "Insight Hub Dashboard",
  subtitle: "Bangladesh Police",
  /** Optional kicker above the title; leave empty to hide. */
  orgLabel: "",
  defaultMetric: "total_cases",
  defaultAnalyticsGroup: "Crimes",
  rankingRows: 40,
  chartMaxIndicators: 10,
  arcgisVersion: "4.34",
} as const;

export type AppConfig = typeof APP_CONFIG;

declare global {
  interface Window {
    APP_CONFIG?: Partial<AppConfig>;
  }
}

export function getAppConfig(): AppConfig {
  if (typeof window === "undefined") return APP_CONFIG;
  return { ...APP_CONFIG, ...(window.APP_CONFIG ?? {}) } as AppConfig;
}
