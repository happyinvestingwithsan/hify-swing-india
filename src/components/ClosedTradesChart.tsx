"use client";

import { useMemo } from "react";
import type { ClosedTrade } from "@/lib/types";

export interface ClosedTradeRow extends ClosedTrade {
  gainAfterBookingPct: number | null;
}

export interface ClosedTradesChartFilter {
  strategy?: string;
  fyMonth?: string;
}

interface ClosedTradesChartProps {
  closedTrades: ClosedTradeRow[];
  activeFilter: ClosedTradesChartFilter;
  onFilterChange: (next: ClosedTradesChartFilter) => void;
}

interface AggregatedBar {
  label: string;
  netPnlInr: number;
  wins: number;
  total: number;
}

function fmtInrCompact(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
  return `${value < 0 ? "-" : value > 0 ? "+" : ""}₹${formatted}`;
}

function aggregateBy(
  trades: ClosedTradeRow[],
  keyFn: (t: ClosedTradeRow) => string
): AggregatedBar[] {
  const map = new Map<string, { netPnlInr: number; wins: number; total: number }>();

  for (const t of trades) {
    const key = keyFn(t) || "UNKNOWN";
    const existing = map.get(key) ?? { netPnlInr: 0, wins: 0, total: 0 };
    existing.netPnlInr += t.realizedPnlInr;
    existing.total += 1;
    if (t.realizedPnlInr > 0) {
      existing.wins += 1;
    }
    map.set(key, existing);
  }

  return Array.from(map.entries()).map(([label, stats]) => ({
    label,
    netPnlInr: stats.netPnlInr,
    wins: stats.wins,
    total: stats.total,
  }));
}

interface DivergingBarPanelProps {
  title: string;
  subtitle: string;
  bars: AggregatedBar[];
  activeValue?: string;
  onSelect: (label: string) => void;
}

function DivergingBarPanel({
  title,
  subtitle,
  bars,
  activeValue,
  onSelect,
}: DivergingBarPanelProps) {
  const maxAbsPnl = useMemo(
    () =>
      bars.reduce((max, b) => Math.max(max, Math.abs(b.netPnlInr)), 0),
    [bars]
  );

  return (
    <div className="hify-card rounded-lg p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-main)]">
            {title}
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">{subtitle}</p>
        </div>
        <span className="rounded bg-[var(--section-bg)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
          {bars.length} groups
        </span>
      </div>

      {bars.length === 0 ? (
        <div className="py-6 text-center text-xs text-[var(--text-muted)]">
          No closed trades available.
        </div>
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {bars.map((bar) => {
            const isPositive = bar.netPnlInr >= 0;
            const widthPct =
              maxAbsPnl > 0
                ? Math.min(100, (Math.abs(bar.netPnlInr) / maxAbsPnl) * 100)
                : 0;
            const isSelected = activeValue === bar.label;

            return (
              <button
                key={bar.label}
                type="button"
                onClick={() => onSelect(bar.label)}
                className={`grid w-full grid-cols-[minmax(96px,130px)_1fr_108px] items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--surface-raised)] ${
                  isSelected
                    ? "bg-[var(--primary-soft)] ring-1 ring-[var(--primary)]"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 truncate">
                  <span className="truncate text-xs font-semibold text-[var(--text-main)]">
                    {bar.label}
                  </span>
                  <span className="shrink-0 rounded bg-[var(--section-bg)] px-1 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {bar.wins}/{bar.total}
                  </span>
                </div>

                {/* Diverging Bar Track (flat --success / --error fills, zero gradients) */}
                <div className="grid grid-cols-2 items-center">
                  <div className="flex justify-end border-r border-[var(--border)] pr-0.5">
                    {!isPositive && bar.netPnlInr < 0 && (
                      <div
                        className="h-3 rounded-l-sm bg-[var(--error)]"
                        style={{ width: `${Math.max(4, widthPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-start pl-0.5">
                    {isPositive && bar.netPnlInr > 0 && (
                      <div
                        className="h-3 rounded-r-sm bg-[var(--success)]"
                        style={{ width: `${Math.max(4, widthPct)}%` }}
                      />
                    )}
                  </div>
                </div>

                <div
                  className={`text-right font-mono text-xs tabular-nums ${
                    bar.netPnlInr > 0
                      ? "font-semibold text-[var(--success)]"
                      : bar.netPnlInr < 0
                      ? "font-semibold text-[var(--error)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {fmtInrCompact(bar.netPnlInr)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ClosedTradesChart({
  closedTrades,
  activeFilter,
  onFilterChange,
}: ClosedTradesChartProps) {
  const fyMonthBars = useMemo(() => {
    const rows = aggregateBy(closedTrades, (t) => t.fyMonth || "Unknown");
    return rows.sort((a, b) => b.label.localeCompare(a.label));
  }, [closedTrades]);

  const strategyBars = useMemo(() => {
    const rows = aggregateBy(closedTrades, (t) => t.strategy || "Unassigned");
    return rows.sort((a, b) => b.netPnlInr - a.netPnlInr);
  }, [closedTrades]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <DivergingBarPanel
        title="FY-Month Realized P&L"
        subtitle="Click any FY-Month bar to filter closed trades below."
        bars={fyMonthBars}
        activeValue={activeFilter.fyMonth}
        onSelect={(label) =>
          onFilterChange({
            ...activeFilter,
            fyMonth: activeFilter.fyMonth === label ? undefined : label,
          })
        }
      />
      <DivergingBarPanel
        title="Strategy-Wise Realized P&L"
        subtitle="Click any Strategy bar to filter closed trades below."
        bars={strategyBars}
        activeValue={activeFilter.strategy}
        onSelect={(label) =>
          onFilterChange({
            ...activeFilter,
            strategy: activeFilter.strategy === label ? undefined : label,
          })
        }
      />
    </div>
  );
}
