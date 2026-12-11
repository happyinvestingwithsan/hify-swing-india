"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  List,
  Rocket,
  X,
} from "lucide-react";
import { CloseLotModal } from "@/components/CloseLotModal";
import type { OpenTradeRow } from "@/components/OpenHoldingsVisual";
import {
  type ColumnFilters,
  type SortState,
  SortableTh,
  filterAndSortRows,
  toggleSort,
} from "@/components/SortableTh";
import type { TickerConsolidatedRow } from "@/lib/journal-engine";
import type { AdminConfig, GttStatus } from "@/lib/types";

interface OpenTradesTableProps {
  openTrades: OpenTradeRow[];
  consolidatedHoldings: TickerConsolidatedRow[];
  config: AdminConfig;
  capitalBaseInr: number;
  selectedTicker: string | null;
  onClearSelectedTicker: () => void;
  onRefresh: () => void | Promise<void>;
}

type ViewMode = "line_items" | "consolidated";

type LineSortKey =
  | "ticker"
  | "buyDate"
  | "remainingQty"
  | "buyPrice"
  | "cmp"
  | "currGainPct"
  | "targetPrice"
  | "gttSellStatus"
  | "strategy"
  | "marketCapTier"
  | "investedInr"
  | "currentValueInr"
  | "allocPct"
  | "daysOpen";

type ConsolidatedSortKey =
  | "ticker"
  | "lotCount"
  | "totalQty"
  | "weightedAvgBuyPrice"
  | "totalBuyValue"
  | "cmpDerived"
  | "totalCurrentValue"
  | "unrealizedPnlInr"
  | "allocatedPct"
  | "maxCapLimitPct"
  | "allocLeftPct";

interface GttPayloadPreview {
  ticker: string;
  accountId: string;
  payloadJson: string;
  note: string | null;
}

function fmtInr(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function gttBadgeClass(status: GttStatus): string {
  switch (status) {
    case "PLACED":
    case "TRIGGERED":
      return "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]";
    case "PLANNED":
      return "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]";
    case "CANCELLED":
      return "border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)]";
    default:
      return "border-[var(--border)] bg-[var(--section-bg)] text-[var(--text-muted)]";
  }
}

export function OpenTradesTable({
  openTrades,
  consolidatedHoldings,
  config,
  capitalBaseInr,
  selectedTicker,
  onClearSelectedTicker,
  onRefresh,
}: OpenTradesTableProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("line_items");
  const [showFullView, setShowFullView] = useState(false);
  const [expandedUuids, setExpandedUuids] = useState<Record<string, boolean>>({});
  const [closingTrade, setClosingTrade] = useState<OpenTradeRow | null>(null);

  const [gttLoadingUuid, setGttLoadingUuid] = useState<string | null>(null);
  const [gttError, setGttError] = useState<string | null>(null);
  const [gttPreview, setGttPreview] = useState<GttPayloadPreview | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const [lineSort, setLineSort] = useState<SortState<LineSortKey>>({
    key: "currGainPct",
    dir: "desc",
  });
  const [lineFilters, setLineFilters] = useState<ColumnFilters<LineSortKey>>({});

  const [consSort, setConsSort] = useState<SortState<ConsolidatedSortKey>>({
    key: "allocatedPct",
    dir: "desc",
  });
  const [consFilters, setConsFilters] = useState<
    ColumnFilters<ConsolidatedSortKey>
  >({});

  const toggleExpand = (tradeUuid: string) => {
    setExpandedUuids((prev) => ({
      ...prev,
      [tradeUuid]: !prev[tradeUuid],
    }));
  };

  const tickerScopedOpenTrades = useMemo(() => {
    if (!selectedTicker) return openTrades;
    return openTrades.filter((t) => t.ticker === selectedTicker);
  }, [openTrades, selectedTicker]);

  const tickerScopedConsolidated = useMemo(() => {
    if (!selectedTicker) return consolidatedHoldings;
    return consolidatedHoldings.filter((c) => c.ticker === selectedTicker);
  }, [consolidatedHoldings, selectedTicker]);

  const filteredLineItems = useMemo(
    () =>
      filterAndSortRows(
        tickerScopedOpenTrades,
        lineFilters,
        lineSort,
        (row, key) => {
          switch (key) {
            case "ticker":
              return `${row.ticker} ${row.accountId} ${row.listUniverse}`;
            case "buyDate":
              return row.buyDate;
            case "remainingQty":
              return row.remainingQty;
            case "buyPrice":
              return row.buyPrice;
            case "cmp":
              return row.cmp;
            case "currGainPct":
              return row.metrics.currGainPct;
            case "targetPrice":
              return row.targetPrice;
            case "gttSellStatus":
              return row.gttSellStatus;
            case "strategy":
              return row.strategy;
            case "marketCapTier":
              return row.marketCapTier ?? "UNCLASSIFIED";
            case "investedInr":
              return row.metrics.buyValue;
            case "currentValueInr":
              return row.metrics.currentValue;
            case "allocPct":
              return capitalBaseInr > 0
                ? (row.metrics.buyValue / capitalBaseInr) * 100
                : 0;
            case "daysOpen":
              return row.metrics.daysOpen;
          }
        }
      ),
    [tickerScopedOpenTrades, lineFilters, lineSort, capitalBaseInr]
  );

  const filteredConsolidated = useMemo(
    () =>
      filterAndSortRows(
        tickerScopedConsolidated,
        consFilters,
        consSort,
        (row, key) => {
          switch (key) {
            case "ticker":
              return `${row.ticker} ${row.listUniverse} ${row.accountIds.join(" ")}`;
            case "lotCount":
              return row.lotCount;
            case "totalQty":
              return row.totalQty;
            case "weightedAvgBuyPrice":
              return row.weightedAvgBuyPrice;
            case "totalBuyValue":
              return row.totalBuyValue;
            case "cmpDerived":
              return row.totalCurrentValue !== null && row.totalQty > 0
                ? row.totalCurrentValue / row.totalQty
                : null;
            case "totalCurrentValue":
              return row.totalCurrentValue;
            case "unrealizedPnlInr":
              return row.totalCurrentValue !== null
                ? row.totalCurrentValue - row.totalBuyValue
                : null;
            case "allocatedPct":
              return row.allocatedPct;
            case "maxCapLimitPct":
              return row.maxCapLimitPct;
            case "allocLeftPct":
              return row.allocLeftPct;
          }
        }
      ),
    [tickerScopedConsolidated, consFilters, consSort]
  );

  async function handleCreateSellGtt(trade: OpenTradeRow) {
    setGttLoadingUuid(trade.tradeUuid);
    setGttError(null);
    setCopiedPayload(false);
    try {
      const triggerPrice = trade.targetPrice ?? trade.cmp ?? trade.buyPrice;
      const lastPrice = trade.cmp ?? trade.buyPrice;

      const res = await fetch("/api/broker/gtt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PAYLOAD",
          accountId: trade.accountId,
          ticker: trade.ticker,
          side: "SELL",
          triggerPrice,
          qty: trade.remainingQty,
          lastPrice,
          tradeUuid: trade.tradeUuid,
        }),
      });

      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        note?: string | null;
        payload?: unknown;
      };

      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to generate Sell GTT payload.");
      }

      setGttPreview({
        ticker: trade.ticker,
        accountId: trade.accountId,
        payloadJson: JSON.stringify(json.payload ?? {}, null, 2),
        note: json.note ?? null,
      });

      await onRefresh();
    } catch (err) {
      setGttError(
        err instanceof Error ? err.message : "Failed to generate Sell GTT."
      );
    } finally {
      setGttLoadingUuid(null);
    }
  }

  async function handleCopyGttJson() {
    if (!gttPreview) return;
    try {
      await navigator.clipboard.writeText(gttPreview.payloadJson);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      setCopiedPayload(false);
    }
  }

  const lineColSpan = showFullView ? 16 : 10;

  return (
    <div className="space-y-3">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            {viewMode === "line_items"
              ? "Open Trades · Non-FIFO Line Items"
              : "Open Trades · Ticker Consolidated (Read-Only)"}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {viewMode === "line_items"
              ? "Every buy execution tracked as an independent lot. Click chevron for lot details."
              : "Weighted average buy price for Kite/Dhan matching & cost-based cap allocation."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedTicker && (
            <button
              type="button"
              onClick={onClearSelectedTicker}
              className="flex items-center gap-1 rounded-md border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 py-1 text-xs font-medium text-[var(--primary-deep)]"
            >
              Ticker: {selectedTicker}
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {viewMode === "line_items" && (
            <button
              type="button"
              onClick={() => setShowFullView((v) => !v)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                showFullView
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-deep)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-main)] hover:bg-[var(--surface-raised)]"
              }`}
            >
              {showFullView ? "Tier 3: Full View On" : "Tier 3: Full View"}
            </button>
          )}

          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("line_items")}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "line_items"
                  ? "bg-[var(--primary)] text-[#18181B]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Line Items (Non-FIFO)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("consolidated")}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "consolidated"
                  ? "bg-[var(--primary)] text-[#18181B]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Ticker Consolidated
            </button>
          </div>
        </div>
      </div>

      {/* GTT Error Banner */}
      {gttError && (
        <div className="flex items-center justify-between rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
          <span>{gttError}</span>
          <button
            type="button"
            onClick={() => setGttError(null)}
            className="ml-2 font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* GTT Copyable JSON Banner */}
      {gttPreview && (
        <div className="hify-card rounded-lg border-[var(--primary)]/50 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[var(--text-main)]">
                Kite Sell GTT Payload · {gttPreview.ticker} ({gttPreview.accountId})
              </span>
              {gttPreview.note && (
                <p className="mt-0.5 text-[11px] text-[var(--warning)]">
                  {gttPreview.note}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyGttJson}
                className="btn-secondary flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium"
              >
                {copiedPayload ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGttPreview(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-raised)]"
                aria-label="Close GTT payload banner"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <pre className="max-h-40 overflow-auto rounded border border-[var(--border)] bg-[var(--section-bg)] p-2.5 font-mono text-[11px] text-[var(--text-main)]">
            {gttPreview.payloadJson}
          </pre>
        </div>
      )}

      {/* VIEW 1: LINE ITEMS (NON-FIFO) */}
      {viewMode === "line_items" && (
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
              <tr>
                <th className="w-8 px-2 py-2" aria-label="Expand row" />
                <SortableTh
                  label="Ticker / Account / List"
                  sortKey="ticker"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={lineFilters.ticker}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, ticker: v }))
                  }
                />
                <SortableTh
                  label="Buy Date"
                  sortKey="buyDate"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.buyDate}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, buyDate: v }))
                  }
                />
                <SortableTh
                  label="Rem Qty"
                  sortKey="remainingQty"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.remainingQty}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, remainingQty: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Buy Price"
                  sortKey="buyPrice"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.buyPrice}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, buyPrice: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="CMP"
                  sortKey="cmp"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.cmp}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, cmp: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Unrealized P&L"
                  sortKey="currGainPct"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.currGainPct}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, currGainPct: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Target"
                  sortKey="targetPrice"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={lineFilters.targetPrice}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, targetPrice: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Sell GTT"
                  sortKey="gttSellStatus"
                  sort={lineSort}
                  onSort={(k) => setLineSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={lineFilters.gttSellStatus}
                  onFilterChange={(v) =>
                    setLineFilters((p) => ({ ...p, gttSellStatus: v }))
                  }
                  filterOptions={["NONE", "PLANNED", "PLACED", "TRIGGERED", "CANCELLED"]}
                />

                {showFullView && (
                  <>
                    <SortableTh
                      label="Strategy"
                      sortKey="strategy"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "asc"))}
                      filterValue={lineFilters.strategy}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, strategy: v }))
                      }
                    />
                    <SortableTh
                      label="Mkt Cap"
                      sortKey="marketCapTier"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "asc"))}
                      filterValue={lineFilters.marketCapTier}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, marketCapTier: v }))
                      }
                      filterOptions={["LARGE", "MID", "SMALL", "MICRO", "UNCLASSIFIED"]}
                    />
                    <SortableTh
                      label="Invested ₹"
                      sortKey="investedInr"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                      filterValue={lineFilters.investedInr}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, investedInr: v }))
                      }
                      alignRight
                    />
                    <SortableTh
                      label="Curr Value ₹"
                      sortKey="currentValueInr"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                      filterValue={lineFilters.currentValueInr}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, currentValueInr: v }))
                      }
                      alignRight
                    />
                    <SortableTh
                      label="% Alloc"
                      sortKey="allocPct"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                      filterValue={lineFilters.allocPct}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, allocPct: v }))
                      }
                      alignRight
                    />
                    <SortableTh
                      label="Days"
                      sortKey="daysOpen"
                      sort={lineSort}
                      onSort={(k) => setLineSort((p) => toggleSort(p, k, "desc"))}
                      filterValue={lineFilters.daysOpen}
                      onFilterChange={(v) =>
                        setLineFilters((p) => ({ ...p, daysOpen: v }))
                      }
                      alignRight
                    />
                  </>
                )}

                <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredLineItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={lineColSpan}
                    className="px-3 py-8 text-center text-xs text-[var(--text-muted)]"
                  >
                    No open trade lots match the current filter.
                  </td>
                </tr>
              ) : (
                filteredLineItems.map((trade) => {
                  const isExpanded = Boolean(expandedUuids[trade.tradeUuid]);
                  const gainInr = trade.metrics.gainInr;
                  const gainPct = trade.metrics.currGainPct;
                  const allocPct =
                    capitalBaseInr > 0
                      ? (trade.metrics.buyValue / capitalBaseInr) * 100
                      : 0;
                  const capLimit = trade.marketCapTier
                    ? config.marketCapLimits[trade.marketCapTier]
                    : null;
                  const pctFromAth =
                    trade.cmp !== null &&
                    trade.athPrice !== null &&
                    trade.athPrice > 0
                      ? ((trade.cmp - trade.athPrice) / trade.athPrice) * 100
                      : null;

                  return (
                    <Fragment key={trade.tradeUuid}>
                      <tr className="hover:bg-[var(--surface-raised)]/60">
                        <td className="px-2 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleExpand(trade.tradeUuid)}
                            className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--section-bg)] hover:text-[var(--text-main)]"
                            aria-label={
                              isExpanded ? "Collapse lot details" : "Expand lot details"
                            }
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-[var(--text-main)]">
                            {trade.ticker}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                            <span className="font-mono">{trade.accountId}</span>
                            <span>·</span>
                            <span className="rounded bg-[var(--section-bg)] px-1 py-0.2 font-mono font-semibold">
                              {trade.listUniverse}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-muted)]">
                          {trade.buyDate}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                          {trade.remainingQty}
                          {trade.qty !== trade.remainingQty && (
                            <span className="ml-1 text-[10px] text-[var(--text-muted)]">
                              /{trade.qty}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                          {fmtInr(trade.buyPrice)}
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                          {trade.cmp !== null ? fmtInr(trade.cmp) : "—"}
                        </td>

                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            gainInr !== null && gainInr > 0
                              ? "text-[var(--success)]"
                              : gainInr !== null && gainInr < 0
                              ? "text-[var(--error)]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          <div className="font-semibold">
                            {gainInr !== null
                              ? `${gainInr > 0 ? "+" : ""}${fmtInr(gainInr)}`
                              : "—"}
                          </div>
                          <div className="text-[10px]">{fmtPct(gainPct)}</div>
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                          {trade.targetPrice !== null
                            ? fmtInr(trade.targetPrice)
                            : "—"}
                        </td>

                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${gttBadgeClass(
                              trade.gttSellStatus
                            )}`}
                          >
                            {trade.gttSellStatus}
                          </span>
                        </td>

                        {showFullView && (
                          <>
                            <td className="px-3 py-2.5 text-[var(--text-muted)]">
                              {trade.strategy}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                              {trade.marketCapTier ?? "UNCLASSIFIED"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                              {fmtInr(trade.metrics.buyValue, 0)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                              {trade.metrics.currentValue !== null
                                ? fmtInr(trade.metrics.currentValue, 0)
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                              {allocPct.toFixed(2)}%
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-muted)]">
                              {trade.metrics.daysOpen}d
                            </td>
                          </>
                        )}

                        <td className="px-3 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCreateSellGtt(trade)}
                              disabled={gttLoadingUuid === trade.tradeUuid}
                              className="btn-secondary flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium disabled:opacity-50"
                              title="Generate Kite Sell GTT Payload"
                            >
                              <Rocket className="h-3 w-3 text-[var(--primary-deep)]" />
                              {gttLoadingUuid === trade.tradeUuid
                                ? "GTT..."
                                : "Sell GTT"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setClosingTrade(trade)}
                              className="btn-primary rounded px-2.5 py-1 text-[11px]"
                            >
                              Close Lot
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Tier 2 Expandable Row Drawer */}
                      {isExpanded && (
                        <tr className="bg-[var(--section-bg)]/60">
                          <td colSpan={lineColSpan} className="px-4 py-3">
                            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  Trade UUID
                                </div>
                                <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-main)]">
                                  {trade.tradeUuid}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  Strategy
                                </div>
                                <div className="mt-0.5 font-medium text-[var(--text-main)]">
                                  {trade.strategy}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  Market Cap &amp; % Alloc
                                </div>
                                <div className="mt-0.5 font-mono tabular-nums text-[var(--text-main)]">
                                  {trade.marketCapTier ?? "UNCLASSIFIED"} ·{" "}
                                  {allocPct.toFixed(2)}%
                                  {capLimit !== null ? ` / ${capLimit}%` : ""}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  Days Held
                                </div>
                                <div className="mt-0.5 font-mono tabular-nums text-[var(--text-main)]">
                                  {trade.metrics.daysOpen} days
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  Annualized Return %
                                </div>
                                <div
                                  className={`mt-0.5 font-mono font-semibold tabular-nums ${
                                    trade.metrics.annualizedPct !== null &&
                                    trade.metrics.annualizedPct > 0
                                      ? "text-[var(--success)]"
                                      : trade.metrics.annualizedPct !== null &&
                                        trade.metrics.annualizedPct < 0
                                      ? "text-[var(--error)]"
                                      : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {fmtPct(trade.metrics.annualizedPct)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                                  ATH &amp; % from ATH
                                </div>
                                <div className="mt-0.5 font-mono tabular-nums text-[var(--text-main)]">
                                  {trade.athPrice !== null
                                    ? `${fmtInr(trade.athPrice)} (${fmtPct(
                                        pctFromAth
                                      )})`
                                    : "—"}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 2: TICKER CONSOLIDATED (READ-ONLY) */}
      {viewMode === "consolidated" && (
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
              <tr>
                <SortableTh
                  label="Ticker"
                  sortKey="ticker"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={consFilters.ticker}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, ticker: v }))
                  }
                />
                <SortableTh
                  label="Lots"
                  sortKey="lotCount"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.lotCount}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, lotCount: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Total Qty"
                  sortKey="totalQty"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.totalQty}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, totalQty: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Wtd Avg Buy"
                  sortKey="weightedAvgBuyPrice"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.weightedAvgBuyPrice}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, weightedAvgBuyPrice: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Total Cost"
                  sortKey="totalBuyValue"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.totalBuyValue}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, totalBuyValue: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="CMP"
                  sortKey="cmpDerived"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.cmpDerived}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, cmpDerived: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Market Value"
                  sortKey="totalCurrentValue"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.totalCurrentValue}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, totalCurrentValue: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Unrealized P&L"
                  sortKey="unrealizedPnlInr"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.unrealizedPnlInr}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, unrealizedPnlInr: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Cost % Alloc"
                  sortKey="allocatedPct"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.allocatedPct}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, allocatedPct: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Max Cap %"
                  sortKey="maxCapLimitPct"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={consFilters.maxCapLimitPct}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, maxCapLimitPct: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="% Alloc Left"
                  sortKey="allocLeftPct"
                  sort={consSort}
                  onSort={(k) => setConsSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={consFilters.allocLeftPct}
                  onFilterChange={(v) =>
                    setConsFilters((p) => ({ ...p, allocLeftPct: v }))
                  }
                  alignRight
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredConsolidated.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="px-3 py-8 text-center text-xs text-[var(--text-muted)]"
                  >
                    No consolidated holdings match the current filter.
                  </td>
                </tr>
              ) : (
                filteredConsolidated.map((row) => {
                  const cmpDerived =
                    row.totalCurrentValue !== null && row.totalQty > 0
                      ? row.totalCurrentValue / row.totalQty
                      : null;
                  const unrealizedPnl =
                    row.totalCurrentValue !== null
                      ? row.totalCurrentValue - row.totalBuyValue
                      : null;

                  return (
                    <tr
                      key={row.ticker}
                      className="hover:bg-[var(--surface-raised)]/60"
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[var(--text-main)]">
                          {row.ticker}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                          <span className="rounded bg-[var(--section-bg)] px-1 py-0.2 font-mono font-semibold">
                            {row.listUniverse}
                          </span>
                          <span>{row.marketCapTier ?? "UNCLASSIFIED"}</span>
                          <span>·</span>
                          <span className="font-mono">
                            {row.accountIds.join(", ")}
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.lotCount}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.totalQty}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {fmtInr(row.weightedAvgBuyPrice)}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {fmtInr(row.totalBuyValue, 0)}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {cmpDerived !== null ? fmtInr(cmpDerived) : "—"}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.totalCurrentValue !== null
                          ? fmtInr(row.totalCurrentValue, 0)
                          : "—"}
                      </td>

                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          unrealizedPnl !== null && unrealizedPnl > 0
                            ? "text-[var(--success)]"
                            : unrealizedPnl !== null && unrealizedPnl < 0
                            ? "text-[var(--error)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        <div className="font-semibold">
                          {unrealizedPnl !== null
                            ? `${unrealizedPnl > 0 ? "+" : ""}${fmtInr(
                                unrealizedPnl,
                                0
                              )}`
                            : "—"}
                        </div>
                        <div className="text-[10px]">
                          {fmtPct(row.weightedGainPct)}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.allocatedPct.toFixed(2)}%
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-muted)]">
                        {row.maxCapLimitPct !== null
                          ? `${row.maxCapLimitPct.toFixed(2)}%`
                          : "—"}
                      </td>

                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          row.allocLeftPct === null
                            ? "text-[var(--text-muted)]"
                            : row.allocLeftPct < 0
                            ? "text-[var(--error)]"
                            : row.allocLeftPct < 0.5
                            ? "text-[var(--warning)]"
                            : "text-[var(--success)]"
                        }`}
                      >
                        {row.allocLeftPct !== null
                          ? `${row.allocLeftPct.toFixed(2)}%`
                          : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Non-FIFO Close Lot Modal */}
      <CloseLotModal
        trade={closingTrade}
        onClose={() => setClosingTrade(null)}
        onRefresh={onRefresh}
      />
    </div>
  );
}
