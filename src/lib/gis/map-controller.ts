/**
 * ArcGIS Maps SDK controller.
 *
 * All @arcgis/core imports are dynamic so this module is safe to parse during
 * SSR. Call `createMapController` only in the browser.
 */

import { getAppConfig } from "@/config/app-config";
import {
  ADMIN_LEVELS,
  deepestFilter,
  type AdminLevel,
  type AdminLevelId,
  type LayerGroupId,
  type LocationFilters,
  scaleToLevel,
} from "@/config/layers";
import { toFieldInfoFromEsri, type FieldInfo } from "@/lib/gis/fields";
import { whereForLevel } from "@/lib/gis/where";
import type { AppliedLegend, EsriRenderer } from "@/lib/symbology/renderers";

type EsriModules = {
  esriConfig: { portalUrl: string; assetsPath: string; request: { timeout: number } };
  WebMap: new (props: unknown) => EsriWebMap;
  MapView: new (props: unknown) => EsriMapView;
  Zoom: new (props: unknown) => { destroy: () => void };
  Home: new (props: unknown) => { destroy: () => void };
  Expand: new (props: unknown) => { content: unknown; destroy: () => void };
  Legend: new (props: unknown) => {
    destroy: () => void;
    layerInfos?: Array<{ layer: unknown }>;
  };
  BasemapGallery: new (props: unknown) => { destroy: () => void };
  LayerList: new (props: unknown) => { destroy: () => void };
  ScaleBar: new (props: unknown) => { destroy: () => void };
  PopupTemplate: new (props: unknown) => unknown;
  jsonUtils: { fromJSON: (json: unknown) => unknown };
};

type EsriWebMap = {
  portalItem?: { title?: string };
  basemap?: unknown;
  load: () => Promise<unknown>;
  allLayers: { toArray: () => EsriLayer[] };
  layers: { toArray: () => EsriLayer[] };
  /** Standalone hosted tables (CSV / table items) — not in allLayers. */
  tables?: { toArray: () => EsriLayer[] };
  destroy?: () => void;
};

export type EsriLayer = {
  id: string;
  title: string;
  type: string;
  visible: boolean;
  opacity: number;
  minScale: number;
  maxScale: number;
  objectIdField?: string;
  globalIdField?: string;
  definitionExpression?: string;
  renderer?: unknown;
  fields?: Array<{ name: string; alias?: string; type: string }>;
  outFields?: string[] | string;
  popupTemplate?: unknown;
  popupEnabled?: boolean;
  queryFeatures: (query: Record<string, unknown>) => Promise<{
    features: EsriFeature[];
    exceededTransferLimit?: boolean;
  }>;
  queryExtent: (query: Record<string, unknown>) => Promise<{ extent: unknown; count: number }>;
  queryFeatureCount: (query: Record<string, unknown>) => Promise<number>;
  createQuery?: () => Record<string, unknown>;
  url?: string;
  load?: () => Promise<unknown>;
  loaded?: boolean;
  listMode?: string;
  isTable?: boolean;
  parent?: { visible?: boolean; type?: string };
  applyEdits?: (edits: {
    updateFeatures?: Array<{ attributes: Record<string, unknown> }>;
  }) => Promise<{ updateFeatureResults?: Array<{ objectId?: number; error?: unknown }> }>;
};

export type EsriFeature = {
  attributes: Record<string, unknown>;
  geometry?: unknown;
};

type EsriMapView = {
  container: HTMLDivElement | string | null;
  map: EsriWebMap;
  scale: number;
  ready: boolean;
  padding: { left: number; right: number; top: number; bottom: number };
  popup: {
    autoOpenEnabled: boolean;
    dockEnabled: boolean;
    dockOptions: unknown;
    defaultPopupTemplateEnabled?: boolean;
    visible?: boolean;
  };
  ui: {
    add: (w: unknown, pos?: string) => void;
    remove: (w: unknown) => void;
    empty: (pos?: string) => void;
    components: string[];
    padding: { left: number; right: number; top: number; bottom: number };
  };
  when: () => Promise<void>;
  goTo: (target: unknown, opts?: unknown) => Promise<unknown>;
  watch: (prop: string, cb: (v: unknown) => void) => { remove: () => void };
  whenLayerView: (layer: EsriLayer) => Promise<{ highlight: (id: unknown) => { remove: () => void } }>;
  hitTest: (e: unknown) => Promise<{ results: Array<{ graphic?: EsriFeature; layer?: EsriLayer }> }>;
  on: (event: string, cb: (e: unknown) => void) => { remove: () => void };
  destroy: () => void;
  viewpoint: { clone: () => unknown };
  extent: unknown;
  animation?: unknown;
};

export type MapFeatureSelectPayload = {
  name: string;
  geometry: unknown;
  info: {
    unitLabel: string;
    areaName: string;
    ancestors: Array<{ label: string; value: string }>;
  };
};

export type MapEvents = {
  onReady?: () => void;
  onScale?: (level: AdminLevelId, scale: number) => void;
  onExtentSettled?: () => void;
  onError?: (message: string) => void;
  onOpenLeftPanel?: () => void;
  onOpenRightPanel?: () => void;
  /** Fired when the user clicks a boundary polygon on the map. */
  onFeatureSelect?: (payload: MapFeatureSelectPayload | null) => void;
};

function isChartLayer(layer: EsriLayer): boolean {
  return /chart/i.test(layer.title || "");
}

async function loadEsri(): Promise<EsriModules> {
  const [
    configMod,
    webmapMod,
    viewMod,
    zoomMod,
    homeMod,
    expandMod,
    legendMod,
    basemapGalleryMod,
    layerListMod,
    scaleMod,
    popupTemplateMod,
    jsonMod,
  ] = await Promise.all([
    import("@arcgis/core/config.js"),
    import("@arcgis/core/WebMap.js"),
    import("@arcgis/core/views/MapView.js"),
    import("@arcgis/core/widgets/Zoom.js"),
    import("@arcgis/core/widgets/Home.js"),
    import("@arcgis/core/widgets/Expand.js"),
    import("@arcgis/core/widgets/Legend.js"),
    import("@arcgis/core/widgets/BasemapGallery.js"),
    import("@arcgis/core/widgets/LayerList.js"),
    import("@arcgis/core/widgets/ScaleBar.js"),
    import("@arcgis/core/PopupTemplate.js"),
    import("@arcgis/core/renderers/support/jsonUtils.js"),
  ]);
  return {
    esriConfig: configMod.default as EsriModules["esriConfig"],
    WebMap: webmapMod.default as unknown as EsriModules["WebMap"],
    MapView: viewMod.default as unknown as EsriModules["MapView"],
    Zoom: zoomMod.default as unknown as EsriModules["Zoom"],
    Home: homeMod.default as unknown as EsriModules["Home"],
    Expand: expandMod.default as unknown as EsriModules["Expand"],
    Legend: legendMod.default as unknown as EsriModules["Legend"],
    BasemapGallery: basemapGalleryMod.default as unknown as EsriModules["BasemapGallery"],
    LayerList: layerListMod.default as unknown as EsriModules["LayerList"],
    ScaleBar: scaleMod.default as unknown as EsriModules["ScaleBar"],
    PopupTemplate: popupTemplateMod.default as unknown as EsriModules["PopupTemplate"],
    jsonUtils: jsonMod as EsriModules["jsonUtils"],
  };
}

export class MapController {
  view: EsriMapView | null = null;
  webmap: EsriWebMap | null = null;
  legendHost: HTMLDivElement | null = null;
  private esriLegendHost: HTMLElement | null = null;
  private esriLegend: {
    destroy: () => void;
    layerInfos?: Array<{ layer: unknown }>;
  } | null = null;
  private legendExpand: { content: unknown; destroy: () => void } | null = null;
  private modules: EsriModules | null = null;
  private originalRenderers = new Map<string, unknown>();
  private originalPopupTemplates = new Map<string, unknown>();
  private filtersAppliedListeners = new Set<() => void>();

  private chartCalloutLayer: {
    removeAll: () => void;
    addMany: (g: unknown[]) => void;
    visible: boolean;
  } | null = null;

  /** Client-side FeatureLayers with joined indicator attrs for pie charts. */
  private joinedChartLayers = new Map<
    string,
    { layer: EsriLayer; originalId: string; originalVisible: boolean }
  >();

  /**
   * Cached centroids (one point per admin unit) for fast chart layer builds.
   * Keyed by source layer id → normalized admin name → { geometry, attrs, name }.
   * Built once per layer; reused on every subsequent chart apply.
   */
  private centroidCache = new Map<
    string,
    Map<string, { geometry: unknown; attrs: Record<string, unknown>; name: string }>
  >();

  private initialViewpoint: unknown = null;
  private handles: Array<{ remove: () => void }> = [];
  private highlightHandle: { remove: () => void } | null = null;
  private widgets: Array<{ destroy: () => void }> = [];
  private filterToggleBtn: HTMLButtonElement | null = null;
  private symbologyToggleBtn: HTMLButtonElement | null = null;
  private clearSelectionBtn: HTMLButtonElement | null = null;
  private onOpenLeft: (() => void) | null = null;
  private onOpenRight: (() => void) | null = null;
  private onClearSelection: (() => void) | null = null;
  private extentOverride: unknown | null = null;

  async init(container: HTMLDivElement, events: MapEvents = {}): Promise<void> {
    const config = getAppConfig();
    const modules = await loadEsri();
    this.modules = modules;

    modules.esriConfig.portalUrl = config.portalUrl;
    modules.esriConfig.assetsPath = `https://js.arcgis.com/${config.arcgisVersion}/@arcgis/core/assets`;
    modules.esriConfig.request.timeout = 90_000;

    if (config.oauthAppId && config.oauthAppId !== "YOUR_ENTERPRISE_APP_ID") {
      const [IdentityManagerMod, OAuthInfoMod] = await Promise.all([
        import("@arcgis/core/identity/IdentityManager.js"),
        import("@arcgis/core/identity/OAuthInfo.js"),
      ]);
      const IdentityManager = IdentityManagerMod.default as {
        registerOAuthInfos: (i: unknown[]) => void;
        checkSignInStatus: (url: string) => Promise<{ token?: string }>;
        getCredential: (url: string) => Promise<{ token?: string }>;
      };
      const OAuthInfo = OAuthInfoMod.default as new (p: unknown) => unknown;

      IdentityManager.registerOAuthInfos([
        new OAuthInfo({
          appId: config.oauthAppId,
          portalUrl: config.portalUrl,
          popup: false,
        }),
      ]);

      try {
        await IdentityManager.checkSignInStatus(config.portalUrl);
      } catch {
        await IdentityManager.getCredential(config.portalUrl);
      }
    }

    const webmap = new modules.WebMap({
      portalItem: { id: config.webmapId, portal: { url: config.portalUrl } },
    });

    const view = new modules.MapView({
      container,
      map: webmap,
      constraints: { snapToZoom: false },
      ui: { components: ["attribution"] },
      popup: {
        autoOpenEnabled: true,
        defaultPopupTemplateEnabled: true,
        dockEnabled: false,
      },
    });

    try {
      if (view.popup) {
        view.popup.autoOpenEnabled = true;
        view.popup.dockEnabled = false;
        view.popup.defaultPopupTemplateEnabled = true;
      }
    } catch {
      /* popup chrome is optional */
    }

    this.webmap = webmap;
    this.view = view;

    try {
      await view.when();
    } catch (err) {
      const message = err instanceof Error ? err.message : "The web map failed to load.";
      events.onError?.(message);
      throw err;
    }

    this.initialViewpoint = view.viewpoint.clone();

    const legendRoot = document.createElement("div");
    legendRoot.className = "map-legend-root";

    const customHost = document.createElement("div");
    customHost.className = "custom-smart-legend";
    this.legendHost = customHost;

    const esriHost = document.createElement("div");
    esriHost.className = "esri-smart-legend-host";
    this.esriLegendHost = esriHost;

    legendRoot.append(customHost, esriHost);

    const esriLegend = new modules.Legend({
      view,
      container: esriHost,
      hideLayersNotInCurrentView: true,
    });
    this.esriLegend = esriLegend;

    const zoom = new modules.Zoom({ view, layout: "horizontal" });
    const home = new modules.Home({ view });

    this.legendExpand = null;

    const basemapGallery = new modules.BasemapGallery({ view });
    const basemapExpand = new modules.Expand({
      view,
      content: basemapGallery,
      expandIcon: "basemap",
      expandTooltip: "Basemap",
      group: "top-left-tools",
      mode: "floating",
    });
    const layerList = new modules.LayerList({ view });
    const layerListExpand = new modules.Expand({
      view,
      content: layerList,
      expandIcon: "layers",
      expandTooltip: "Layers",
      group: "top-left-tools",
      mode: "floating",
    });
    const scaleBar = new modules.ScaleBar({ view, unit: "metric", style: "ruler" });

    view.ui.add(home, "top-left");
    view.ui.add(basemapExpand, "top-left");
    view.ui.add(layerListExpand, "top-left");
    view.ui.add(zoom, "bottom-left");
    view.ui.add(scaleBar, "bottom-right");

    // Clear selection — icon-only, same Esri widget style as Basemap, directly below it
    this.clearSelectionBtn = document.createElement("button");
    this.clearSelectionBtn.type = "button";
    this.clearSelectionBtn.className = "esri-widget esri-widget--button";
    this.clearSelectionBtn.title = "Clear selection";
    this.clearSelectionBtn.setAttribute("aria-label", "Clear selection");
    this.clearSelectionBtn.innerHTML = `<calcite-icon icon="reset" scale="m"></calcite-icon>`;
    this.clearSelectionBtn.addEventListener("click", () => this.onClearSelection?.());
    this.clearSelectionBtn.style.display = "none";
    view.ui.add(this.clearSelectionBtn, "top-left");

    this.onOpenLeft = events.onOpenLeftPanel ?? null;
    this.onOpenRight = events.onOpenRightPanel ?? null;

    this.filterToggleBtn = this.createPanelToggleButton({
      title: "Smart Symbology",
      icon: "classify-pixels",
      onClick: () => this.onOpenLeft?.(),
    });
    this.symbologyToggleBtn = this.createPanelToggleButton({
      title: "Legends",
      icon: "legend",
      onClick: () => this.onOpenRight?.(),
    });
    view.ui.add(this.filterToggleBtn, "top-left");
    view.ui.add(this.symbologyToggleBtn, "top-right");
    this.filterToggleBtn.style.display = "none";
    this.symbologyToggleBtn.style.display = "none";

    this.widgets.push(
      zoom,
      home,
      esriLegend,
      basemapGallery,
      basemapExpand,
      layerList,
      layerListExpand,
      scaleBar,
    );

    // Ensure Boundary/Chart feature layers are listable + queryable (web map may hide children)
    for (const layer of this.allDataLayers()) {
      try {
        const anyLayer = layer as EsriLayer & { listMode?: string; isTable?: boolean };
        // Show geometry layers in the LayerList (groups still nest them)
        if (/boundary|chart/i.test(layer.title || "")) {
          anyLayer.listMode = "show";
        }
        // Keep hosted tables out of the operational layer list noise
        if (anyLayer.isTable || /csv/i.test(layer.title || "")) {
          anyLayer.listMode = anyLayer.listMode || "hide";
        }
      } catch {
        /* listMode optional */
      }
    }

    for (const layer of this.featureLayers()) {
      this.originalRenderers.set(layer.id, layer.renderer);
      this.originalPopupTemplates.set(layer.id, layer.popupTemplate ?? null);

      // Ensure group parents are visible so children can draw
      try {
        const parent = (layer as EsriLayer & { parent?: { visible?: boolean; type?: string } }).parent;
        if (parent && parent.type === "group") parent.visible = true;
      } catch {
        /* parent optional */
      }

      try {
        layer.outFields = ["*"];
      } catch {
        /* ignore */
      }

      if (isChartLayer(layer)) {
        layer.popupEnabled = false;
        continue;
      }

      layer.popupEnabled = true;
      layer.visible = true;
      if (layer.definitionExpression === "1=0") {
        layer.definitionExpression = "1=1";
      }
    }

    this.handles.push(
      view.watch("scale", () => {
        if (!this.view) return;
        events.onScale?.(scaleToLevel(this.view.scale), this.view.scale);
      }),
    );

    // Extent/stationary can toggle several times while ArcGIS settles layers.
    // Debounce analytics refreshes so each pan/zoom produces one update instead of
    // repeatedly setting analyticsLoading and making the KPI cards flash.
    let extentRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    let lastExtentRefreshKey = "";
    this.handles.push(
      view.watch("stationary", (stationary) => {
        if (!this.view || !stationary) return;
        // Scale has its own watcher; don't emit it again from stationary changes.
        if (extentRefreshTimer) clearTimeout(extentRefreshTimer);
        extentRefreshTimer = setTimeout(() => {
          extentRefreshTimer = null;
          if (!this.view) return;
          const extent = this.view.extent as {
            xmin?: number; ymin?: number; xmax?: number; ymax?: number;
          } | null;
          const key = extent
            ? [extent.xmin, extent.ymin, extent.xmax, extent.ymax]
                .map((v) => Number.isFinite(v) ? Number(v).toFixed(4) : "")
                .join(":")
            : "";
          // ArcGIS may toggle stationary repeatedly while layers draw. Only refresh
          // analytics when the settled map extent actually changed.
          if (!key || key === lastExtentRefreshKey) return;
          lastExtentRefreshKey = key;
          events.onExtentSettled?.();
        }, 300);
      }),
    );
    this.handles.push({
      remove: () => {
        if (extentRefreshTimer) clearTimeout(extentRefreshTimer);
        extentRefreshTimer = null;
      },
    });

    events.onScale?.(scaleToLevel(view.scale), view.scale);

    this.handles.push(
      view.on("click", (event) => {
        void this.handleMapClick(event, events);
      }),
    );

    events.onReady?.();
  }

  private createPanelToggleButton(opts: {
    title: string;
    icon: string;
    onClick: () => void;
  }): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "esri-widget esri-widget--button map-panel-toggle-btn";
    btn.title = opts.title;
    btn.setAttribute("aria-label", opts.title);
    btn.innerHTML = `<calcite-icon icon="${opts.icon}" scale="s"></calcite-icon>`;
    btn.addEventListener("click", () => opts.onClick());
    return btn;
  }

  syncLegendFilter(applied: { boundary: AppliedLegend | null; chart: AppliedLegend | null }): void {
    if (!this.esriLegend) return;

    const bothApplied = Boolean(applied.boundary && applied.chart);
    if (bothApplied) {
      this.esriLegend.layerInfos = [];
      if (this.esriLegendHost) this.esriLegendHost.style.display = "none";
      return;
    }

    const layers = this.featureLayers().filter((layer) => {
      const isChart = isChartLayer(layer);
      if (isChart && applied.chart) return false;
      if (!isChart && applied.boundary) return false;
      return true;
    });

    this.esriLegend.layerInfos = layers.map((layer) => ({ layer }));
    if (this.esriLegendHost) {
      this.esriLegendHost.style.display = layers.length ? "" : "none";
    }
  }

  featureLayers(): EsriLayer[] {
    if (!this.webmap) return [];
    return this.webmap.allLayers.toArray().filter((layer) => layer.type === "feature");
  }

  /** Geometry feature layers + standalone tables (hosted CSV tables live here). */
  allDataLayers(): EsriLayer[] {
    if (!this.webmap) return [];
    const byId = new Map<string, EsriLayer>();
    const accept = (layer: EsriLayer) => {
      const t = String(layer.type || "").toLowerCase();
      // feature / table / csv / subtype-group tables used as hosted tables
      if (t === "feature" || t === "table" || t === "csv" || t === "subtype-group") return true;
      // any layer that can be queried (covers enterprise table variants)
      if (typeof layer.queryFeatures === "function") return true;
      return false;
    };
    for (const layer of this.webmap.allLayers.toArray()) {
      if (accept(layer)) {
        byId.set(layer.id || layer.title || String(byId.size), layer);
      }
    }
    try {
      const tables = this.webmap.tables?.toArray?.() ?? [];
      for (const layer of tables) {
        byId.set(layer.id || layer.title || String(byId.size), layer);
      }
    } catch {
      /* tables collection optional */
    }
    return Array.from(byId.values());
  }

  findLayer(title: string): EsriLayer | null {
    const wanted = title.trim().toLowerCase();
    const norm = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .replace(/\.csv$/i, "")
        .replace(/[\s_\-]+/g, "");
    const wantedNorm = norm(wanted);
    const layers = this.allDataLayers();
    const exact = layers.find((layer) => (layer.title || "").trim().toLowerCase() === wanted);
    if (exact) return exact;
    // with/without .csv
    const alt = wanted.endsWith(".csv") ? wanted.slice(0, -4) : `${wanted}.csv`;
    const altHit = layers.find((layer) => (layer.title || "").trim().toLowerCase() === alt);
    if (altHit) return altHit;
    const byNorm = layers.find((layer) => norm(layer.title || "") === wantedNorm);
    if (byNorm) return byNorm;
    // Soft match only for tables (CSV / table items) — never for Boundary/Chart titles
    const isTableLookup = /csv|table/i.test(wanted);
    if (isTableLookup) {
      const soft = layers.find((layer) => {
        const t = (layer.title || "").trim().toLowerCase();
        if (/\b(boundary|chart)\b/i.test(t)) return false;
        return t.includes(wanted) || wanted.includes(t) || norm(t).includes(wantedNorm);
      });
      if (soft) return soft;
    }
    return null;
  }

  layersFor(group: LayerGroupId, levelId: AdminLevelId | "all"): EsriLayer[] {
    const levels = levelId === "all" ? ADMIN_LEVELS : ADMIN_LEVELS.filter((l) => l.id === levelId);
    const found: EsriLayer[] = [];
    for (const level of levels) {
      const layer = this.findLayer(level.layerTitles[group]);
      if (layer) found.push(layer);
    }
    return found;
  }

  schemaOf(layer: EsriLayer): FieldInfo[] {
    return toFieldInfoFromEsri(layer.fields ?? []);
  }

  /**
   * Apply attribute updates to a hosted FeatureLayer.
   * Keep ArcGIS layer edits behind the controller API used by data-update flows.
   */
  async applyEdits(
    layer: EsriLayer,
    updates: Array<{ attributes: Record<string, unknown> }>,
  ): Promise<{ updated: number }> {
    if (typeof layer.applyEdits !== "function") {
      throw new Error(`Layer "${layer.title || layer.id || "unknown"}" does not expose ArcGIS applyEdits().`);
    }
    if (!updates.length) return { updated: 0 };

    // ArcGIS FeatureLayer.applyEdits expects Graphic instances, not plain
    // { attributes } objects. Passing plain objects causes the SDK to throw
    // "e.toJSON is not a function" before the request reaches the service.
    const GraphicMod = await import("@arcgis/core/Graphic.js");
    const Graphic = GraphicMod.default as unknown as new (props: unknown) => {
      attributes: Record<string, unknown>;
      toJSON: () => unknown;
    };
    const updateGraphics = updates.map((feature) => new Graphic({
      attributes: { ...feature.attributes },
    }));
    const result = await layer.applyEdits({ updateFeatures: updateGraphics });
    const featureResults = result.updateFeatureResults ?? [];
    const failures = featureResults.filter((item) => item.error);
    if (failures.length) {
      const first = failures[0].error as { message?: string; details?: string[] } | string;
      const message =
        typeof first === "string"
          ? first
          : first?.message || first?.details?.join("; ") || "ArcGIS rejected one or more feature edits.";
      throw new Error(`${failures.length} of ${updates.length} feature edits failed: ${message}`);
    }

    // Do not report the requested edit count as success when ArcGIS returns no
    // per-feature results. That can falsely say values were saved when the
    // hosted service did not confirm any updates.
    if (!featureResults.length) {
      throw new Error("ArcGIS returned no per-feature edit results; the hosted-layer update could not be confirmed.");
    }
    return { updated: featureResults.length };
  }

  /** Subscribe to completed main-map filter applications. */
  onFiltersApplied(cb: () => void): () => void {
    this.filtersAppliedListeners.add(cb);
    return () => this.filtersAppliedListeners.delete(cb);
  }

  /** Copy the main map's live renderers, filters and joined chart layers to an independent map. */
  async cloneSymbologyTo(target: {
    allLayers: { toArray: () => EsriLayer[] };
    layers: { add?: (layer: unknown) => void };
  }): Promise<void> {
    const norm = (title?: string) => (title || "").trim().toLowerCase();
    const byTitle = new Map<string, EsriLayer>();
    for (const layer of target.allLayers.toArray()) {
      if (layer.type === "feature") byTitle.set(norm(layer.title), layer);
    }

    // Joined pie-chart layers are client-side layers created only on the main map.
    if (this.joinedChartLayers.size) {
      const featureLayerMod = await import("@arcgis/core/layers/FeatureLayer.js");
      const FeatureLayer = featureLayerMod.default as unknown as new (props: unknown) => EsriLayer;
      for (const entry of this.joinedChartLayers.values()) {
        const title = entry.layer.title;
        const existing = byTitle.get(norm(title));
        const source = entry.layer as EsriLayer & {
          geometryType?: string;
          spatialReference?: unknown;
          renderer?: { clone?: () => unknown };
          fields?: Array<{ name: string; type: string; alias?: string }>;
          source?: { toArray?: () => Array<{ clone?: () => unknown }> };
        };
        // Keep an existing preview layer, but refresh its renderer/visibility below.
        // New clones must start with the full client-side feature collection, not
        // queryFeatures() results constrained by the main map's current filter.
        if (existing) continue;
        try {
          let rawGraphics: Array<{ clone?: () => unknown }> = [];
          try {
            rawGraphics = source.source?.toArray?.() ?? [];
          } catch {
            rawGraphics = [];
          }
          if (!rawGraphics.length) {
            // Fallback for SDK versions that do not expose the client-side source
            // collection: temporarily remove the definition expression while the
            // source layer is hidden, then restore its exact state.
            const previousExpression = entry.layer.definitionExpression;
            const previousVisible = entry.layer.visible;
            let resultFeatures: EsriFeature[] = [];
            try {
              entry.layer.visible = false;
              entry.layer.definitionExpression = "1=1";
              const result = await entry.layer.queryFeatures({
                where: "1=1",
                outFields: ["*"],
                returnGeometry: true,
              });
              resultFeatures = result.features || [];
            } finally {
              entry.layer.definitionExpression = previousExpression;
              entry.layer.visible = previousVisible;
            }
            rawGraphics = resultFeatures;
          }
          const graphics = rawGraphics.map((feature) => {
            const candidate = feature as unknown as { clone?: () => unknown };
            return typeof candidate.clone === "function" ? candidate.clone() : feature;
          });
          if (!graphics.length) continue;
          const clone = new FeatureLayer({
            source: graphics,
            objectIdField: source.objectIdField,
            fields: (source.fields || []).map((field) => ({
              name: field.name, type: field.type, alias: field.alias,
            })),
            geometryType: source.geometryType || "point",
            spatialReference: source.spatialReference,
            renderer: typeof source.renderer?.clone === "function"
              ? source.renderer.clone() : source.renderer,
            title,
            listMode: "hide",
            visible: source.visible,
            opacity: source.opacity,
            minScale: source.minScale,
            maxScale: source.maxScale,
            popupEnabled: false,
          });
          const originalTitle = this.findLayerById(entry.originalId)?.title;
          const destinationOriginal = originalTitle ? byTitle.get(norm(originalTitle)) : undefined;
          const parent = (destinationOriginal as EsriLayer & {
            parent?: { type?: string; layers?: { add?: (layer: unknown) => void } };
          } | undefined)?.parent;
          if (parent?.type === "group" && parent.layers?.add) parent.layers.add(clone);
          else target.layers.add?.(clone);
          byTitle.set(norm(title), clone);
        } catch (error) {
          console.warn("[MapController] Could not copy joined chart layer", title, error);
        }
      }
    }

    for (const source of this.featureLayers()) {
      const destination = byTitle.get(norm(source.title));
      if (!destination) continue;
      const renderer = source.renderer as { clone?: () => unknown } | undefined;
      if (renderer != null) {
        destination.renderer = typeof renderer.clone === "function" ? renderer.clone() : renderer;
      }
      destination.visible = source.visible;
      destination.opacity = source.opacity;
      // The analytics preview owns its own filters. Do not overwrite its
      // definitionExpression with the main map's expression during renderer sync.
      try { (destination as EsriLayer & { refresh?: () => void }).refresh?.(); } catch { /* optional */ }
    }

    // Existing joined chart layers are not part of featureLayers() on the main
    // map because their titles end in "(data)". Keep their styling in sync too.
    for (const entry of this.joinedChartLayers.values()) {
      const destination = byTitle.get(norm(entry.layer.title));
      if (!destination) continue;
      const renderer = entry.layer.renderer as { clone?: () => unknown } | undefined;
      if (renderer != null) {
        destination.renderer = typeof renderer.clone === "function" ? renderer.clone() : renderer;
      }
      destination.visible = entry.layer.visible;
      destination.opacity = entry.layer.opacity;
      try { (destination as EsriLayer & { refresh?: () => void }).refresh?.(); } catch { /* optional */ }
    }
  }

  async applyFilters(filters: LocationFilters): Promise<void> {
    const levelOrder = ADMIN_LEVELS.map((level) => level.id);
    const deepestIdx = [...levelOrder].map((id, index) => filters[id] ? index : -1)
      .filter((index) => index >= 0).reduce((a, b) => Math.max(a, b), -1);

    for (let index = 0; index < ADMIN_LEVELS.length; index++) {
      const level = ADMIN_LEVELS[index]!;
      const hideCoarser = deepestIdx >= 0 && index < deepestIdx;
      for (const group of ["boundary", "chart"] as LayerGroupId[]) {
        const layer = this.findLayer(level.layerTitles[group]);
        if (!layer) continue;
        const fields = this.schemaOf(layer).map((field) => field.name);
        const expression = hideCoarser ? "1=0" : (whereForLevel(level, filters, fields) || "1=1");
        layer.definitionExpression = expression;
        try { (layer as { refresh?: () => void }).refresh?.(); } catch { /* optional */ }
        const joined = this.joinedChartLayers.get(layer.id);
        if (joined?.layer) {
          const joinedLayer = joined.layer as EsriLayer & { definitionExpression?: string; refresh?: () => void };
          joinedLayer.definitionExpression = expression;
          try { joinedLayer.refresh?.(); } catch { /* optional */ }
          joinedLayer.visible = !hideCoarser;
        }
      }
    }
    await this.zoomToFilters(filters);
    for (const cb of this.filtersAppliedListeners) {
      try { cb(); } catch { /* listener errors must not break filtering */ }
    }
  }

  /**
   * Current map extent used by analytics queries after pan/zoom settles.
   * Returns the ArcGIS Extent instance so spatial queries receive valid geometry.
   */
  currentExtent(): unknown | null {
    return this.extentOverride ?? this.view?.extent ?? null;
  }

  setExtentOverride(extent: unknown | null): void {
    this.extentOverride = extent;
  }

  async zoomToFilters(filters: LocationFilters): Promise<void> {
    if (!this.view) return;
    const deepest = deepestFilter(filters);
    if (!deepest) {
      try { await this.view.goTo({ center: [90.4, 23.7], scale: 7_500_000 }, { duration: 500 }); } catch { /* ignore */ }
      return;
    }
    const value = filters[deepest.id];
    if (value) await this.zoomToName(deepest.id, value);
  }

  async zoomToLevel(levelId: AdminLevelId): Promise<void> {
    if (!this.view) return;
    const level = ADMIN_LEVELS.find((l) => l.id === levelId);
    if (!level) return;
    try {
      await this.view.goTo({ scale: level.viewScale }, { duration: 700 });
    } catch {
      /* ignore */
    }
  }

  async zoomToName(levelId: AdminLevelId, name: string): Promise<void> {
    if (!this.view || !name) return;
    const level = ADMIN_LEVELS.find((l) => l.id === levelId);
    if (!level) return;
    const layer = this.findLayer(level.layerTitles.boundary);
    if (!layer) return;
    const nameField = level.nameField;
    const where = `UPPER(${nameField}) = UPPER('${name.replace(/'/g, "''")}')`;
    try {
      const result = await layer.queryExtent({ where, returnGeometry: true });
      if (result.count > 0 && result.extent) {
        await this.view.goTo(result.extent, { duration: 700 });
      }
    } catch {
      /* ignore */
    }
  }

  async queryAttributes(
    layer: EsriLayer,
    options: {
      where?: string;
      outFields?: string[];
      orderByFields?: string[];
      num?: number;
      returnGeometry?: boolean;
      returnCentroid?: boolean;
      returnDistinctValues?: boolean;
      geometry?: unknown | null;
      ignoreDefinitionExpression?: boolean;
    } = {},
  ): Promise<EsriFeature[]> {
    // Match the working feature-class path: page through results (maxRecordCount safe).
    // When ignoreDefinitionExpression is set, temporarily clear layer filter so joins
    // / symbology can read all attributes even if the map is filtered.
    const prevDef = layer.definitionExpression;
    const clearDef = options.ignoreDefinitionExpression === true;
    if (clearDef) {
      try {
        (layer as { definitionExpression: string | null }).definitionExpression = null;
      } catch {
        try {
          layer.definitionExpression = "1=1";
        } catch {
          /* read-only */
        }
      }
    }

    try {
      const where =
        options.where ||
        (!clearDef ? layer.definitionExpression : null) ||
        "1=1";
      const pageSize = 2000;
      const features: EsriFeature[] = [];
      let start = 0;
      const hardCap = options.num ?? 20_000;
      const geometry = options.geometry ?? null;

      let outFields: string[] | string = options.outFields ?? ["*"];
      let triedStar = outFields === "*" || (Array.isArray(outFields) && outFields.length === 1 && outFields[0] === "*");

      const runPage = async (fields: string[] | string) => {
        const query: Record<string, unknown> = {
          where,
          outFields: fields,
          returnGeometry: options.returnGeometry ?? false,
          returnDistinctValues: options.returnDistinctValues ?? false,
          orderByFields: options.orderByFields,
          num: take,
          start,
        };
        if (options.returnCentroid) query.returnCentroid = true;
        if (geometry) {
          query.geometry = geometry;
          query.spatialRelationship = "intersects";
        }
        return layer.queryFeatures(query);
      };

      // First attempt may fail if outFields lists a field missing on this layer
      // (e.g. adm2_en on a Chart layer) → retry once with "*".
      while (features.length < hardCap) {
        const take = Math.min(pageSize, hardCap - features.length);
        let result: { features?: EsriFeature[]; exceededTransferLimit?: boolean };
        try {
          // rebuild query with current start/take via inline (runPage closes over take/start)
          const query: Record<string, unknown> = {
            where,
            outFields,
            returnGeometry: options.returnGeometry ?? false,
            returnDistinctValues: options.returnDistinctValues ?? false,
            orderByFields: options.orderByFields,
            num: take,
            start,
          };
          if (options.returnCentroid) query.returnCentroid = true;
          if (geometry) {
            query.geometry = geometry;
            query.spatialRelationship = "intersects";
          }
          result = await layer.queryFeatures(query);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!triedStar && (/field name/i.test(msg) || /does not exist/i.test(msg))) {
            outFields = ["*"];
            triedStar = true;
            continue;
          }
          throw err;
        }
        const batch = result.features ?? [];
        features.push(...batch);
        if (!result.exceededTransferLimit || batch.length === 0) break;
        start += batch.length;
      }
      return features;
    } finally {
      if (clearDef) {
        try {
          layer.definitionExpression = prevDef;
        } catch {
          /* restore optional */
        }
      }
    }
  }

  async queryStats(
    layer: EsriLayer,
    stats: Array<{ statisticType: string; onStatisticField: string; outStatisticFieldName: string }>,
    where?: string,
    geometry?: unknown | null,
  ): Promise<Record<string, number>> {
    const query: Record<string, unknown> = {
      where: where || layer.definitionExpression || "1=1",
      outStatistics: stats,
    };
    if (geometry) {
      query.geometry = geometry;
      query.spatialRelationship = "intersects";
    }
    const result = await layer.queryFeatures(query);
    const attrs = result.features?.[0]?.attributes ?? {};
    const out: Record<string, number> = {};
    for (const s of stats) {
      const v = Number(attrs[s.outStatisticFieldName]);
      out[s.outStatisticFieldName] = Number.isFinite(v) ? v : 0;
    }
    return out;
  }

  async queryCount(layer: EsriLayer, where?: string, geometry?: unknown | null): Promise<number> {
    const query: Record<string, unknown> = {
      where: where || layer.definitionExpression || "1=1",
    };
    if (geometry) {
      query.geometry = geometry;
      query.spatialRelationship = "intersects";
    }
    return layer.queryFeatureCount(query);
  }

  /**
   * Click a boundary polygon to drive KPI cards for that area only.
   * Chart layers are ignored. Empty clicks do not clear (use Clear selection).
   */
  private async handleMapClick(event: unknown, events: MapEvents): Promise<void> {
    if (!this.view || !events.onFeatureSelect) return;
    try {
      const response = await this.view.hitTest(event as never);
      const hits = (response?.results ?? []).filter((r) => {
        const layer = r.layer;
        if (!layer) return false;
        if (layer.type && layer.type !== "feature") return false;
        if (isChartLayer(layer)) return false;
        return Boolean(r.graphic);
      });
      if (!hits.length) return;

      const hit = hits[0];
      const layer = hit.layer!;
      const graphic = hit.graphic!;
      const attrs = (graphic.attributes ?? {}) as Record<string, unknown>;

      const title = (layer.title || "").trim().toLowerCase();
      const level =
        ADMIN_LEVELS.find((l) => l.layerTitles.boundary.trim().toLowerCase() === title) ??
        ADMIN_LEVELS.find((l) => title.includes(l.label.toLowerCase()) || title.includes(l.id)) ??
        null;

      let name = "";
      if (level) {
        name = String(attrs[level.nameField] ?? attrs[level.nameField.toLowerCase()] ?? "").trim();
      }
      if (!name) {
        for (const l of [...ADMIN_LEVELS].reverse()) {
          const v = String(attrs[l.nameField] ?? attrs[l.nameField.toLowerCase()] ?? "").trim();
          if (v) {
            name = v;
            break;
          }
        }
      }
      if (!name) {
        for (const [key, val] of Object.entries(attrs)) {
          if (/adm\d_en$/i.test(key) && String(val ?? "").trim()) {
            name = String(val).trim();
            break;
          }
        }
      }
      if (!name) return;

      const rawGeom = graphic.geometry;
      const geometry =
        rawGeom && typeof (rawGeom as { clone?: () => unknown }).clone === "function"
          ? (rawGeom as { clone: () => unknown }).clone()
          : rawGeom;

      const resolvedLevel =
        level ??
        [...ADMIN_LEVELS].reverse().find((l) => String(attrs[l.nameField] ?? "").trim() === name) ??
        null;

      const ancestors: Array<{ label: string; value: string }> = [];
      if (resolvedLevel) {
        for (const parent of ADMIN_LEVELS) {
          if (parent.id === resolvedLevel.id) break;
          const v = String(attrs[parent.nameField] ?? "").trim();
          if (v) ancestors.push({ label: parent.label, value: v });
        }
      }

      await this.highlightFeature(layer, graphic);

      events.onFeatureSelect({
        name,
        geometry: geometry ?? null,
        info: {
          unitLabel: resolvedLevel?.label ?? "Area",
          areaName: name,
          ancestors,
        },
      });
    } catch {
      /* hit-test optional */
    }
  }

  async highlightFeature(layer: EsriLayer, graphic: EsriFeature): Promise<void> {
    if (!this.view) return;
    this.clearHighlight();
    try {
      const layerView = await this.view.whenLayerView(layer);
      const oidField = layer.objectIdField || "OBJECTID";
      const oid = graphic.attributes?.[oidField] ?? graphic.attributes?.objectid;
      this.highlightHandle = layerView.highlight(oid ?? graphic);
    } catch {
      this.highlightHandle = null;
    }
  }

  clearHighlight(): void {
    try {
      this.highlightHandle?.remove();
    } catch {
      /* ignore */
    }
    this.highlightHandle = null;
  }

  setPanelToggleVisibility(opts: { left?: boolean; right?: boolean }): void {
    if (this.filterToggleBtn && typeof opts.left === "boolean") {
      this.filterToggleBtn.style.display = opts.left ? "flex" : "none";
    }
    if (this.symbologyToggleBtn && typeof opts.right === "boolean") {
      this.symbologyToggleBtn.style.display = opts.right ? "flex" : "none";
    }
  }

  /** Show/hide the Clear selection control under the basemap button. */
  setClearSelectionVisible(visible: boolean): void {
    if (!this.clearSelectionBtn) return;
    this.clearSelectionBtn.style.display = visible ? "flex" : "none";
  }

  setOnClearSelection(handler: (() => void) | null): void {
    this.onClearSelection = handler;
  }

  async ensureChartCalloutLayer(): Promise<void> {
    if (this.chartCalloutLayer || !this.webmap || !this.modules) return;
    try {
      const GraphicsLayerMod = await import("@arcgis/core/layers/GraphicsLayer.js");
      const layer = new (GraphicsLayerMod as { default: new (p: unknown) => {
        removeAll: () => void;
        addMany: (g: unknown[]) => void;
        visible: boolean;
      } }).default({ title: "Chart callouts", listMode: "hide" });
      this.chartCalloutLayer = layer;
      (this.webmap.layers as { add?: (l: unknown) => void }).add?.(layer);
    } catch {
      /* optional */
    }
  }

  clearChartCallouts(): void {
    try {
      this.chartCalloutLayer?.removeAll();
    } catch {
      /* ignore */
    }
  }

  /** Remove client-side joined chart layers and restore original chart visibility.
   *  When layerId is set, only that source chart’s client layer is removed.
   */
  clearJoinedChartLayers(layerId?: string): void {
    if (!this.webmap) {
      if (layerId) this.joinedChartLayers.delete(layerId);
      else this.joinedChartLayers.clear();
      return;
    }
    const entries = layerId
      ? ([[layerId, this.joinedChartLayers.get(layerId)] as const]).filter(
          (e): e is [string, { layer: EsriLayer; originalId: string; originalVisible: boolean }] =>
            Boolean(e[1]),
        )
      : [...this.joinedChartLayers.entries()];

    for (const [id, entry] of entries) {
      try {
        // Prefer remove from parent group (where we add client layers)
        const parent = (entry.layer as EsriLayer & {
          parent?: { layers?: { remove?: (l: unknown) => void }; type?: string };
        }).parent;
        if (parent?.type === "group" && parent.layers?.remove) {
          parent.layers.remove(entry.layer);
        } else {
          (this.webmap.layers as { remove?: (l: unknown) => void }).remove?.(entry.layer);
        }
      } catch {
        try {
          (this.webmap.layers as { remove?: (l: unknown) => void }).remove?.(entry.layer);
        } catch {
          /* ignore */
        }
      }
      try {
        const orig = this.findLayerById(entry.originalId);
        if (orig) orig.visible = entry.originalVisible;
      } catch {
        /* ignore */
      }
      this.joinedChartLayers.delete(id);
    }
    if (!layerId) this.joinedChartLayers.clear();
  }

  private findLayerById(id: string): EsriLayer | null {
    if (!this.webmap) return null;
    for (const layer of this.featureLayers()) {
      if (layer.id === id) return layer;
    }
    return null;
  }

  /** Normalize place names so geometry labels match table labels. */
  private normPlace(value: unknown): string {
    let s = String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    s = s.replace(/\bbarishal\b/g, "barisal");
    s = s.replace(/\bchattogram\b/g, "chittagong");
    s = s.replace(/\bbogura\b/g, "bogra");
    s = s.replace(/\bjashore\b/g, "jessore");
    s = s.replace(/\bcumilla\b/g, "comilla");
    return s;
  }

  /**
   * Normalize any geometry-like value to a proper Point instance.
   * Client-side FeatureLayer validation fails when source geometries are plain
   * JSON centroids, missing spatialReference, or non-Point types.
   */
  private async toPointGeometry(
    geom: unknown,
    fallbackSr?: unknown,
  ): Promise<unknown | null> {
    if (!geom) return null;
    try {
      const PointMod = await import("@arcgis/core/geometry/Point.js");
      const Point = (PointMod as { default: new (p: unknown) => unknown }).default;

      const g = geom as {
        type?: string;
        x?: number;
        y?: number;
        longitude?: number;
        latitude?: number;
        spatialReference?: { wkid?: number } | number;
        centroid?: unknown;
      };

      // Already a Point instance with usable coords
      if (
        g.type === "point" &&
        typeof g.x === "number" &&
        Number.isFinite(g.x) &&
        typeof g.y === "number" &&
        Number.isFinite(g.y)
      ) {
        const sr =
          g.spatialReference ??
          (fallbackSr as { wkid?: number } | undefined) ??
          { wkid: 4326 };
        const wkid =
          typeof sr === "number"
            ? sr
            : Number((sr as { wkid?: number })?.wkid) || 4326;
        return new Point({ x: g.x, y: g.y, spatialReference: { wkid } });
      }

      // Nested centroid (some service responses)
      if (g.centroid) {
        return this.toPointGeometry(g.centroid, fallbackSr);
      }

      // Plain {x,y} / {longitude,latitude}
      const x = Number(g.x ?? g.longitude);
      const y = Number(g.y ?? g.latitude);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const sr =
          g.spatialReference ??
          (fallbackSr as { wkid?: number } | undefined) ??
          { wkid: 4326 };
        const wkid =
          typeof sr === "number"
            ? sr
            : Number((sr as { wkid?: number })?.wkid) || 4326;
        return new Point({ x, y, spatialReference: { wkid } });
      }
    } catch {
      /* fall through */
    }
    return null;
  }

  /**
   * Build (once) a point-centroid cache for a chart/boundary layer.
   * One entry per admin unit = union of all polygon parts → centroid.
   * Subsequent chart applies reuse this cache (no re-query / re-centroid).
   * Uses service centroids / geometry (no admin chart-locations JSON required).
   */
  private async ensureCentroidCache(
    layer: EsriLayer,
    keyField: string,
  ): Promise<Map<string, { geometry: unknown; attrs: Record<string, unknown>; name: string }>> {
    const existing = this.centroidCache.get(layer.id);
    if (existing && existing.size > 0) return existing;

    // Service centroids / light geometry query (preferred — fields live on layers)
    // Use "*" — named fields like adm2_en may be missing on some Chart layers
    let features = await this.queryAttributes(layer, {
      where: "1=1",
      outFields: ["*"],
      returnGeometry: false,
      returnCentroid: true,
      ignoreDefinitionExpression: true,
      num: 50_000,
    });

    type Feat = EsriFeature & { centroid?: unknown };
    const pickGeom = (f: Feat): unknown => f.centroid ?? f.geometry ?? null;

    let withGeom = (features as Feat[]).filter((f) => pickGeom(f));
    if (withGeom.length < Math.max(1, Math.floor(features.length * 0.2))) {
      features = await this.queryAttributes(layer, {
        where: "1=1",
        outFields: ["*"],
        returnGeometry: true,
        ignoreDefinitionExpression: true,
        num: 50_000,
      });
      withGeom = (features as Feat[]).filter((f) => f.geometry);
    }

    let toCentroid: ((g: unknown) => unknown) | null = null;
    try {
      const geMod = await import("@arcgis/core/geometry/geometryEngine.js");
      const ge = geMod as {
        centroid?: (g: unknown) => unknown;
        default?: { centroid?: (g: unknown) => unknown };
      };
      toCentroid = ge.centroid ?? ge.default?.centroid ?? null;
    } catch {
      toCentroid = null;
    }

    const layerSr =
      (layer as { spatialReference?: unknown }).spatialReference ??
      (this.view as { spatialReference?: unknown } | null)?.spatialReference ??
      { wkid: 4326 };

    const cache = new Map<
      string,
      { geometry: unknown; attrs: Record<string, unknown>; name: string }
    >();
    for (const f of withGeom) {
      const attrs = { ...(f.attributes ?? {}) };
      let name = "";
      for (const [k, v] of Object.entries(attrs)) {
        if (k.toLowerCase() === keyField.toLowerCase()) {
          name = String(v ?? "").trim();
          break;
        }
      }
      if (!name) continue;
      let geom: unknown = pickGeom(f as Feat);
      if (!geom) continue;
      const gType = (geom as { type?: string }).type;
      if (toCentroid && gType && gType !== "point") {
        try {
          const c = toCentroid(geom);
          if (c) geom = c;
        } catch {
          /* keep */
        }
      }
      // Always materialize a real Point — plain centroid JSON fails FeatureLayer validation
      const point = await this.toPointGeometry(geom, layerSr);
      if (!point) continue;
      const nk = this.normPlace(name);
      if (!cache.has(nk)) {
        cache.set(nk, { geometry: point, attrs, name });
      }
    }

    this.centroidCache.set(layer.id, cache);
    return cache;
  }

  /**
   * Load precomputed chart points from public/chart-locations/{division|district|upazila|union}.json
   * Format: [{ x, y, wkid, adm1_en|adm2_en|… }]
   */
  private async loadChartLocationsFromJson(
    layer: EsriLayer,
    keyField: string,
  ): Promise<Map<string, { geometry: unknown; attrs: Record<string, unknown>; name: string }> | null> {
    const title = (layer.title || "").toLowerCase();
    let level: string | null = null;
    if (title.includes("union")) level = "union";
    else if (title.includes("upazila")) level = "upazila";
    else if (title.includes("district")) level = "district";
    else if (title.includes("division")) level = "division";
    else {
      const kf = keyField.toLowerCase();
      if (kf.includes("adm4") || kf === "union") level = "union";
      else if (kf.includes("adm3") || kf === "upazila") level = "upazila";
      else if (kf.includes("adm2") || kf === "district") level = "district";
      else if (kf.includes("adm1") || kf === "division") level = "division";
    }
    if (!level) return null;

    try {
      const res = await fetch(`/chart-locations/${level}.json`, { cache: "force-cache" });
      if (!res.ok) return null;
      const data = (await res.json()) as Array<Record<string, unknown>>;
      if (!Array.isArray(data) || !data.length) return null;

      const PointMod = await import("@arcgis/core/geometry/Point.js");
      const Point = (PointMod as { default: new (p: unknown) => unknown }).default;

      const nameKeys = [
        keyField,
        "adm4_en",
        "adm3_en",
        "adm2_en",
        "adm1_en",
        "name",
      ];

      const cache = new Map<
        string,
        { geometry: unknown; attrs: Record<string, unknown>; name: string }
      >();

      for (const row of data) {
        const x = Number(row.x ?? row.lon ?? row.longitude ?? row.X);
        const y = Number(row.y ?? row.lat ?? row.latitude ?? row.Y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

        let name = "";
        for (const k of nameKeys) {
          if (!k) continue;
          for (const [rk, rv] of Object.entries(row)) {
            if (rk.toLowerCase() === k.toLowerCase() && rv != null && String(rv).trim()) {
              name = String(rv).trim();
              break;
            }
          }
          if (name) break;
        }
        if (!name) continue;

        const wkid = Number(row.wkid ?? row.spatialReference ?? 4326) || 4326;
        const geometry = new Point({
          x,
          y,
          spatialReference: { wkid },
        });

        const nk = this.normPlace(name);
        if (!cache.has(nk)) {
          cache.set(nk, {
            geometry,
            attrs: { ...row, [keyField]: name },
            name,
          });
        }
      }

      return cache.size ? cache : null;
    } catch {
      return null;
    }
  }

  /** Drop cached centroids (e.g. after web map swap). Chart apply will rebuild. */
  clearCentroidCache(layerId?: string): void {
    if (layerId) {
      this.centroidCache.delete(layerId);
    } else {
      this.centroidCache.clear();
    }
  }

  /**
   * Apply a pie-chart (or any) renderer using joined table values.
   * Builds a client-side FeatureLayer from cached unit centroids so attributes
   * exist on features. First call per layer builds the centroid cache; later
   * calls are fast (no polygon query / union).
   */
  async applyJoinedChartRenderer(options: {
    layer: EsriLayer;
    rendererJson: EsriRenderer;
    rows: Array<Record<string, unknown>>;
    keyField: string;
    valueFields: string[];
    /** Optional size driver field (indicator). When omitted, size = sum of pie slices. */
    sizeField?: string | null;
  }): Promise<void> {
    if (!this.modules || !this.webmap) return;
    const { layer, rows, keyField, valueFields, sizeField } = options;
    // Rebuild centroids when keyField changes (adm2_en vs unit etc.)
    this.centroidCache.delete(layer.id);
    // Clone renderer so we can rewrite size visual variable safely
    const rendererJson = JSON.parse(JSON.stringify(options.rendererJson)) as EsriRenderer;

    // Index joined rows by administrative name fields only.
    const byKey = new Map<string, Record<string, unknown>>();
    const addKey = (k: string, row: Record<string, unknown>) => {
      const nk = this.normPlace(k);
      if (!nk) return;
      const prev = byKey.get(nk);
      if (!prev) {
        byKey.set(nk, row);
        return;
      }
      const merged = { ...prev };
      for (const [fk, fv] of Object.entries(row)) {
        const n = Number(fv);
        if (Number.isFinite(n) && typeof prev[fk] !== "string") {
          const pn = Number(prev[fk]);
          merged[fk] = (Number.isFinite(pn) ? pn : 0) + n;
        }
      }
      byKey.set(nk, merged);
    };
    for (const row of rows) {
      for (const [k, v] of Object.entries(row)) {
        if (k.toLowerCase() === keyField.toLowerCase()) {
          addKey(String(v ?? ""), row);
        }
      }
      for (const alt of ["adm1_en", "adm2_en", "adm3_en", "adm4_en"]) {
        for (const [k, v] of Object.entries(row)) {
          if (k.toLowerCase() === alt.toLowerCase()) {
            addKey(String(v ?? ""), row);
          }
        }
      }
    }

    const vv = (rendererJson.visualVariables as Array<Record<string, unknown>> | undefined) ?? [];
    const sizeVV = vv.find((v) => String(v.type) === "sizeInfo");
    // Explicit size field from Apply panel; never guess from last valueField
    const sizeFieldHint = (sizeField && String(sizeField).trim()) || null;

    const attrNum = (row: Record<string, unknown> | undefined, field: string): number => {
      if (!row || !field) return 0;
      if (field in row) {
        const n = Number(row[field]);
        return Number.isFinite(n) ? Math.max(0, n) : 0;
      }
      const lower = field.toLowerCase();
      for (const [k, v] of Object.entries(row)) {
        if (k.toLowerCase() === lower) {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(0, n) : 0;
        }
      }
      return 0;
    };

    /** Size = selected size field, else sum of pie slice fields. */
    const sizeOf = (hit: Record<string, unknown> | undefined): number => {
      if (!hit) return 0;
      if (sizeFieldHint) return attrNum(hit, sizeFieldHint);
      let total = 0;
      for (const vf of valueFields) total += attrNum(hit, vf);
      return total;
    };

    const cache = await this.ensureCentroidCache(layer, keyField);
    const oidField = layer.objectIdField || "OBJECTID";

    // Only schema fields go into attributes. Spreading full service attrs (dates,
    // nested objects, extra types) is a common cause of FeatureLayer validation errors.
    const allowedAttrKeys = new Set<string>([
      oidField,
      keyField,
      "__chart_size__",
      ...valueFields,
      "adm1_en",
      "adm2_en",
      "adm3_en",
      "adm4_en",
    ]);

    const pickAllowedAttrs = (
      src: Record<string, unknown>,
      overrides: Record<string, unknown>,
    ): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const key of allowedAttrKeys) {
        if (key in overrides) {
          out[key] = overrides[key];
          continue;
        }
        // Case-insensitive lookup from original attrs
        let found: unknown = undefined;
        let foundKey: string | null = null;
        for (const [k, v] of Object.entries(src)) {
          if (k.toLowerCase() === key.toLowerCase()) {
            found = v;
            foundKey = k;
            break;
          }
        }
        if (foundKey == null) continue;
        if (found == null) {
          out[key] = key === oidField || key === "__chart_size__" ? 0 : "";
        } else if (typeof found === "object") {
          // Skip non-primitives (dates as objects, nested blobs, etc.)
          continue;
        } else {
          out[key] = found;
        }
      }
      return out;
    };

    const graphics: unknown[] = [];
    const sizeValues: number[] = [];
    let oid = 1;
    for (const { geometry, attrs, name } of cache.values()) {
      const hit = byKey.get(this.normPlace(name));

      // Baked numeric size — reliable for pieChart size visual variable on client layers
      const chartSize = sizeOf(hit);

      // Skip empty pies (no slice data)
      const hasSlice = valueFields.some((vf) => attrNum(hit, vf) > 0);
      if (!hasSlice && chartSize <= 0) continue;
      if (!hasSlice) continue;

      const overrides: Record<string, unknown> = {
        [oidField]: oid++,
        [keyField]: name,
        __chart_size__: chartSize,
      };
      for (const vf of valueFields) {
        overrides[vf] = attrNum(hit, vf);
      }

      const merged = pickAllowedAttrs(attrs, overrides);

      // Re-confirm geometry is a real Point (cache should already have one)
      const point =
        (await this.toPointGeometry(geometry)) ??
        (await this.toPointGeometry(
          geometry,
          (this.view as { spatialReference?: unknown } | null)?.spatialReference,
        ));
      if (!point) continue;

      sizeValues.push(chartSize);
      graphics.push({
        geometry: point,
        attributes: merged,
      });
    }

    if (!graphics.length) {
      throw new Error(
        `No chart features could be built for "${layer.title || layer.id}". Check joins and filters.`,
      );
    }

    // Rewrite size visual variable to use baked __chart_size__ field (not Arcade).
    // Arcade valueExpression often fails on client-side FeatureLayer graphics → equal sizes.
    let minDataValue = sizeValues.length ? Math.min(...sizeValues) : 0;
    let maxDataValue = sizeValues.length ? Math.max(...sizeValues) : 1;
    if (maxDataValue <= 0) {
      minDataValue = 0;
      maxDataValue = 1;
    } else if (minDataValue === maxDataValue) {
      // Single value → still allow a range so symbols are not collapsed
      minDataValue = 0;
    }
    const minSize = Number(sizeVV?.minSize) || 12;
    const maxSize = Number(sizeVV?.maxSize) || 48;
    const sizeTitle = String(sizeVV?.valueExpressionTitle || sizeVV?.legendOptions || "Size");

    rendererJson.visualVariables = [
      {
        type: "sizeInfo",
        field: "__chart_size__",
        valueExpressionTitle: sizeTitle,
        minDataValue,
        maxDataValue,
        minSize,
        maxSize,
      },
    ];
    // Keep a sensible default size when VV cannot apply
    if (rendererJson.size == null) rendererJson.size = 24;

    // Remove previous joined layer for this source
    this.clearJoinedChartLayers(layer.id);

    const FeatureLayerMod = await import("@arcgis/core/layers/FeatureLayer.js");
    const FeatureLayer = (FeatureLayerMod as { default: new (p: unknown) => EsriLayer }).default;

    const fields: Array<{ name: string; type: string; alias?: string }> = [
      { name: oidField, type: "oid" },
      { name: keyField, type: "string" },
      { name: "__chart_size__", type: "double", alias: "Chart size" },
    ];
    for (const vf of valueFields) {
      if (!fields.some((f) => f.name === vf)) {
        fields.push({ name: vf, type: "double", alias: vf });
      }
    }
    for (const af of ["adm1_en", "adm2_en", "adm3_en", "adm4_en"]) {
      if (!fields.some((f) => f.name === af)) {
        fields.push({ name: af, type: "string" });
      }
    }

    const sampleGeom = (graphics[0] as { geometry?: { spatialReference?: { wkid?: number } } } | undefined)
      ?.geometry;
    const viewSr = (this.view as { spatialReference?: { wkid?: number } } | null)
      ?.spatialReference;
    const rawSr =
      sampleGeom?.spatialReference ??
      (layer as { spatialReference?: { wkid?: number } }).spatialReference ??
      viewSr;
    const wkid = Number(rawSr?.wkid) || 4326;
    // Plain { wkid } object — some API builds reject SpatialReference class instances
    // when constructing client FeatureLayers from source graphics.
    const layerSr = { wkid };

    // Match the existing * Chart layer scale ranges so visibility stays with that level
    const titleLower = (layer.title || "").trim().toLowerCase();
    const levelMatch = ADMIN_LEVELS.find(
      (l) =>
        l.layerTitles.chart.toLowerCase() === titleLower ||
        l.layerTitles.boundary.toLowerCase() === titleLower ||
        titleLower.includes(l.id),
    );
    let minScale = Number(layer.minScale);
    let maxScale = Number(layer.maxScale);
    if (!Number.isFinite(minScale) || minScale < 0) minScale = 0;
    if (!Number.isFinite(maxScale) || maxScale < 0) maxScale = 0;
    if (minScale === 0 && maxScale === 0 && levelMatch) {
      minScale = levelMatch.minScale;
      maxScale = levelMatch.maxScale;
    }

    const renderer = this.modules.jsonUtils.fromJSON(rendererJson);
    // Client pie layer is listMode:hide — LayerList keeps the real * Chart layer only.
    // Used when selected attributes are not present on the source layer.
    const client = new FeatureLayer({
      source: graphics,
      objectIdField: oidField,
      fields,
      geometryType: "point",
      spatialReference: layerSr,
      renderer,
      title: `${layer.title || "Chart"} (data)`,
      listMode: "hide",
      visible: true,
      popupEnabled: true,
      outFields: ["*"],
      opacity: layer.opacity ?? 1,
      minScale,
      maxScale,
    }) as EsriLayer & {
      minScale?: number;
      maxScale?: number;
      visible?: boolean;
      listMode?: string;
      load?: () => Promise<unknown>;
      refresh?: () => void;
    };

    try {
      client.minScale = minScale;
      client.maxScale = maxScale;
      client.visible = true;
      client.listMode = "hide";
    } catch {
      /* ignore */
    }

    const originalVisible = layer.visible;
    // Hide service Chart while pies draw on the (hidden-from-list) client layer
    layer.visible = false;
    try {
      const parent = (layer as EsriLayer & { parent?: { visible?: boolean; type?: string } }).parent;
      if (parent && parent.type === "group") parent.visible = true;
    } catch {
      /* optional */
    }

    // Prefer adding inside the same group as the * Chart layer (not map root)
    let added = false;
    try {
      const parent = (layer as EsriLayer & {
        parent?: {
          type?: string;
          layers?: { add?: (l: unknown) => void };
        };
      }).parent;
      if (parent?.type === "group" && parent.layers?.add) {
        parent.layers.add(client);
        added = true;
      }
    } catch {
      added = false;
    }
    if (!added) {
      (this.webmap.layers as { add?: (l: unknown) => void }).add?.(client);
    }
    try {
      void client.load?.();
      client.refresh?.();
    } catch {
      /* optional */
    }

    this.joinedChartLayers.set(layer.id, {
      layer: client,
      originalId: layer.id,
      originalVisible,
    });

    if (!this.originalRenderers.has(layer.id)) {
      this.originalRenderers.set(layer.id, layer.renderer ?? null);
    }
  }


  applyRenderer(layer: EsriLayer, rendererJson: EsriRenderer): void {
    if (!this.modules) return;
    if (!this.originalRenderers.has(layer.id)) {
      this.originalRenderers.set(layer.id, layer.renderer ?? null);
    }
    try {
      layer.outFields = ["*"];
    } catch {
      /* ignore */
    }
    layer.renderer = this.modules.jsonUtils.fromJSON(rendererJson);
    // Never leave boundary layers hidden after Apply (basemap-only symptom)
    layer.visible = true;
    // Drop definitionExpression that references fields absent on this layer
    // (e.g. adm2_en on a layer without that field → blank map / query errors).
    try {
      const def = String(layer.definitionExpression || "").trim();
      if (!def || def === "1=0") {
        layer.definitionExpression = "1=1";
      } else if (def !== "1=1") {
        const schemaNames = new Set(
          (layer.fields ?? []).map((f) => String(f.name || "").toLowerCase()),
        );
        if (schemaNames.size) {
          const mentioned = def.match(/\b(adm[1-4]_en|unit|custom_unit_code)\b/gi) ?? [];
          const bad = mentioned.some((f) => !schemaNames.has(f.toLowerCase()));
          if (bad) layer.definitionExpression = "1=1";
        }
      }
    } catch {
      /* ignore */
    }
    if (isChartLayer(layer)) {
      layer.popupEnabled = false;
    } else {
      layer.popupEnabled = true;
      if (!layer.popupTemplate && this.originalPopupTemplates.has(layer.id)) {
        layer.popupTemplate = this.originalPopupTemplates.get(layer.id) ?? null;
      }
    }
    try {
      (layer as { refresh?: () => void }).refresh?.();
    } catch {
      /* optional */
    }
  }

  resetRenderers(group?: LayerGroupId): void {
    if (!group || group === "chart") {
      this.clearChartCallouts();
      this.clearJoinedChartLayers();
    }
    for (const layer of this.featureLayers()) {
      if (group) {
        const chart = isChartLayer(layer);
        if (group === "chart" && !chart) continue;
        if (group === "boundary" && chart) continue;
      }
      if (this.originalRenderers.has(layer.id)) {
        layer.renderer = this.originalRenderers.get(layer.id) as EsriLayer["renderer"];
      }
      try {
        (layer as { refresh?: () => void }).refresh?.();
      } catch {
        /* optional */
      }
      if (isChartLayer(layer)) {
        layer.popupEnabled = false;
      } else {
        layer.popupEnabled = true;
      }
    }
  }

  setPadding(padding: Partial<EsriMapView["padding"]>): void {
    if (!this.view) return;
    this.view.padding = { ...this.view.padding, ...padding };
  }

  destroy(): void {
    this.clearHighlight();
    this.clearJoinedChartLayers();
    this.clearCentroidCache();
    for (const h of this.handles) {
      try {
        h.remove();
      } catch {
        /* ignore */
      }
    }
    this.handles = [];
    for (const w of this.widgets) {
      try {
        w.destroy();
      } catch {
        /* ignore */
      }
    }
    this.widgets = [];
    try {
      this.view?.destroy();
    } catch {
      /* ignore */
    }
    this.view = null;
    this.webmap = null;
    this.modules = null;
  }
}

let singleton: MapController | null = null;

export function getMapController(): MapController | null {
  return singleton;
}

export async function createMapController(
  container: HTMLDivElement,
  events: MapEvents = {},
): Promise<MapController> {
  if (singleton) {
    singleton.destroy();
    singleton = null;
  }
  const controller = new MapController();
  singleton = controller;
  await controller.init(container, events);
  return controller;
}

export function clearMapController(): void {
  singleton?.destroy();
  singleton = null;
}

export type { AppliedLegend };
