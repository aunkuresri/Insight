/**
 * Single Date filter (ArcGIS Dashboard–style presets + period pickers).
 * Replaces separate Year / Month dropdowns. Same header chip look as other filters.
 */
import { useEffect, useRef, useState } from "react";
import { MONTH_ORDER } from "@/config/layers";
import {
  DATE_FILTER_PRESETS,
  dateFilterLabel,
  emptyDateFilter,
  type DateFilterMode,
  type DateFilterState,
} from "@/lib/gis/date-filter";

type Props = {
  value: DateFilterState;
  years: string[];
  months: string[];
  enabled?: boolean;
  onChange: (next: DateFilterState) => void;
  /** header chip | panel stack */
  variant?: "header" | "panel";
};

export function DateFilterControl({
  value,
  years,
  months,
  enabled = true,
  onChange,
  variant = "header",
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isActive = value.mode !== "all";
  const label = dateFilterLabel(value);
  const monthList = months.length ? months : [...MONTH_ORDER];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (!t || rootRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const applyPreset = (mode: DateFilterMode, defaultN?: number) => {
    if (mode === "all") {
      onChange(emptyDateFilter());
      setOpen(false);
      return;
    }
    const preset = DATE_FILTER_PRESETS.find((p) => p.mode === mode);
    const next: DateFilterState = {
      ...emptyDateFilter(),
      mode,
      relativeN: preset?.needsRelativeN ? (defaultN ?? preset.defaultN ?? 1) : null,
      year: value.year,
      month: value.month,
      yearFrom: value.yearFrom ?? value.year,
      monthFrom: value.monthFrom,
      yearTo: value.yearTo ?? value.year,
      monthTo: value.monthTo ?? value.month,
    };
    // Instant-apply modes that need no extra inputs
    if (
      mode === "current_year" ||
      mode === "current_month" ||
      mode === "ytd" ||
      (mode === "last_years" && next.relativeN) ||
      (mode === "last_months" && next.relativeN)
    ) {
      onChange(next);
      if (mode === "current_year" || mode === "current_month" || mode === "ytd") {
        setOpen(false);
      }
      return;
    }
    onChange(next);
  };

  const patch = (partial: Partial<DateFilterState>) => {
    onChange({ ...value, ...partial });
  };

  const preset = DATE_FILTER_PRESETS.find((p) => p.mode === value.mode);

  const body = (
    <div
      className="date-filter-panel"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="date-filter-section">
        <div className="date-filter-section-title">Preset</div>
        <ul className="date-filter-preset-list" role="listbox" aria-label="Date preset">
          {DATE_FILTER_PRESETS.map((p) => (
            <li key={p.mode} className="date-filter-preset-item">
              <button
                type="button"
                className={`date-filter-preset${value.mode === p.mode ? " is-active" : ""}`}
                title={p.description}
                onClick={() => applyPreset(p.mode, p.defaultN)}
              >
                <span className="date-filter-preset-label">{p.label}</span>
                <span className="date-filter-preset-desc">{p.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {preset?.needsRelativeN ? (
        <div className="date-filter-section">
          <div className="date-filter-section-title">Number of periods</div>
          <div className="date-filter-row">
            <input
              type="number"
              min={1}
              max={50}
              className="date-filter-input"
              value={value.relativeN ?? preset.defaultN ?? 1}
              onChange={(e) => {
                const n = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                patch({ relativeN: n });
              }}
            />
            <span className="date-filter-hint">
              {value.mode === "last_years" ? "year(s)" : "month(s)"}
            </span>
          </div>
        </div>
      ) : null}

      {preset?.needsExact ? (
        <div className="date-filter-section">
          <div className="date-filter-section-title">Year &amp; month</div>
          <div className="date-filter-row">
            <select
              className="date-filter-select"
              value={value.year ?? ""}
              onChange={(e) => patch({ year: e.target.value || null })}
            >
              <option value="">Year…</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              className="date-filter-select"
              value={value.month ?? ""}
              onChange={(e) => patch({ month: e.target.value || null })}
            >
              <option value="">All months</option>
              {monthList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {preset?.needsRange ? (
        <div className="date-filter-section">
          <div className="date-filter-section-title">From → To</div>
          <div className="date-filter-row">
            <select
              className="date-filter-select"
              value={value.yearFrom ?? ""}
              onChange={(e) => patch({ yearFrom: e.target.value || null })}
            >
              <option value="">From year…</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              className="date-filter-select"
              value={value.monthFrom ?? ""}
              onChange={(e) => patch({ monthFrom: e.target.value || null })}
            >
              <option value="">Jan</option>
              {monthList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="date-filter-row">
            <select
              className="date-filter-select"
              value={value.yearTo ?? ""}
              onChange={(e) => patch({ yearTo: e.target.value || null })}
            >
              <option value="">To year…</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              className="date-filter-select"
              value={value.monthTo ?? ""}
              onChange={(e) => patch({ monthTo: e.target.value || null })}
            >
              <option value="">Dec</option>
              {monthList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {preset?.needsTill ? (
        <div className="date-filter-section">
          <div className="date-filter-section-title">Until (inclusive)</div>
          <div className="date-filter-row">
            <select
              className="date-filter-select"
              value={value.yearTo ?? value.year ?? ""}
              onChange={(e) =>
                patch({ yearTo: e.target.value || null, year: e.target.value || null })
              }
            >
              <option value="">Year…</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              className="date-filter-select"
              value={value.monthTo ?? value.month ?? ""}
              onChange={(e) =>
                patch({ monthTo: e.target.value || null, month: e.target.value || null })
              }
            >
              <option value="">End of year</option>
              {monthList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {preset?.needsFrom ? (
        <div className="date-filter-section">
          <div className="date-filter-section-title">From (inclusive)</div>
          <div className="date-filter-row">
            <select
              className="date-filter-select"
              value={value.yearFrom ?? value.year ?? ""}
              onChange={(e) =>
                patch({ yearFrom: e.target.value || null, year: e.target.value || null })
              }
            >
              <option value="">Year…</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              className="date-filter-select"
              value={value.monthFrom ?? value.month ?? ""}
              onChange={(e) =>
                patch({ monthFrom: e.target.value || null, month: e.target.value || null })
              }
            >
              <option value="">Start of year</option>
              {monthList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      <div className="date-filter-actions">
        <button
          type="button"
          className="date-filter-apply"
          onClick={() => setOpen(false)}
        >
          Done
        </button>
        {isActive ? (
          <button
            type="button"
            className="date-filter-clear"
            onClick={() => {
              onChange(emptyDateFilter());
              setOpen(false);
            }}
          >
            Clear date
          </button>
        ) : null}
      </div>
    </div>
  );

  if (variant === "panel") {
    return (
      <div className="date-filter-panel-wrap" ref={rootRef}>
        <span className="field-label-bold">Date</span>
        <button
          type="button"
          className={`header-filter-dd-btn date-filter-trigger${isActive ? " is-active" : ""}`}
          disabled={!enabled}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="header-filter-dd-label">{label}</span>
          {isActive ? <span className="header-filter-dot" /> : null}
          <calcite-icon icon={open ? "chevron-up" : "chevron-down"} scale="s" />
        </button>
        {open ? body : null}
      </div>
    );
  }

  return (
    <div
      className={`header-filter-dd date-filter-dd${open ? " is-open" : ""}${isActive ? " is-active" : ""}`}
      ref={rootRef}
    >
      <button
        type="button"
        className="header-filter-dd-btn"
        disabled={!enabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={isActive ? label : "Date"}
        onClick={(e) => {
          e.stopPropagation();
          if (!enabled) return;
          setOpen((o) => !o);
        }}
      >
        <span className="header-filter-dd-label">Date</span>
        {isActive ? (
          <span className="header-filter-dot" aria-label={`Selected: ${label}`} />
        ) : null}
        <calcite-icon icon={open ? "chevron-up" : "chevron-down"} scale="s" />
      </button>
      {open ? (
        <div className="header-filter-dd-menu date-filter-menu" role="dialog" aria-label="Date filter">
          <div className="date-filter-current">{label}</div>
          {body}
        </div>
      ) : null}
    </div>
  );
}
