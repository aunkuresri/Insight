/**
 * ArcGIS Maps SDK controller (temporary restore — upload full fix from artifacts).
 * Full fixed file: artifacts/00_FIX_CHART_APPLY/src_lib_gis_map-controller.ts
 */
import { getAppConfig } from "@/config/app-config";
import {
  ADMIN_LEVELS,
  type AdminLevelId,
  type LayerGroupId,
  type LocationFilters,
  scaleToLevel,
} from "@/config/layers";
import { toFieldInfoFromEsri, type FieldInfo } from "@/lib/gis/fields";
import type { AppliedLegend, EsriRenderer } from "@/lib/symbology/renderers";

type EsriModules = {
  esriConfig: { portalUrl: string; assetsPath: string; request: { timeout: number } };
  WebMap: new (props: unknown) => EsriWebMap;
  MapView: new (props: unknown) => EsriMapView;
  Zoom: new (props: unknown) => { destroy: () => void };
  Home: new (props: unknown) => { destroy: () => void };
  Expand: new (props: unknown) => { content: unknown; destroy: () => void };
  Legend: new (props: unknown) => { destroy: () => void; layerInfos?: Array<{ layer: unknown }> };
  BasemapGallery: new (props: unknown) => { destroy: () => void };
  LayerList: new (props: unknown) => { destroy: () => void };
  ScaleBar: new (props: unknown) => { destroy: () => void };
  PopupTemplate: new (props: unknown) => unknown;
  jsonUtils: { fromJSON: (json: unknown) => unknown };
};

type EsriWebMap = {
  portalItem?: { title?: string };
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
  definitionExpression?: string;
  renderer?: unknown;
  fields?: Array<{ name: string; alias?: string; type: string }>;
  outFields?: string[] | string;
  popupTemplate?: unknown;
  popupEnabled?: boolean;
  queryFeatures: (query: Record<string, unknown>) => Promise<{ features: EsriFeature[]; exceededTransferLimit?: boolean }>;
  queryExtent: (query: Record<string, unknown>) => Promise<{ extent: unknown; count: number }>;
  queryFeatureCount: (query: Record<string, unknown>) => Promise<number>;
  url?: string;
  listMode?: string;
  parent?: { visible?: boolean; type?: string };
};

export type EsriFeature = { attributes: Record<string, unknown>; geometry?: unknown };

type EsriMapView = {
  container: HTMLDivElement | string | null;
  map: EsriWebMap;
  scale: number;
  padding: { left: number; right: number; top: number; bottom: number };
  popup: { autoOpenEnabled: boolean; dockEnabled: boolean; defaultPopupTemplateEnabled?: boolean };
  ui: { add: (w: unknown, pos?: string) => void; remove: (w: unknown) => void; empty: (pos?: string) => void; components: string[]; padding: { left: number; right: number; top: number; bottom: number } };
  when: () => Promise<void>;
  goTo: (target: unknown, opts?: unknown) => Promise<unknown>;
  watch: (prop: string, cb: (v: unknown) => void) => { remove: () => void };
  whenLayerView: (layer: EsriLayer) => Promise<{ highlight: (id: unknown) => { remove: () => void } }>;
  hitTest: (e: unknown) => Promise<{ results: Array<{ graphic?: EsriFeature; layer?: EsriLayer }> }>;
  on: (event: string, cb: (e: unknown) => void) => { remove: () => void };
  destroy: () => void;
  viewpoint: { clone: () => unknown };
  extent: unknown;
};

export type MapFeatureSelectPayload = {
  name: string;
  geometry: unknown;
  info: { unitLabel: string; areaName: string; ancestors: Array<{ label: string; value: string }> };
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
  const [configMod, webmapMod, viewMod, zoomMod, homeMod, expandMod, legendMod, basemapGalleryMod, layerListMod, scaleMod, popupTemplateMod, jsonMod] = await Promise.all([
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
  private modules: EsriModules | null = null;
  private originalRenderers = new Map<string, unknown>();
  private handles: Array<{ remove: () => void }> = [];
  private widgets: Array<{ destroy: () => void }> = [];
  private joinedChartLayers = new Map<string, { layer: EsriLayer; originalId: string; originalVisible: boolean }>();
  private centroidCache = new Map<string, Map<string, { geometry: unknown; attrs: Record<string, unknown>; name: string }>>();
  private esriLegend: { destroy: () => void; layerInfos?: Array<{ layer: unknown }> } | null = null;
  private esriLegendHost: HTMLElement | null = null;
  private initialViewpoint: unknown = null;

  async init(container: HTMLDivElement, events: MapEvents = {}): Promise<void> {
    const config = getAppConfig();
    const modules = await loadEsri();
    this.modules = modules;
    modules.esriConfig.portalUrl = config.portalUrl;
    modules.esriConfig.assetsPath = `https://js.arcgis.com/${config.arcgisVersion}/@arcgis/core/assets`;
    modules.esriConfig.request.timeout = 90_000;

    if (config.oauthAppId && config.oauthAppId !== "YOUR_ENTERPRISE_APP_ID") {
      try {
        const [IdentityManagerMod, OAuthInfoMod] = await Promise.all([
          import("@arcgis/core/identity/IdentityManager.js"),
          import("@arcgis/core/identity/OAuthInfo.js"),
        ]);
        const IdentityManager = IdentityManagerMod.default as {
          registerOAuthInfos: (i: unknown[]) => void;
          checkSignInStatus: (url: string) => Promise<unknown>;
          getCredential: (url: string) => Promise<unknown>;
        };
        const OAuthInfo = OAuthInfoMod.default as new (p: unknown) => unknown;
        IdentityManager.registerOAuthInfos([new OAuthInfo({ appId: config.oauthAppId, portalUrl: config.portalUrl, popup: false })]);
        try { await IdentityManager.checkSignInStatus(config.portalUrl); } catch { await IdentityManager.getCredential(config.portalUrl); }
      } catch { /* oauth optional */ }
    }

    const webmap = new modules.WebMap({ portalItem: { id: config.webmapId, portal: { url: config.portalUrl } } });
    const view = new modules.MapView({
      container, map: webmap, constraints: { snapToZoom: false },
      ui: { components: ["attribution"] },
      popup: { autoOpenEnabled: true, defaultPopupTemplateEnabled: true, dockEnabled: false },
    });
    this.webmap = webmap;
    this.view = view;
    try { await view.when(); } catch (err) {
      events.onError?.(err instanceof Error ? err.message : "The web map failed to load.");
      throw err;
    }
    this.initialViewpoint = view.viewpoint.clone();

    const zoom = new modules.Zoom({ view, layout: "horizontal" });
    const home = new modules.Home({ view });
    const basemapGallery = new modules.BasemapGallery({ view });
    const basemapExpand = new modules.Expand({ view, content: basemapGallery, expandIcon: "basemap", expandTooltip: "Basemap", group: "top-left-tools", mode: "floating" });
    const layerList = new modules.LayerList({ view });
    const layerListExpand = new modules.Expand({ view, content: layerList, expandIcon: "layers", expandTooltip: "Layers", group: "top-left-tools", mode: "floating" });
    const scaleBar = new modules.ScaleBar({ view, unit: "metric", style: "ruler" });
    const esriHost = document.createElement("div");
    this.esriLegendHost = esriHost;
    const esriLegend = new modules.Legend({ view, container: esriHost, hideLayersNotInCurrentView: true });
    this.esriLegend = esriLegend;
    view.ui.add(home, "top-left");
    view.ui.add(basemapExpand, "top-left");
    view.ui.add(layerListExpand, "top-left");
    view.ui.add(zoom, "bottom-left");
    view.ui.add(scaleBar, "bottom-right");
    this.widgets.push(zoom, home, esriLegend, basemapGallery, basemapExpand, layerList, layerListExpand, scaleBar);

    for (const layer of this.featureLayers()) {
      this.originalRenderers.set(layer.id, layer.renderer);
      try { const parent = layer.parent; if (parent && parent.type === "group") parent.visible = true; } catch { /* */ }
      try { layer.outFields = ["*"]; } catch { /* */ }
      if (isChartLayer(layer)) { layer.popupEnabled = false; continue; }
      layer.popupEnabled = true;
      layer.visible = true;
    }

    this.handles.push(view.watch("scale", () => { if (this.view) events.onScale?.(scaleToLevel(this.view.scale), this.view.scale); }));
    this.handles.push(view.watch("stationary", (stationary) => { if (!this.view || !stationary) return; events.onScale?.(scaleToLevel(this.view.scale), this.view.scale); events.onExtentSettled?.(); }));
    events.onScale?.(scaleToLevel(view.scale), view.scale);
    events.onReady?.();
  }

  allDataLayers(): EsriLayer[] {
    if (!this.webmap) return [];
    const byId = new Map<string, EsriLayer>();
    const accept = (layer: EsriLayer) => {
      const t = String(layer.type || "").toLowerCase();
      return t === "feature" || t === "table" || t === "csv" || typeof layer.queryFeatures === "function";
    };
    for (const layer of this.webmap.allLayers.toArray()) {
      if (accept(layer)) byId.set(layer.id || layer.title || String(byId.size), layer);
    }
    try {
      for (const layer of this.webmap.tables?.toArray?.() ?? []) {
        byId.set(layer.id || layer.title || String(byId.size), layer);
      }
    } catch { /* */ }
    return Array.from(byId.values());
  }

  featureLayers(): EsriLayer[] {
    return this.allDataLayers().filter((l) => {
      const t = String(l.type || "").toLowerCase();
      return t === "feature" || (typeof l.queryFeatures === "function" && !/csv|crime/i.test(l.title || ""));
    });
  }

  findLayer(title: string): EsriLayer | null {
    const wanted = title.trim().toLowerCase();
    const layers = this.allDataLayers();
    return layers.find((l) => (l.title || "").trim().toLowerCase() === wanted) ?? null;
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

  async applyFilters(_filters: LocationFilters, _unit?: string | null): Promise<void> { /* upload full file for filters */ }
  async applyJoinedChartRenderer(_options: {
    layer: EsriLayer; rendererJson: EsriRenderer; rows: Array<Record<string, unknown>>;
    keyField: string; valueFields: string[]; sizeField?: string | null;
  }): Promise<void> {
    throw new Error("Upload full map-controller from artifacts/00_FIX_CHART_APPLY to enable chart symbology.");
  }
  applyRenderer(layer: EsriLayer, rendererJson: EsriRenderer): void {
    if (!this.modules) return;
    if (!this.originalRenderers.has(layer.id)) this.originalRenderers.set(layer.id, layer.renderer ?? null);
    try { layer.renderer = this.modules.jsonUtils.fromJSON(rendererJson) as EsriLayer["renderer"]; } catch { /* */ }
    layer.visible = true;
  }
  resetRenderers(_group?: LayerGroupId): void {
    this.clearJoinedChartLayers();
    for (const layer of this.featureLayers()) {
      if (this.originalRenderers.has(layer.id)) layer.renderer = this.originalRenderers.get(layer.id) as EsriLayer["renderer"];
    }
  }
  clearJoinedChartLayers(): void {
    if (!this.webmap) { this.joinedChartLayers.clear(); return; }
    for (const [, entry] of this.joinedChartLayers) {
      try { this.webmap.layers.remove?.(entry.layer); } catch { /* */ }
      try {
        const orig = this.featureLayers().find((l) => l.id === entry.originalId);
        if (orig) orig.visible = entry.originalVisible;
      } catch { /* */ }
    }
    this.joinedChartLayers.clear();
  }
  syncLegendFilter(_applied: { boundary: AppliedLegend | null; chart: AppliedLegend | null }): void {}
  setPadding(padding: Partial<EsriMapView["padding"]>): void {
    if (!this.view) return;
    this.view.padding = { ...this.view.padding, ...padding };
  }
  setClearSelectionVisible(_visible: boolean): void {}
  clearHighlight(): void {}
  async queryAttributes(layer: EsriLayer, options: Record<string, unknown> = {}): Promise<EsriFeature[]> {
    const result = await layer.queryFeatures({
      where: (options.where as string) || "1=1",
      outFields: (options.outFields as string[] | string) || ["*"],
      returnGeometry: options.returnGeometry ?? false,
      num: options.num ?? 2000,
    });
    return result.features ?? [];
  }
  destroy(): void {
    this.clearJoinedChartLayers();
    for (const h of this.handles) { try { h.remove(); } catch { /* */ } }
    this.handles = [];
    for (const w of this.widgets) { try { w.destroy(); } catch { /* */ } }
    this.widgets = [];
    try { this.view?.destroy(); } catch { /* */ }
    this.view = null;
    this.webmap = null;
    this.modules = null;
  }
}

let singleton: MapController | null = null;
export function getMapController(): MapController | null { return singleton; }
export async function createMapController(container: HTMLDivElement, events: MapEvents = {}): Promise<MapController> {
  if (singleton) { singleton.destroy(); singleton = null; }
  const controller = new MapController();
  singleton = controller;
  await controller.init(container, events);
  return controller;
}
export type { AppliedLegend };
