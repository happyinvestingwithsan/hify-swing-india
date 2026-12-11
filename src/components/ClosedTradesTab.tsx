"use client";

import { useMemo, useState } from "react";
import {
  ClosedTradesChart,
  type ClosedTradeRow,
  type ClosedTradesChartFilter,
} from "@/components/ClosedTradesChart";
import {
  type ColumnFilters,
  SortableTh,
  type SortState,
  filterAndSortRows,
  toggleSort,
} from "@/components/SortableTh";

interface ClosedTradesTabProps {
  closedTrades: ClosedTradeRow[];
}

type ClosedSortKey =
  | "status"
  | "accountId"
  | "ticker"
  | "strategy"
  | "sellDate"
  | "sellPrice"
  | "qty"
  | "realizedPnlInr"
  | "annualizedPct"
  | "cmpAtView"
  | "gainAfterBookingPct";

function fmtInr(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

function fmtInrSigned(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : value > 0 ? "+" : ""}₹${formatted}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function pnlColorClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "text-[var(--text-muted)]";
  }
  if (value > 0) return "text-[var(--success)]";
  if (value < 0) return "text-[var(--error)]";
  return "text-[var(--text-main)]";
}

export function ClosedTradesTab({ closedTrades }: ClosedTradesTabProps) {
  const [chartFilter, setChartFilter] = useState<ClosedTradesChartFilter>({});
  const [sort, setSort] = useState<SortState<ClosedSortKey>>({
    key: "sellDate",
    dir: "desc",
  });
  const [filters, setFilters] = useState<ColumnFilters<ClosedSortKey>>({});

  const chartFilteredTrades = useMemo(() => {
    return closedTrades.filter((t) => {
      if (chartFilter.fyMonth && t.fyMonth !== chartFilter.fyMonth) {
        return false;
      }
      if (chartFilter.strategy && t.strategy !== chartFilter.strategy) {
        return false;
      }
      return true;
    });
  }, [closedTrades, chartFilter]);

  const visibleTrades = useMemo(
    () =>
      filterAndSortRows(
        chartFilteredTrades,
        filters,
        sort,
        (row, key): string | number | null | undefined => {
          switch (key) {
            case "status":
              return row.status;
            case "accountId":
              return row.accountId;
            case "ticker":
              return `${row.ticker} ${row.listUniverse}`;
            case "strategy":
              return row.strategy;
            case "sellDate":
              return row.sellDate;
            case "sellPrice":
              return row.sellPrice;
            case "qty":
              return row.qty;
            case "realizedPnlInr":
              return row.realizedPnlInr;
            case "annualizedPct":
              return row.annualizedPct;
            case "cmpAtView":
              return row.cmpAtView;
            case "gainAfterBookingPct":
              return row.gainAfterBookingPct;
          }
        }
      ),
    [chartFilteredTrades, filters, sort]
  );

  const summaryKpis = useMemo(() => {
    let totalRealizedPnlInr = 0;
    let totalBuyCostInr = 0;
    let wins = 0;
    let losses = 0;
    let annualizedSum = 0;
    let annualizedCount = 0;
    let gainAfterSum = 0;
    let gainAfterCount = 0;

    for (const t of visibleTrades) {
      totalRealizedPnlInr += t.realizedPnlInr;
      totalBuyCostInr += t.buyPrice * t.qty;
      if (t.realizedPnlInr > 0) {
        wins += 1;
      } else if (t.realizedPnlInr < 0) {
        losses += 1;
      }
      if (Number.isFinite(t.annualizedPct)) {
        annualizedSum += t.annualizedPct;
        annualizedCount += 1;
      }
      if (
        t.gainAfterBookingPct !== null &&
        Number.isFinite(t.gainAfterBookingPct)
      ) {
        gainAfterSum += t.gainAfterBookingPct;
        gainAfterCount += 1;
      }
    }

    const totalCount = visibleTrades.length;
    const winRatePct = totalCount > 0 ? (wins / totalCount) * 100 : 0;
    const avgAnnualizedPct =
      annualizedCount > 0 ? annualizedSum / annualizedCount : null;
    const avgGainAfterBookingPct =
      gainAfterCount > 0 ? gainAfterSum / gainAfterCount : null;
    const overallReturnPct =
      totalBuyCostInr > 0 ? (totalRealizedPnlInr / totalBuyCostInr) * 100 : null;

    return {
      totalRealizedPnlInr,
      overallReturnPct,
      avgAnnualizedPct,
      winRatePct,
      wins,
      losses,
      totalCount,
      avgGainAfterBookingPct,
      gainAfterCount,
    };
  }, [visibleTrades]);

  const hasChartFilter = Boolean(chartFilter.strategy || chartFilter.fyMonth);

  return (
    <div className="space-y-4">
      {/* 4 Summary KPIs */}
      <section
        aria-label="Closed Trades Summary KPIs"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Realized P&amp;L ₹
          </div>
          <div
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${pnlColorClass(
              summaryKpis.totalRealizedPnlInr
            )}`}
          >
            {fmtInrSigned(summaryKpis.totalRealizedPnlInr, 0)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {summaryKpis.totalCount} exits ·{" "}
            {fmtPct(summaryKpis.overallReturnPct)} on cost
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Avg Annualized % / XIRR
          </div>
          <div
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${pnlColorClass(
              summaryKpis.avgAnnualizedPct
            )}`}
          >
            {fmtPct(summaryKpis.avgAnnualizedPct)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Mean annualized return per lot
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Win Rate %
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text-main)]">
            {summaryKpis.winRatePct.toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            <span className="text-[var(--success)]">{summaryKpis.wins}W</span> /{" "}
            <span className="text-[var(--error)]">{summaryKpis.losses}L</span>
          </div>
        </div>

        <div className="hify-card rounded-lg px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Avg Gain After Booking %
          </div>
          <div
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${pnlColorClass(
              summaryKpis.avgGainAfterBookingPct
            )}`}
          >
            {fmtPct(summaryKpis.avgGainAfterBookingPct)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {summaryKpis.gainAfterCount} lots with live CMP
          </div>
        </div>
      </section>

      {/* Diverging Horizontal Bar Charts */}
      <ClosedTradesChart
        closedTrades={closedTrades}
        activeFilter={chartFilter}
        onFilterChange={setChartFilter}
      />

      {/* Table Header + Active Filter Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-main)]">
              Closed Trades &amp; Realized Performance
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Completed partial &amp; full exits with realized P&amp;L, annualized XIRR, and post-exit CMP tracking.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasChartFilter && (
            <div className="flex items-center gap-1.5 rounded-full border border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary-deep)] dark:text-[var(--primary)]">
              <span>
                Filtered:
                {chartFilter.fyMonth ? ` ${chartFilter.fyMonth}` : ""}
                {chartFilter.fyMonth && chartFilter.strategy ? " · " : ""}
                {chartFilter.strategy ? ` ${chartFilter.strategy}` : ""}
              </span>
              <button
                type="button"
                onClick={() => setChartFilter({})}
                className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-main)] hover:bg-[var(--surface-raised)]"
              >
                Clear
              </button>
            </div>
          )}

          <span className="rounded bg-[var(--section-bg)] px-2.5 py-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {visibleTrades.length} closed trades
          </span>
        </div>
      </div>

      {/* Closed Trades Sortable Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
            <tr>
              <SortableTh
                label="Status"
                sortKey="status"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                filterValue={filters.status}
                onFilterChange={(v) => setFilters((p) => ({ ...p, status: v }))}
                filterOptions={["FULLY_BOOKED", "PARTIAL_BOOKED"]}
              />
              <SortableTh
                label="Account"
                sortKey="accountId"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                filterValue={filters.accountId}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, accountId: v }))
                }
                filterOptions={["KITE_SELF", "KITE_FATHER", "DHAN_FATHER"]}
              />
              <SortableTh
                label="Ticker / List"
                sortKey="ticker"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                filterValue={filters.ticker}
                onFilterChange={(v) => setFilters((p) => ({ ...p, ticker: v }))}
              />
              <SortableTh
                label="Strategy"
                sortKey="strategy"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                filterValue={filters.strategy}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, strategy: v }))
                }
              />
              <SortableTh
                label="Buy / Sell Date"
                sortKey="sellDate"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.sellDate}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, sellDate: v }))
                }
              />
              <SortableTh
                label="Buy / Sell Price (₹)"
                sortKey="sellPrice"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.sellPrice}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, sellPrice: v }))
                }
                alignRight
              />
              <SortableTh
                label="Qty"
                sortKey="qty"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.qty}
                onFilterChange={(v) => setFilters((p) => ({ ...p, qty: v }))}
                alignRight
              />
              <SortableTh
                label="Realized P&L (₹ / %)"
                sortKey="realizedPnlInr"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.realizedPnlInr}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, realizedPnlInr: v }))
                }
                alignRight
              />
              <SortableTh
                label="Annualized %"
                sortKey="annualizedPct"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.annualizedPct}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, annualizedPct: v }))
                }
                alignRight
              />
              <SortableTh
                label="CMP (₹)"
                sortKey="cmpAtView"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.cmpAtView}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, cmpAtView: v }))
                }
                alignRight
              />
              <SortableTh
                label="Gain After Booking %"
                sortKey="gainAfterBookingPct"
                sort={sort}
                onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                filterValue={filters.gainAfterBookingPct}
                onFilterChange={(v) =>
                  setFilters((p) => ({ ...p, gainAfterBookingPct: v }))
                }
                alignRight
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {visibleTrades.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-3 py-8 text-center text-xs text-[var(--text-muted)]"
                >
                  No closed trades match the current filter.
                </td>
              </tr>
            ) : (
              visibleTrades.map((trade) => (
                <tr
                  key={trade.tradeUuid}
                  className="hover:bg-[var(--surface-raised)]/60"
                >
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        trade.status === "FULLY_BOOKED"
                          ? "bg-[var(--success)]/15 text-[var(--success)]"
                          : "bg-[var(--warning)]/15 text-[var(--warning)]"
                      }`}
                    >
                      {trade.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                    {trade.accountId}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[var(--text-main)]">
                        {trade.ticker}
                      </span>
                      <span className="rounded bg-[var(--section-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                        {trade.listUniverse}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-[var(--text-muted)] whitespace-nowrap">
                    {trade.strategy}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                    <div className="text-[var(--text-main)]">
                      {trade.sellDate}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Buy: {trade.buyDate}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-[var(--text-main)]">
                      {fmtInr(trade.sellPrice)}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Buy: {fmtInr(trade.buyPrice)}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)] whitespace-nowrap">
                    {trade.qty}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                    <div
                      className={`font-semibold ${pnlColorClass(
                        trade.realizedPnlInr
                      )}`}
                    >
                      {fmtInrSigned(trade.realizedPnlInr)}
                    </div>
                    <div
                      className={`text-[10px] ${pnlColorClass(
                        trade.realizedPct
                      )}`}
                    >
                      {fmtPct(trade.realizedPct)}
                    </div>
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${pnlColorClass(
                      trade.annualizedPct
                    )}`}
                  >
                    {fmtPct(trade.annualizedPct)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)] whitespace-nowrap">
                    {trade.cmpAtView !== null ? fmtInr(trade.cmpAtView) : "—"}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${pnlColorClass(
                      trade.gainAfterBookingPct
                    )}`}
                  >
                    {fmtPct(trade.gainAfterBookingPct)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
