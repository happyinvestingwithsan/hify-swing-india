"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AccountFilter,
  PrimaryTabKey,
  TopNav,
} from "@/components/TopNav";
import { ActionForDayPanel } from "@/components/ActionForDayPanel";
import { AdminConfigTab } from "@/components/AdminConfigTab";
import { OpenHoldingsVisual } from "@/components/OpenHoldingsVisual";
import { OpenTradesTable } from "@/components/OpenTradesTable";
import { OpportunitiesTab } from "@/components/OpportunitiesTab";
import { OverviewExposureChart } from "@/components/OverviewExposureChart";
import { ClosedTradesTab } from "@/components/ClosedTradesTab";
import type { ClosedTradeRow } from "@/components/ClosedTradesChart";
import type { DailyActionItem, FittedOpportunity } from "@/lib/action-engine";
import type { OpenTradeMetrics, TickerConsolidatedRow } from "@/lib/journal-engine";
import type {
  Account,
  AdminConfig,
  OpenTrade,
} from "@/lib/types";

interface OpenTradeRow extends OpenTrade {
  metrics: OpenTradeMetrics;
}

interface SummaryKpis {
  capitalBaseInr: number;
  availableCashInr: number;
  deployedCapitalInr: number;
  deployedPct: number;
  currentPortfolioValueInr: number;
  unrealizedPnlInr: number;
  unrealizedPnlPct: number;
  realizedPnlInr: number;
  openLotsCount: number;
  closedTradesCount: number;
  opportunitiesCount: number;
  readyOpportunitiesCount: number;
  dailyActionsCount: number;
  winRatePct: number;
}

interface JournalSummaryPayload {
  ok: boolean;
  accounts: Account[];
  config: AdminConfig;
  capitalBaseInr: number;
  availableCashInr: number;
  opportunities: FittedOpportunity[];
  openTrades: OpenTradeRow[];
  consolidatedHoldings: TickerConsolidatedRow[];
  closedTrades: ClosedTradeRow[];
  dailyActions: DailyActionItem[];
  kpis: SummaryKpis;
  error?: string;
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

function formatTimeHms(date: Date): string {
  return date.toLocaleTimeString("en-GB", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const DEFAULT_KPIS: SummaryKpis = {
  capitalBaseInr: 0,
  availableCashInr: 0,
  deployedCapitalInr: 0,
  deployedPct: 0,
  currentPortfolioValueInr: 0,
  unrealizedPnlInr: 0,
  unrealizedPnlPct: 0,
  realizedPnlInr: 0,
  openLotsCount: 0,
  closedTradesCount: 0,
  opportunitiesCount: 0,
  readyOpportunitiesCount: 0,
  dailyActionsCount: 0,
  winRatePct: 0,
};

export default function IndianStocksHomePage() {
  const [selectedAccountId, setSelectedAccountId] = useState<AccountFilter>("ALL");
  const [activeTab, setActiveTab] = useState<PrimaryTabKey>("overview");
  const [summary, setSummary] = useState<JournalSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRefreshingQuotes, setIsRefreshingQuotes] = useState(false);
  const [lastRefreshTime, setLastRefreshTime] = useState<string | null>(null);
  const [refreshBanner, setRefreshBanner] = useState<string | null>(null);

  // Selected ticker filter in Open Trades tab (clicked from OpenHoldingsVisual)
  const [selectedOpenTicker, setSelectedOpenTicker] = useState<string | null>(
    null
  );

  const fetchSummary = useCallback(async (accountId: AccountFilter) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/journal/summary?accountId=${encodeURIComponent(accountId)}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as JournalSummaryPayload;
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error ?? "Failed to load journal summary.");
      }
      setSummary(payload);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to load journal summary."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSummary(selectedAccountId);
  }, [fetchSummary, selectedAccountId]);

  const handleRefreshQuotes = useCallback(async () => {
    if (isRefreshingQuotes) return;
    setIsRefreshingQuotes(true);
    setRefreshBanner(null);
    try {
      const res = await fetch("/api/quotes/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updateDb: true }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        refreshedCount?: number;
        failedCount?: number;
        failed?: Array<{ ticker: string; yahooSymbol: string; error: string }>;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Quote refresh failed.");
      }
      setLastRefreshTime(formatTimeHms(new Date()));
      const missingTickers = (json.failed ?? []).map((f) => f.ticker).filter(Boolean);
      setRefreshBanner(
        `Refreshed ${json.refreshedCount ?? 0} CMP quotes${
          missingTickers.length > 0
            ? ` · Missing CMP (${missingTickers.length}): ${missingTickers.join(", ")}`
            : json.failedCount
              ? ` (${json.failedCount} failed)`
              : ""
        }.`
      );
      await fetchSummary(selectedAccountId);
    } catch (err) {
      setRefreshBanner(
        err instanceof Error ? err.message : "Failed to refresh live quotes."
      );
    } finally {
      setIsRefreshingQuotes(false);
    }
  }, [fetchSummary, isRefreshingQuotes, selectedAccountId]);

  const kpis = summary?.kpis ?? DEFAULT_KPIS;
  const capitalAllocationMode =
    summary?.config.capitalAllocationMode ?? "CONSOLIDATED";

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-3 py-4 sm:px-6">
      <TopNav
        selectedAccountId={selectedAccountId}
        onSelectAccount={setSelectedAccountId}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        tabCounts={{
          overview: kpis.dailyActionsCount,
          opportunities: kpis.opportunitiesCount,
          open: kpis.openLotsCount,
          closed: kpis.closedTradesCount,
        }}
        capitalBaseInr={kpis.capitalBaseInr}
        capitalAllocationMode={capitalAllocationMode}
        onRefreshQuotes={handleRefreshQuotes}
        isRefreshingQuotes={isRefreshingQuotes}
        lastRefreshTime={lastRefreshTime}
      />

      {refreshBanner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2 text-xs ${
            refreshBanner.includes("Missing CMP")
              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-main)]"
          }`}
        >
          <span>{refreshBanner}</span>
          <button
            type="button"
            onClick={() => setRefreshBanner(null)}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 px-4 py-3 text-xs text-[var(--error)]">
          {errorMsg}
        </div>
      )}

      {/* 5-Card KPI Strip */}
      <section
        aria-label="Portfolio KPIs"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        {/* 1. Capital Base */}
        <div className="hify-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Capital Base
          </div>
          <div className="mt-1.5 text-xl font-mono tabular-nums font-semibold text-[var(--text-main)]">
            {fmtInr(kpis.capitalBaseInr, 0)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
            Mode:{" "}
            <span className="font-medium text-[var(--text-main)]">
              {capitalAllocationMode === "CONSOLIDATED"
                ? "Consolidated"
                : "Per-Account"}
            </span>
          </div>
        </div>

        {/* 2. Deployed Cost */}
        <div className="hify-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Deployed Cost
          </div>
          <div className="mt-1.5 text-xl font-mono tabular-nums font-semibold text-[var(--text-main)]">
            {fmtInr(kpis.deployedCapitalInr, 0)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {kpis.deployedPct.toFixed(1)}% of Cap Base · {kpis.openLotsCount} lots
          </div>
        </div>

        {/* 3. Unrealized P&L */}
        <div className="hify-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Unrealized P&amp;L
          </div>
          <div
            className={`mt-1.5 text-xl font-mono tabular-nums font-semibold ${
              kpis.unrealizedPnlInr > 0
                ? "text-[var(--success)]"
                : kpis.unrealizedPnlInr < 0
                ? "text-[var(--error)]"
                : "text-[var(--text-main)]"
            }`}
          >
            {fmtInr(kpis.unrealizedPnlInr, 0)}
          </div>
          <div
            className={`mt-1 text-[11px] font-mono tabular-nums ${
              kpis.unrealizedPnlPct > 0
                ? "text-[var(--success)]"
                : kpis.unrealizedPnlPct < 0
                ? "text-[var(--error)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {fmtPct(kpis.unrealizedPnlPct)} on valued lots
          </div>
        </div>

        {/* 4. Realized P&L */}
        <div className="hify-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Realized P&amp;L
          </div>
          <div
            className={`mt-1.5 text-xl font-mono tabular-nums font-semibold ${
              kpis.realizedPnlInr > 0
                ? "text-[var(--success)]"
                : kpis.realizedPnlInr < 0
                ? "text-[var(--error)]"
                : "text-[var(--text-main)]"
            }`}
          >
            {fmtInr(kpis.realizedPnlInr, 0)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            Win Rate: {kpis.winRatePct.toFixed(1)}% ({kpis.closedTradesCount} closed)
          </div>
        </div>

        {/* 5. Available Cash */}
        <div className="hify-card rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Available Cash
          </div>
          <div className="mt-1.5 text-xl font-mono tabular-nums font-semibold text-[var(--text-main)]">
            {fmtInr(kpis.availableCashInr, 0)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {kpis.readyOpportunitiesCount} / {kpis.opportunitiesCount} opps cash-ready
          </div>
        </div>
      </section>

      {/* Active Tab Content Container */}
      <main className="hify-card flex-1 rounded-xl p-4 sm:p-5">
        {loading && !summary ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
            Loading Indian Stocks journal summary...
          </div>
        ) : null}

        {/* TAB: OVERVIEW */}
        {activeTab === "overview" && summary && (
          <div className="space-y-4">
            <OverviewExposureChart
              accounts={summary.accounts}
              openTrades={summary.openTrades}
              config={summary.config}
              capitalBaseInr={kpis.capitalBaseInr}
              deployedCapitalInr={kpis.deployedCapitalInr}
            />
            <ActionForDayPanel
              actions={summary.dailyActions}
              config={summary.config}
              onRefresh={() => fetchSummary(selectedAccountId)}
            />
          </div>
        )}

        {/* TAB: OPPORTUNITIES */}
        {activeTab === "opportunities" && summary && (
          <OpportunitiesTab
            opportunities={summary.opportunities}
            openTrades={summary.openTrades}
            accounts={summary.accounts}
            config={summary.config}
            availableCashInr={summary.availableCashInr}
            onRefresh={() => fetchSummary(selectedAccountId)}
          />
        )}

        {/* TAB: OPEN TRADES */}
        {activeTab === "open" && summary && (
          <div className="space-y-4">
            <OpenHoldingsVisual
              openTrades={summary.openTrades}
              consolidatedHoldings={summary.consolidatedHoldings}
              selectedTicker={selectedOpenTicker}
              onSelectTicker={(ticker) =>
                setSelectedOpenTicker((prev) =>
                  prev === ticker ? null : ticker
                )
              }
            />
            <OpenTradesTable
              openTrades={summary.openTrades}
              consolidatedHoldings={summary.consolidatedHoldings}
              config={summary.config}
              capitalBaseInr={summary.capitalBaseInr}
              selectedTicker={selectedOpenTicker}
              onClearSelectedTicker={() => setSelectedOpenTicker(null)}
              onRefresh={() => fetchSummary(selectedAccountId)}
            />
          </div>
        )}

        {/* TAB: CLOSED TRADES */}
        {activeTab === "closed" && summary && (
          <ClosedTradesTab closedTrades={summary.closedTrades} />
        )}

        {/* TAB: ADMIN / CONFIG */}
        {activeTab === "admin" && summary && (
          <AdminConfigTab
            config={summary.config}
            accounts={summary.accounts}
            onRefresh={() => fetchSummary(selectedAccountId)}
          />
        )}
      </main>
    </div>
  );
}
