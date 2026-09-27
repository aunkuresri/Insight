/**
 * Convert client-side joined classifications into renderers that work on
 * geometry layers (indicator fields live on hosted tables, not on polygons).
 *
 * classBreaks / valueExpression need real attributes on the feature layer.
 * We map each feature's admin name → class symbol as uniqueValue (field1).
 */

import type { EsriRenderer } from "@/lib/symbology/renderers";

type Row = Record<string, unknown>;

function attrGet(row: Row, field: string): unknown {
  if (field in row) return row[field];
  const lower = field.toLowerCase();
  for (const k of Object.keys(row)) {
    if (k.toLowerCase() === lower) return row[k];
  }
  return undefined;
}

function defaultGraySymbol() {
  return {
    type: "esriSFS",
    style: "esriSFSSolid",
    color: [190, 190, 190, 220],
    outline: {
      type: "esriSLS",
      style: "esriSLSSolid",
      color: [90, 90, 90, 150],
      width: 0.6,
    },
  };
}

/** ArcGIS REST uniqueValue renderer keyed by admin name. */
function uniqueValueRenderer(
  keyField: string,
  uniqueValueInfos: Array<Record<string, unknown>>,
  defaultSymbol: unknown,
  legendOptions?: unknown,
): EsriRenderer {
  return {
    type: "uniqueValue",
    // REST / fromJSON expects field1 (not only field)
    field1: keyField,
    field: keyField,
    uniqueValueInfos,
    defaultSymbol: defaultSymbol ?? defaultGraySymbol(),
    defaultLabel: "No data",
    legendOptions,
  };
}

/**
 * True when every value field is missing from the layer schema
 * (data only available via table join).
 */
export function fieldsMissingOnLayer(
  layerFields: Array<{ name: string }>,
  valueFields: string[],
): boolean {
  if (!valueFields.length) return false;
  const names = new Set(layerFields.map((f) => f.name.toLowerCase()));
  return valueFields.every((f) => !names.has(f.toLowerCase()));
}

/**
 * Always preferred for boundary symbology when values come from hosted tables.
 * Materialize a boundary renderer so it colors features by admin name.
 */
export function materializeJoinedBoundaryRenderer(args: {
  renderer: EsriRenderer;
  rows: Row[];
  /** Admin name field present on the geometry layer (adm1_en / adm2_en / …). */
  keyField: string;
  /** Numeric / classified fields from the hosted table. */
  valueFields: string[];
}): EsriRenderer {
  const { renderer, rows, keyField, valueFields } = args;
  const type = String(renderer.type || "");

  if (type === "classBreaks") {
    return materializeClassBreaks(renderer, rows, keyField);
  }

  if (type === "uniqueValue") {
    return materializeUniqueValue(renderer, rows, keyField, valueFields);
  }

  if (type === "simple") {
    return renderer;
  }

  return renderer;
}

function materializeClassBreaks(
  renderer: EsriRenderer,
  rows: Row[],
  keyField: string,
): EsriRenderer {
  const field = String(renderer.field ?? "");
  const infos =
    (renderer.classBreakInfos as Array<{
      classMinValue?: number;
      classMaxValue?: number;
      symbol?: unknown;
      label?: string;
    }>) ?? [];
  const classCount = infos.length;
  const uniqueValueInfos: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const key = String(attrGet(row, keyField) ?? "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const raw = attrGet(row, field);
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;

    let symbol: unknown = renderer.defaultSymbol ?? defaultGraySymbol();
    for (let i = 0; i < classCount; i++) {
      const info = infos[i]!;
      const minV = Number(info.classMinValue);
      const maxV = Number(info.classMaxValue);
      let match = false;
      if (classCount === 1) {
        match = true;
      } else if (i === 0) {
        match = v <= maxV;
      } else if (i === classCount - 1) {
        match = v > minV;
      } else {
        match = v > minV && v <= maxV;
      }
      if (match) {
        symbol = info.symbol ?? symbol;
        break;
      }
    }

    uniqueValueInfos.push({
      value: key,
      symbol,
      label: key,
    });
  }

  return uniqueValueRenderer(
    keyField,
    uniqueValueInfos,
    renderer.defaultSymbol ?? defaultGraySymbol(),
    renderer.legendOptions,
  );
}

function materializeUniqueValue(
  renderer: EsriRenderer,
  rows: Row[],
  keyField: string,
  valueFields: string[],
): EsriRenderer {
  const infos =
    (renderer.uniqueValueInfos as Array<{
      value?: string;
      symbol?: unknown;
      label?: string;
    }>) ?? [];
  if (!infos.length) return renderer;

  const symbolByCode = new Map<string, unknown>();
  for (const info of infos) {
    if (info.value != null) symbolByCode.set(String(info.value), info.symbol);
  }

  if (renderer.field && !renderer.valueExpression) {
    return uniqueValueRenderer(
      String(renderer.field),
      infos as Array<Record<string, unknown>>,
      renderer.defaultSymbol ?? defaultGraySymbol(),
      renderer.legendOptions,
    );
  }

  if (valueFields.length === 2) {
    const [fx, fy] = valueFields;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const row of rows) {
      const xv = Number(attrGet(row, fx!));
      const yv = Number(attrGet(row, fy!));
      if (Number.isFinite(xv)) xs.push(xv);
      if (Number.isFinite(yv)) ys.push(yv);
    }
    xs.sort((a, b) => a - b);
    ys.sort((a, b) => a - b);
    const [x1, x2] = tertileBreaks(xs);
    const [y1, y2] = tertileBreaks(ys);

    const uniqueValueInfos: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const key = String(attrGet(row, keyField) ?? "").trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const x = Number(attrGet(row, fx!));
      const y = Number(attrGet(row, fy!));
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const xc = x <= x1 ? 1 : x <= x2 ? 2 : 3;
      const yc = y <= y1 ? 1 : y <= y2 ? 2 : 3;
      const code = `${xc}_${yc}`;
      const symbol = symbolByCode.get(code) ?? renderer.defaultSymbol ?? defaultGraySymbol();
      uniqueValueInfos.push({ value: key, symbol, label: key });
    }
    return uniqueValueRenderer(
      keyField,
      uniqueValueInfos,
      renderer.defaultSymbol ?? defaultGraySymbol(),
      renderer.legendOptions,
    );
  }

  if (valueFields.length >= 3) {
    const uniqueValueInfos: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const key = String(attrGet(row, keyField) ?? "").trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      let bestField = valueFields[0]!;
      let bestVal = -Infinity;
      for (const f of valueFields) {
        const n = Number(attrGet(row, f));
        if (Number.isFinite(n) && n > bestVal) {
          bestVal = n;
          bestField = f;
        }
      }
      const symbol =
        symbolByCode.get(bestField) ??
        symbolByCode.get(String(bestField)) ??
        renderer.defaultSymbol ??
        defaultGraySymbol();
      uniqueValueInfos.push({ value: key, symbol, label: key });
    }
    return uniqueValueRenderer(
      keyField,
      uniqueValueInfos,
      renderer.defaultSymbol ?? defaultGraySymbol(),
      renderer.legendOptions,
    );
  }

  return renderer;
}

function tertileBreaks(values: number[]): [number, number] {
  if (!values.length) return [0, 0];
  const unique = [...new Set(values)].sort((a, b) => a - b);
  if (unique.length === 1) return [unique[0]!, unique[0]!];
  if (unique.length === 2) return [unique[0]!, unique[0]!];
  const i1 = Math.max(0, Math.min(unique.length - 2, Math.floor(unique.length / 3)));
  let i2 = Math.max(i1 + 1, Math.min(unique.length - 1, Math.floor((2 * unique.length) / 3)));
  if (i2 <= i1) i2 = Math.min(unique.length - 1, i1 + 1);
  return [unique[i1]!, unique[i2]!];
}
