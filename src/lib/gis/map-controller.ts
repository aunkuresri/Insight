/**
 * ArcGIS Maps SDK controller.
 *
 * All @arcgis/core imports are dynamic so this module is safe to parse during
 * SSR. Call `createMapController` only in the browser.
 *
 * Chart path: client FeatureLayer with joined values. Centroids are cached so
 * repeated Apply does not re-download polygons / run geometryEngine (main lag
 * vs Insight-Hub, which applied pie renderers on layers that already had data).
 */

import { getAppConfig } from "@/config/app-config";
import {
  ADMIN_LEVELS,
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
  layers: { toArray: () => EsriLayer[]; add?: (l: unknown) => void; remove?: (l: unknown) => void };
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
  geometryType?: string;
  queryFeatures: (query: Record<string, unknown>) => Promise<{
    features: EsriFeature[];
    exceededTransferLimit?: boolean;
  }>;
  queryExtent: (query: Record<string, unknown>) => Promise<{ extent: unknown; count: number }>;
  queryFeatureCount: (query: Record<string, unknown>) => Promise<number>;
  createQuery?: () => Record<string, unknown>;
  url?: string;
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

  private chartCalloutLayer: {
    removeAll: () => void;
    addMany: (g: unknown[]) => void;
    visible: boolean;
  } | null = null;

  private joinedChartLayers = new Map<
    string,
    { layer: EsriLayer; originalId: string; originalVisible: boolean }
  >();

  /** Cached chart centroids — avoids polygon re-fetch + union on every Apply. */
  private chartCentroidCache = new Map<
    string,
    {
      where: string;
      keyField: string;
      centroids: Map<string, { name: string; geometry: unknown; attrs: Record<string, unknown> }>;
      spatialReference: unknown;
    }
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

    for (const layer of this.featureLayers()) {
      this.originalRenderers.set(layer.id, layer.renderer);
      this.originalPopupTemplates.set(layer.id, layer.popupTemplate ?? null);
      if (isChartLayer(layer)) {
        layer.popupEnabled = false;
        continue;
      }
      layer.popupEnabled = true;
      if (!layer.outFields || (Array.isArray(layer.outFields) && layer.outFields.length === 0)) {
        layer.outFields = ["*"];
      }
    }

    this.handles.push(
      view.watch("scale", () => {
        if (!this.view) return;
        events.onScale?.(scaleToLevel(this.view.scale), this.view.scale);
      }),
    );
    this.handles.push(
      view.watch("stationary", (stationary) => {
        if (!this.view || !stationary) return;
        events.onScale?.(scaleToLevel(this.view.scale), this.view.scale);
        events.onExtentSettled?.();
      }),
    );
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

  allDataLayers(): EsriLayer[] {
    if (!this.webmap) return [];
    const byId = new Map<string, EsriLayer>();
    for (const layer of this.webmap.allLayers.toArray()) {
      if (layer.type === "feature" || layer.type === "table") {
        byId.set(layer.id || layer.title || String(byId.size), layer);
      }
    }
    try {
      for (const layer of this.webmap.tables?.toArray?.() ?? []) {
        byId.set(layer.id || layer.title || String(byId.size), layer);
      }
    } catch {
      /* tables optional */
    }
    return Array.from(byId.values());
  }

  findLayer(title: string): EsriLayer | null {
    const wanted = title.trim().toLowerCase();
    const norm = (s: string) =>
      s.trim().toLowerCase().replace(/\.csv$/i, "").replace(/[\s_\-]+/g, "");
    const wantedNorm = norm(wanted);
    const layers = this.allDataLayers();
    const exact = layers.find((layer) => (layer.title || "").trim().toLowerCase() === wanted);
    if (exact) return exact;
    const alt = wanted.endsWith(".csv") ? wanted.slice(0, -4) : `${wanted}.csv`;
    const altHit = layers.find((layer) => (layer.title || "").trim().toLowerCase() === alt);
    if (altHit) return altHit;
    const byNorm = layers.find((layer) => norm(layer.title || "") === wantedNorm);
    if (byNorm) return byNorm;
    return (
      layers.find((layer) => {
        const t = (layer.title || "").trim().toLowerCase();
        return t.includes(wanted) || wanted.includes(t);
      }) ?? null
    );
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

  async queryAttributes(
    layer: EsriLayer,
    options: {
      where?: string;
      outFields?: string[];
      orderByFields?: string[];
      num?: number;
      returnGeometry?: boolean;
      returnDistinctValues?: boolean;
      geometry?: unknown | null;
    } = {},
  ): Promise<EsriFeature[]> {
    const where = options.where || layer.definitionExpression || "1=1";
    const query: Record<string, unknown> = {
      where,
      outFields: options.outFields ?? ["*"],
      returnGeometry: options.returnGeometry ?? false,
      num: options.num,
      orderByFields: options.orderByFields,
      returnDistinctValues: options.returnDistinctValues,
    };
    if (options.geometry) {
      query.geometry = options.geometry;
      query.spatialRelationship = "intersects";
    }
    const result = await layer.queryFeatures(query);
    return result.features ?? [];
  }

  clearJoinedChartLayers(): void {
    this.chartCentroidCache.clear();
    if (!this.webmap) {
      this.joinedChartLayers.clear();
      return;
    }
    for (const [, entry] of this.joinedChartLayers) {
      try {
        this.webmap.layers.remove?.(entry.layer);
      } catch {
        /* ignore */
      }
      try {
        const orig = this.findLayerById(entry.originalId);
        if (orig) orig.visible = entry.originalVisible;
      } catch {
        /* ignore */
      }
    }
    this.joinedChartLayers.clear();
  }

  private findLayerById(id: string): EsriLayer | null {
    if (!this.webmap) return null;
    for (const layer of this.featureLayers()) {
      if (layer.id === id) return layer;
    }
    return null;
  }

  /**
   * Pie chart via client FeatureLayer with joined values.
   * Centroids cached after first Apply for the same layer+filter.
   */
  async applyJoinedChartRenderer(options: {
    layer: EsriLayer;
    rendererJson: EsriRenderer;
    rows: Array<Record<string, unknown>>;
    keyField: string;
    valueFields: string[];
  }): Promise<void> {
    if (!this.modules || !this.webmap) return;
    const { layer, rendererJson, rows, keyField, valueFields } = options;

    const normPlace = (value: unknown): string => {
      let s = String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
      s = s.replace(/\bbarishal\b/g, "barisal");
      s = s.replace(/\bchattogram\b/g, "chittagong");
      s = s.replace(/\bbogura\b/g, "bogra");
      s = s.replace(/\bjashore\b/g, "jessore");
      s = s.replace(/\bcumilla\b/g, "comilla");
      return s;
    };
    const byKey = new Map<string, Record<string, unknown>>();
    const addKey = (k: string, row: Record<string, unknown>) => {
      const nk = normPlace(k);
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
        if (k.toLowerCase() === keyField.toLowerCase()) addKey(String(v ?? ""), row);
      }
      for (const alt of ["adm1_en", "adm2_en", "adm3_en", "adm4_en", "Unit", "Custom_Unit_Code"]) {
        for (const [k, v] of Object.entries(row)) {
          if (k.toLowerCase() === alt.toLowerCase()) addKey(String(v ?? ""), row);
        }
      }
    }

    const where = layer.definitionExpression || "1=1";
    const oidField = layer.objectIdField || "OBJECTID";
    const cacheKey = layer.id || layer.title || "chart";

    let centroids = this.chartCentroidCache.get(cacheKey);
    if (!centroids || centroids.where !== where || centroids.keyField !== keyField) {
      const features = await this.queryAttributes(layer, {
        where,
        outFields: [
          keyField,
          "adm1_en",
          "adm2_en",
          "adm3_en",
          "adm4_en",
          "unit",
          "custom_unit_code",
          oidField,
        ],
        returnGeometry: true,
        num: 50_000,
      });

      const byName = new Map<
        string,
        { name: string; geometries: unknown[]; attrs: Record<string, unknown> }
      >();
      for (const f of features) {
        const attrs = { ...(f.attributes ?? {}) };
        let name = "";
        for (const [k, v] of Object.entries(attrs)) {
          if (k.toLowerCase() === keyField.toLowerCase()) {
            name = String(v ?? "").trim();
            break;
          }
        }
        if (!name || !f.geometry) continue;
        const nk = normPlace(name);
        const entry = byName.get(nk);
        if (entry) entry.geometries.push(f.geometry);
        else byName.set(nk, { name, geometries: [f.geometry], attrs });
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

      const centroidMap = new Map<
        string,
        { name: string; geometry: unknown; attrs: Record<string, unknown> }
      >();
      for (const [nk, { name, geometries, attrs }] of byName) {
        let geom: unknown = geometries[0];
        try {
          if (toCentroid && geometries[0]) {
            const c = toCentroid(geometries[0]);
            if (c) geom = c;
          } else {
            const g0 = geometries[0] as {
              extent?: { center?: unknown };
              rings?: number[][][];
              spatialReference?: unknown;
            };
            if (g0?.extent?.center) geom = g0.extent.center;
            else if (g0?.rings?.[0]?.length) {
              let sx = 0;
              let sy = 0;
              const ring = g0.rings[0]!;
              for (const pt of ring) {
                sx += Number(pt[0]) || 0;
                sy += Number(pt[1]) || 0;
              }
              geom = {
                type: "point",
                x: sx / ring.length,
                y: sy / ring.length,
                spatialReference: g0.spatialReference,
              };
            }
          }
        } catch {
          geom = geometries[0];
        }
        centroidMap.set(nk, { name, geometry: geom, attrs });
      }

      const spatialReference = (
        features[0]?.geometry as { spatialReference?: unknown } | undefined
      )?.spatialReference;
      centroids = { where, keyField, centroids: centroidMap, spatialReference };
      this.chartCentroidCache.set(cacheKey, centroids);
    }

    const graphics: unknown[] = [];
    let oid = 1;
    for (const { name, geometry, attrs } of centroids.centroids.values()) {
      const hit = byKey.get(normPlace(name));
      const merged: Record<string, unknown> = { ...attrs, [oidField]: oid++ };
      for (const vf of valueFields) {
        let val: unknown = 0;
        if (hit) {
          if (vf in hit) val = hit[vf];
          else {
            for (const [k, v] of Object.entries(hit)) {
              if (k.toLowerCase() === vf.toLowerCase()) {
                val = v;
                break;
              }
            }
          }
        }
        const n = Number(val);
        merged[vf] = Number.isFinite(n) ? n : 0;
      }
      merged[keyField] = name;
      const hasData = valueFields.some((vf) => {
        const n = Number(merged[vf]);
        return Number.isFinite(n) && n > 0;
      });
      if (!hasData) continue;
      graphics.push({ geometry, attributes: merged });
    }

    const prev = this.joinedChartLayers.get(layer.id);
    if (prev) {
      try {
        this.webmap.layers.remove?.(prev.layer);
      } catch {
        /* ignore */
      }
      this.joinedChartLayers.delete(layer.id);
    }

    const FeatureLayerMod = await import("@arcgis/core/layers/FeatureLayer.js");
    const FeatureLayer = (FeatureLayerMod as { default: new (p: unknown) => EsriLayer }).default;

    const fields: Array<{ name: string; type: string; alias?: string }> = [
      { name: oidField, type: "oid" },
      { name: keyField, type: "string" },
    ];
    for (const vf of valueFields) fields.push({ name: vf, type: "double", alias: vf });
    for (const af of ["adm1_en", "adm2_en", "adm3_en", "adm4_en", "Unit", "Custom_Unit_Code"]) {
      if (!fields.some((f) => f.name === af)) fields.push({ name: af, type: "string" });
    }

    const sampleGeom = (graphics[0] as { geometry?: { type?: string } } | undefined)?.geometry;
    const geomType =
      sampleGeom?.type === "point"
        ? "point"
        : (layer as { geometryType?: string }).geometryType || "point";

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
    const client = new FeatureLayer({
      source: graphics,
      objectIdField: oidField,
      fields,
      geometryType:
        geomType === "point" || geomType === "polygon" || geomType === "polyline"
          ? geomType
          : "point",
      spatialReference: centroids.spatialReference,
      renderer,
      title: `${layer.title || "Chart"} (data)`,
      listMode: "hide",
      popupEnabled: true,
      outFields: ["*"],
      opacity: layer.opacity ?? 1,
      minScale,
      maxScale,
    }) as EsriLayer & { minScale?: number; maxScale?: number };

    try {
      client.minScale = minScale;
      client.maxScale = maxScale;
    } catch {
      /* ignore */
    }

    const originalVisible = layer.visible;
    layer.visible = false;
    this.webmap.layers.add?.(client);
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
    layer.renderer = this.modules.jsonUtils.fromJSON(rendererJson);
    if (isChartLayer(layer)) layer.popupEnabled = false;
    else {
      layer.popupEnabled = true;
      if (!layer.outFields || (Array.isArray(layer.outFields) && layer.outFields.length === 0)) {
        layer.outFields = ["*"];
      }
    }
  }

  resetRenderers(group?: LayerGroupId): void {
    if (group === "chart" || group == null) this.clearJoinedChartLayers();
    for (const layer of this.featureLayers()) {
      if (group === "chart" && !isChartLayer(layer)) continue;
      if (group === "boundary" && isChartLayer(layer)) continue;
      const original = this.originalRenderers.get(layer.id);
      if (original !== undefined) layer.renderer = original;
      const popup = this.originalPopupTemplates.get(layer.id);
      if (popup !== undefined) layer.popupTemplate = popup as EsriLayer["popupTemplate"];
    }
  }

  async handleMapClick(event: unknown, events: MapEvents): Promise<void> {
    if (!this.view) return;
    try {
      const hit = await this.view.hitTest(event);
      const graphic = hit.results.find((r) => r.graphic)?.graphic;
      if (!graphic?.attributes) {
        events.onFeatureSelect?.(null);
        return;
      }
      const attrs = graphic.attributes;
      const name =
        String(attrs.adm4_en || attrs.adm3_en || attrs.adm2_en || attrs.adm1_en || "").trim() ||
        "Selected";
      events.onFeatureSelect?.({
        name,
        geometry: graphic.geometry,
        info: {
          unitLabel: String(attrs.Unit || attrs.unit || "").trim(),
          areaName: name,
          ancestors: [],
        },
      });
    } catch {
      events.onFeatureSelect?.(null);
    }
  }

  async applyFilters(filters: LocationFilters): Promise<void> {
    this.chartCentroidCache.clear();
    for (const level of ADMIN_LEVELS) {
      const where = whereForLevel(level, filters) || "1=1";
      for (const group of ["boundary", "chart"] as LayerGroupId[]) {
        const layer = this.findLayer(level.layerTitles[group]);
        if (!layer) continue;
        layer.definitionExpression = where;
        try {
          (layer as { refresh?: () => void }).refresh?.();
        } catch {
          /* optional */
        }
      }
    }
  }

  setPanelTogglesVisible(visible: boolean): void {
    if (this.filterToggleBtn) this.filterToggleBtn.style.display = visible ? "" : "none";
    if (this.symbologyToggleBtn) this.symbologyToggleBtn.style.display = visible ? "" : "none";
  }

  setClearSelectionVisible(visible: boolean): void {
    if (this.clearSelectionBtn) this.clearSelectionBtn.style.display = visible ? "" : "none";
  }

  setOnClearSelection(fn: (() => void) | null): void {
    this.onClearSelection = fn;
  }

  destroy(): void {
    this.clearJoinedChartLayers();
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
  }
}

let singleton: MapController | null = null;

export function createMapController(): MapController {
  if (!singleton) singleton = new MapController();
  return singleton;
}

export function getMapController(): MapController | null {
  return singleton;
}

export function destroyMapController(): void {
  singleton?.destroy();
  singleton = null;
}

export type { AppliedLegend };
