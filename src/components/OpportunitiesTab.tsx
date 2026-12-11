"use client";

import { useMemo, useState } from "react";
import {
  MessageSquareText,
  Plus,
  Rocket,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  OpportunityModal,
  type OpportunityModalTab,
} from "@/components/OpportunityModal";
import {
  type ColumnFilters,
  type SortState,
  SortableTh,
  filterAndSortRows,
  filterRows,
  toggleSort,
} from "@/components/SortableTh";
import type { FittedOpportunity } from "@/lib/action-engine";
import type {
  Account,
  AccountId,
  AdminConfig,
  OpenTrade,
} from "@/lib/types";

interface OpportunitiesTabProps {
  opportunities: FittedOpportunity[];
  openTrades: OpenTrade[];
  accounts: Account[];
  config: AdminConfig;
  availableCashInr: number;
  onRefresh: () => void | Promise<void>;
}

type OppSortKey =
  | "default"
  | "cashStatus"
  | "listUniverse"
  | "ticker"
  | "abcdStage"
  | "source"
  | "referencePrice"
  | "pctToTrigger"
  | "athFallPct"
  | "potentialGainPct"
  | "cScr"
  | "plannedQty"
  | "capProjectedPct";

const DEFAULT_SORT: SortState<OppSortKey> = {
  key: "default",
  dir: "desc",
};

const ACCOUNT_SHORT: Record<AccountId, string> = {
  KITE_SELF: "Self Kite",
  KITE_FATHER: "Father Kite",
  DHAN_FATHER: "Father Dhan",
};

function fmtInr(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

function fmtPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return "—";
  }
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getOpportunityField(
  row: FittedOpportunity,
  key: OppSortKey
): string | number | null | undefined {
  switch (key) {
    case "default":
      return 0;
    case "cashStatus":
      return row.cashStatus;
    case "listUniverse":
      return row.listUniverse;
    case "ticker":
      return `${row.ticker} ${row.marketCapTier ?? ""} ${row.strategy}`;
    case "abcdStage":
      return row.abcdStage;
    case "source":
      return row.source;
    case "referencePrice":
      return row.referencePrice;
    case "pctToTrigger":
      return row.pctToTrigger;
    case "athFallPct":
      return row.athFallPct;
    case "potentialGainPct":
      return row.potentialGainPct;
    case "cScr":
      return row.cScr;
    case "plannedQty":
      return row.plannedQty;
    case "capProjectedPct":
      return row.capCheck.projectedPct;
  }
}

export function OpportunitiesTab({
  opportunities,
  openTrades,
  accounts,
  config,
  availableCashInr,
  onRefresh,
}: OpportunitiesTabProps) {
  const [sort, setSort] = useState<SortState<OppSortKey>>(DEFAULT_SORT);
  const [filters, setFilters] = useState<ColumnFilters<OppSortKey>>({});
  const [togglingRisk, setTogglingRisk] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<OpportunityModalTab>("FORM");
  const [selectedOpp, setSelectedOpp] = useState<FittedOpportunity | null>(
    null
  );

  // 5 Portfolio Summary Counters
  const counters = useMemo(() => {
    const uniqueTickers = new Set(
      opportunities.map((o) => o.ticker.trim().toUpperCase())
    );
    let existingHoldings = 0;
    let newOpportunities = 0;
    let totalCapitalRequired = 0;

    for (const opp of opportunities) {
      if (opp.isExistingTicker) {
        existingHoldings += 1;
      } else {
        newOpportunities += 1;
      }
      totalCapitalRequired += opp.requiredCapitalInr;
    }

    return {
      uniqueStocks: uniqueTickers.size,
      existingHoldings,
      newOpportunities,
      totalCapitalRequired,
    };
  }, [opportunities]);

  const displayedRows = useMemo(() => {
    if (sort.key === "default") {
      return filterRows(opportunities, filters, getOpportunityField);
    }
    return filterAndSortRows(opportunities, filters, sort, getOpportunityField);
  }, [opportunities, filters, sort]);

  const isDefaultSort = sort.key === "default";
  const hasActiveFilters = Object.values(filters).some(
    (v) => typeof v === "string" && v.trim() !== ""
  );

  async function handleToggleRiskManagement() {
    if (togglingRisk) return;
    setTogglingRisk(true);
    setToggleError(null);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          riskManagementEnabled: !config.riskManagementEnabled,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to update Risk Management toggle.");
      }
      await onRefresh();
    } catch (err) {
      setToggleError(
        err instanceof Error ? err.message : "Failed to toggle risk mode."
      );
    } finally {
      setTogglingRisk(false);
    }
  }

  function handleResetDefaultSort() {
    setSort(DEFAULT_SORT);
    setFilters({});
  }

  function openCreateModal() {
    setSelectedOpp(null);
    setModalTab("FORM");
    setModalOpen(true);
  }

  function openOppModal(opp: FittedOpportunity, tab: OpportunityModalTab) {
    setSelectedOpp(opp);
    setModalTab(tab);
    setModalOpen(true);
  }

  return (
    <div className="space-y-4">
      {/* 5 Portfolio Summary Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="hify-card rounded-xl p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Unique Stocks
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--text-main)]">
            {counters.uniqueStocks}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {opportunities.length} total candidates
          </p>
        </div>

        <div className="hify-card rounded-xl p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Existing Holdings
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--primary-deep)] dark:text-[var(--primary)]">
            {counters.existingHoldings}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Averaging / pyramiding
          </p>
        </div>

        <div className="hify-card rounded-xl p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            New Opportunities
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--text-main)]">
            {counters.newOpportunities}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Fresh swing entries
          </p>
        </div>

        <div className="hify-card rounded-xl p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Capital Required
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--text-main)]">
            {fmtInr(counters.totalCapitalRequired, 0)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Cap-sized allocation
          </p>
        </div>

        <div className="hify-card col-span-2 rounded-xl p-3 sm:col-span-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Available Cash
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[var(--success)]">
            {fmtInr(availableCashInr, 0)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Greedy cash-fit pool
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="hify-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Risk-Management Toggle */}
          <button
            type="button"
            onClick={handleToggleRiskManagement}
            disabled={togglingRisk}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
              config.riskManagementEnabled
                ? "border-[var(--success)]/40 bg-[var(--success)]/12 text-[var(--success)]"
                : "border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]"
            }`}
          >
            {config.riskManagementEnabled ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
            <span>
              Risk Guard:{" "}
              {config.riskManagementEnabled ? "ON (Hard Cap)" : "OFF (Warn)"}
            </span>
          </button>

          {/* 3-Condition Default Sort Indicator */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--text-main)]">
              {isDefaultSort ? "Default Sort:" : "Custom Sort:"}
            </span>
            <span className="font-mono">
              ATH Fall % ↓ → Potential % ↓ → % to Trig ↑
            </span>
          </div>

          {(!isDefaultSort || hasActiveFilters) && (
            <button
              type="button"
              onClick={handleResetDefaultSort}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Default Sort
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Opportunity
        </button>
      </div>

      {toggleError && (
        <div className="rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
          {toggleError}
        </div>
      )}

      {/* Opportunity Pool Table */}
      <div className="hify-card overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
              <tr>
                <SortableTh
                  label="Cash Fit"
                  sortKey="cashStatus"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.cashStatus}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, cashStatus: v }))
                  }
                  filterOptions={["READY", "WAIT_FOR_CAPITAL", "CAP_BLOCKED"]}
                />
                <SortableTh
                  label="List"
                  sortKey="listUniverse"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.listUniverse}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, listUniverse: v }))
                  }
                  filterOptions={["F40", "E40", "S200", "OTHER"]}
                />
                <SortableTh
                  label="Ticker / Cap"
                  sortKey="ticker"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.ticker}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, ticker: v }))
                  }
                />
                <SortableTh
                  label="ABCD"
                  sortKey="abcdStage"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.abcdStage}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, abcdStage: v }))
                  }
                  filterOptions={["A", "B", "C", "D", "NONE"]}
                />
                <SortableTh
                  label="Source"
                  sortKey="source"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.source}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, source: v }))
                  }
                  filterOptions={[
                    "HIFY_SIGNALS",
                    "TV_EXTENSION",
                    "MANUAL",
                    "EXCEL",
                  ]}
                />
                <SortableTh
                  label="Limit / LTP / Target"
                  sortKey="referencePrice"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.referencePrice}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, referencePrice: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="% to Trig"
                  sortKey="pctToTrigger"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "asc"))}
                  filterValue={filters.pctToTrigger}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, pctToTrigger: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="ATH Fall %"
                  sortKey="athFallPct"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.athFallPct}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, athFallPct: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Potential %"
                  sortKey="potentialGainPct"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.potentialGainPct}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, potentialGainPct: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="C-Scr"
                  sortKey="cScr"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.cScr}
                  onFilterChange={(v) => setFilters((p) => ({ ...p, cScr: v }))}
                  alignRight
                />
                <SortableTh
                  label="Qty / Capital"
                  sortKey="plannedQty"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.plannedQty}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, plannedQty: v }))
                  }
                  alignRight
                />
                <SortableTh
                  label="Cap Headroom %"
                  sortKey="capProjectedPct"
                  sort={sort}
                  onSort={(k) => setSort((p) => toggleSort(p, k, "desc"))}
                  filterValue={filters.capProjectedPct}
                  onFilterChange={(v) =>
                    setFilters((p) => ({ ...p, capProjectedPct: v }))
                  }
                  alignRight
                />
                <th className="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-[var(--text-main)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {displayedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={13}
                    className="px-4 py-10 text-center text-xs text-[var(--text-muted)]"
                  >
                    No opportunities match the current filters.
                  </td>
                </tr>
              ) : (
                displayedRows.map((opp) => {
                  const isLtpReady = opp.executionHint === "EXECUTE_AT_LTP";
                  return (
                    <tr
                      key={opp.tradeUuid}
                      className="transition-colors hover:bg-[var(--surface-raised)]/60"
                    >
                      {/* Cash Fit */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            opp.cashStatus === "READY"
                              ? "bg-[var(--success)]/15 text-[var(--success)]"
                              : opp.cashStatus === "CAP_BLOCKED"
                              ? "bg-[var(--error)]/15 text-[var(--error)]"
                              : "bg-[var(--warning)]/15 text-[var(--warning)]"
                          }`}
                        >
                          {opp.cashStatus}
                        </span>
                      </td>

                      {/* List */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="rounded bg-[var(--surface-raised)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-main)]">
                          {opp.listUniverse}
                        </span>
                      </td>

                      {/* Ticker / Cap */}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-main)]">
                            {opp.ticker}
                          </span>
                          {opp.marketCapTier && (
                            <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                              {opp.marketCapTier}
                            </span>
                          )}
                          {opp.isExistingTicker && (
                            <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--primary-deep)] dark:text-[var(--primary)]">
                              HOLDING
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                          {ACCOUNT_SHORT[opp.accountId]} · {opp.strategy || "General"}
                        </div>
                      </td>

                      {/* ABCD */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            opp.abcdStage === "A" || opp.abcdStage === "B"
                              ? "bg-[var(--primary-soft)] text-[var(--primary-deep)] dark:text-[var(--primary)]"
                              : "bg-[var(--surface-raised)] text-[var(--text-muted)]"
                          }`}
                        >
                          {opp.abcdStage}
                        </span>
                      </td>

                      {/* Source */}
                      <td className="px-3 py-2.5 whitespace-nowrap text-[10px] font-medium text-[var(--text-muted)]">
                        {opp.source}
                      </td>

                      {/* Limit / LTP / Target */}
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                        <div className="text-[var(--text-main)]">
                          L: {fmtPrice(opp.limitPrice)}
                        </div>
                        <div className="text-[var(--text-muted)]">
                          C: {fmtPrice(opp.cmp)}
                        </div>
                        <div className="text-[var(--success)]">
                          T: {fmtPrice(opp.targetPrice)}
                        </div>
                      </td>

                      {/* % to Trig */}
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold tabular-nums text-[var(--text-main)]">
                          {opp.pctToTrigger.toFixed(2)}%
                        </div>
                        {isLtpReady && (
                          <span className="mt-0.5 inline-block rounded bg-[var(--success)]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--success)]">
                            EXECUTE AT LTP
                          </span>
                        )}
                      </td>

                      {/* ATH Fall % */}
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {opp.athFallPct > 0
                          ? `-${opp.athFallPct.toFixed(1)}%`
                          : "—"}
                      </td>

                      {/* Potential % */}
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--success)]">
                        {opp.potentialGainPct > 0
                          ? `+${opp.potentialGainPct.toFixed(1)}%`
                          : "—"}
                      </td>

                      {/* C-Scr */}
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--text-main)]">
                        {opp.cScr.toFixed(1)}
                      </td>

                      {/* Qty / Capital */}
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div className="font-semibold text-[var(--text-main)]">
                          {opp.plannedQty} qty
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {fmtInr(opp.requiredCapitalInr, 0)}
                        </div>
                      </td>

                      {/* Cap Headroom % */}
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            opp.capCheck.withinLimit
                              ? "text-[var(--text-main)]"
                              : "text-[var(--error)]"
                          }`}
                        >
                          {opp.capCheck.projectedPct.toFixed(2)}%
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {" "}
                          / {opp.capCheck.maxLimitPct.toFixed(1)}%
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openOppModal(opp, "GTT")}
                            className="btn-primary inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold"
                            title="Launch Kite Buy GTT"
                          >
                            <Rocket className="h-3 w-3" />
                            Kite Buy GTT
                          </button>
                          <button
                            type="button"
                            onClick={() => openOppModal(opp, "REMARKS")}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-1 text-[11px] font-medium text-[var(--text-main)] hover:border-[var(--primary)]"
                            title="Remarks Timeline & Edit"
                          >
                            <MessageSquareText className="h-3 w-3" />
                            Remarks / Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <OpportunityModal
        isOpen={modalOpen}
        initialTab={modalTab}
        opportunity={selectedOpp}
        openTrades={openTrades}
        accounts={accounts}
        config={config}
        onClose={() => setModalOpen(false)}
        onRefresh={onRefresh}
      />
    </div>
  );
}
