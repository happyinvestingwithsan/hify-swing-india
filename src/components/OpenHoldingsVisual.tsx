"use client";

import { useMemo } from "react";
import type { OpenTradeMetrics, TickerConsolidatedRow } from "@/lib/journal-engine";
import type { OpenTrade } from "@/lib/types";

export interface OpenTradeRow extends OpenTrade {
  metrics: OpenTradeMetrics;
}

interface OpenHoldingsVisualProps {
  openTrades: OpenTradeRow[];
  consolidatedHoldings: TickerConsolidatedRow[];
  selectedTicker: string | null;
  onSelectTicker: (ticker: string) => void;
}

interface TickerPnlBar {
  ticker: string;
  lotCount: number;
  investedInr: number;
  unrealizedPnlInr: number;
  unrealizedPnlPct: number | null;
  hasCmp: boolean;
}

function fmtInrCompact(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
  return `${value < 0 ? "-" : value > 0 ? "+" : ""}₹${formatted}`;
}

function fmtInrPlain(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

export function OpenHoldingsVisual({
  openTrades,
  consolidatedHoldings,
  selectedTicker,
  onSelectTicker,
}: OpenHoldingsVisualProps) {
  const stats = useMemo(() => {
    let gttCovered = 0;
    let gttUncovered = 0;
    let totalInvestedInr = 0;
    let totalUnrealizedPnlInr = 0;
    let pricedInvestedInr = 0;

    const byTicker = new Map<
      string,
      {
        lotCount: number;
        investedInr: number;
        pricedInvestedInr: number;
        unrealizedPnlInr: number;
        hasCmp: boolean;
      }
    >();

    for (const trade of openTrades) {
      if (trade.gttSellStatus === "PLACED" || trade.gttSellStatus === "PLANNED") {
        gttCovered += 1;
      } else {
        gttUncovered += 1;
      }

      const buyVal = trade.metrics.buyValue;
      totalInvestedInr += buyVal;
      if (trade.metrics.gainInr !== null) {
        totalUnrealizedPnlInr += trade.metrics.gainInr;
        pricedInvestedInr += buyVal;
      }

      const existing = byTicker.get(trade.ticker) ?? {
        lotCount: 0,
        investedInr: 0,
        pricedInvestedInr: 0,
        unrealizedPnlInr: 0,
        hasCmp: false,
      };

      existing.lotCount += 1;
      existing.investedInr += buyVal;
      if (trade.metrics.gainInr !== null) {
        existing.unrealizedPnlInr += trade.metrics.gainInr;
        existing.pricedInvestedInr += buyVal;
        existing.hasCmp = true;
      }
      byTicker.set(trade.ticker, existing);
    }

    const totalUnrealizedPct =
      pricedInvestedInr > 0
        ? (totalUnrealizedPnlInr / pricedInvestedInr) * 100
        : null;

    const bars: TickerPnlBar[] = Array.from(byTicker.entries())
      .map(([ticker, agg]) => ({
        ticker,
        lotCount: agg.lotCount,
        investedInr: agg.investedInr,
        unrealizedPnlInr: agg.unrealizedPnlInr,
        unrealizedPnlPct:
          agg.pricedInvestedInr > 0
            ? (agg.unrealizedPnlInr / agg.pricedInvestedInr) * 100
            : null,
        hasCmp: agg.hasCmp,
      }))
      .sort(
        (a, b) => Math.abs(b.unrealizedPnlInr) - Math.abs(a.unrealizedPnlInr)
      );

    const maxAbsPnl = bars.reduce(
      (max, b) => Math.max(max, Math.abs(b.unrealizedPnlInr)),
      0
    );

    return {
      openLots: openTrades.length,
      uniqueTickers: consolidatedHoldings.length,
      gttCovered,
      gttUncovered,
      totalInvestedInr,
      totalUnrealizedPnlInr,
      totalUnrealizedPct,
      bars,
      maxAbsPnl,
    };
  }, [openTrades, consolidatedHoldings.length]);

  return (
    <div className="space-y-3">
      {/* Summary Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Open Lots
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-main)]">
            {stats.openLots}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            Cost {fmtInrPlain(stats.totalInvestedInr)}
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Unique Tickers
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-main)]">
            {stats.uniqueTickers}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Non-FIFO lots active
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Sell GTT Coverage
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-semibold tabular-nums">
            <span className="text-[var(--success)]">{stats.gttCovered}</span>
            <span className="text-xs font-normal text-[var(--text-muted)]">/</span>
            <span
              className={
                stats.gttUncovered > 0
                  ? "text-[var(--warning)]"
                  : "text-[var(--text-muted)]"
              }
            >
              {stats.gttUncovered}
            </span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Covered vs Uncovered
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Total Unrealized P&amp;L
          </div>
          <div
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
              stats.totalUnrealizedPnlInr > 0
                ? "text-[var(--success)]"
                : stats.totalUnrealizedPnlInr < 0
                ? "text-[var(--error)]"
                : "text-[var(--text-main)]"
            }`}
          >
            {fmtInrCompact(stats.totalUnrealizedPnlInr)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {stats.totalUnrealizedPct !== null
              ? `${stats.totalUnrealizedPct > 0 ? "+" : ""}${stats.totalUnrealizedPct.toFixed(2)}% on priced lots`
              : "Awaiting CMP"}
          </div>
        </div>
      </div>

      {/* Diverging Horizontal P&L Bar Chart */}
      {stats.bars.length > 0 && (
        <div className="hify-card rounded-lg p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-main)]">
                Unrealized P&amp;L by Ticker (Click bar to filter)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Sorted by absolute ₹ unrealized P&amp;L descending.
              </p>
            </div>
            {selectedTicker && (
              <button
                type="button"
                onClick={() => onSelectTicker(selectedTicker)}
                className="rounded border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--primary-deep)]"
              >
                Filtering: {selectedTicker} ×
              </button>
            )}
          </div>

          <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
            {stats.bars.map((bar) => {
              const isPositive = bar.unrealizedPnlInr >= 0;
              const widthPct =
                stats.maxAbsPnl > 0
                  ? Math.min(100, (Math.abs(bar.unrealizedPnlInr) / stats.maxAbsPnl) * 100)
                  : 0;
              const isSelected = selectedTicker === bar.ticker;

              return (
                <button
                  key={bar.ticker}
                  type="button"
                  onClick={() => onSelectTicker(bar.ticker)}
                  className={`grid w-full grid-cols-[110px_1fr_130px] items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--surface-raised)] ${
                    isSelected
                      ? "bg-[var(--primary-soft)] ring-1 ring-[var(--primary)]"
                      : ""
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="truncate text-xs font-semibold text-[var(--text-main)]">
                      {bar.ticker}
                    </span>
                    <span className="rounded bg-[var(--section-bg)] px-1 py-0.2 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                      {bar.lotCount}
                    </span>
                  </div>

                  {/* Diverging Bar Track */}
                  <div className="grid grid-cols-2 items-center">
                    {/* Negative (Left) */}
                    <div className="flex justify-end border-r border-[var(--border)] pr-0.5">
                      {!isPositive && bar.unrealizedPnlInr < 0 && (
                        <div
                          className="h-3 rounded-l-sm bg-[var(--error)]"
                          style={{ width: `${Math.max(4, widthPct)}%` }}
                        />
                      )}
                    </div>
                    {/* Positive (Right) */}
                    <div className="flex justify-start pl-0.5">
                      {isPositive && bar.unrealizedPnlInr > 0 && (
                        <div
                          className="h-3 rounded-r-sm bg-[var(--success)]"
                          style={{ width: `${Math.max(4, widthPct)}%` }}
                        />
                      )}
                    </div>
                  </div>

                  <div
                    className={`text-right font-mono text-[11px] tabular-nums ${
                      !bar.hasCmp
                        ? "text-[var(--text-muted)]"
                        : bar.unrealizedPnlInr > 0
                        ? "font-semibold text-[var(--success)]"
                        : bar.unrealizedPnlInr < 0
                        ? "font-semibold text-[var(--error)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {bar.hasCmp ? (
                      <>
                        {fmtInrCompact(bar.unrealizedPnlInr)}
                        {bar.unrealizedPnlPct !== null && (
                          <span className="ml-1 text-[10px] opacity-80">
                            ({bar.unrealizedPnlPct > 0 ? "+" : ""}
                            {bar.unrealizedPnlPct.toFixed(1)}%)
                          </span>
                        )}
                      </>
                    ) : (
                      "No CMP"
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
