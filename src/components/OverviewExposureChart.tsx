"use client";

import { useMemo } from "react";
import type { OpenTradeMetrics } from "@/lib/journal-engine";
import type {
  Account,
  AccountId,
  AdminConfig,
  ListUniverse,
  MarketCapTier,
  OpenTrade,
} from "@/lib/types";

interface OpenTradeWithMetrics extends OpenTrade {
  metrics?: OpenTradeMetrics;
}

interface OverviewExposureChartProps {
  accounts: Account[];
  openTrades: OpenTradeWithMetrics[];
  config: AdminConfig;
  capitalBaseInr: number;
  deployedCapitalInr: number;
}

type CapBucketKey = MarketCapTier | "UNCLASSIFIED";

const CAP_BUCKET_ORDER: Array<{ key: CapBucketKey; label: string }> = [
  { key: "LARGE", label: "Large" },
  { key: "MID", label: "Mid" },
  { key: "SMALL", label: "Small" },
  { key: "MICRO", label: "Micro" },
  { key: "UNCLASSIFIED", label: "Unclassified" },
];

const UNIVERSE_ORDER: ListUniverse[] = ["F40", "E40", "S200", "OTHER"];

const ACCOUNT_ORDER: Array<{ id: AccountId; label: string }> = [
  { id: "KITE_SELF", label: "Self Kite" },
  { id: "KITE_FATHER", label: "Father Kite" },
  { id: "DHAN_FATHER", label: "Father Dhan" },
];

function fmtInrCompact(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

export function OverviewExposureChart({
  accounts,
  openTrades,
  config,
  capitalBaseInr,
  deployedCapitalInr,
}: OverviewExposureChartProps) {
  const activeTrades = useMemo(
    () =>
      openTrades.filter((t) => t.deletedAt === null && t.remainingQty > 0),
    [openTrades]
  );

  // 1. Market Cap Exposure vs Limit
  const capBuckets = useMemo(() => {
    const deployedByTier: Record<CapBucketKey, number> = {
      LARGE: 0,
      MID: 0,
      SMALL: 0,
      MICRO: 0,
      UNCLASSIFIED: 0,
    };

    for (const trade of activeTrades) {
      const cost = trade.remainingQty * trade.buyPrice;
      const tierKey: CapBucketKey = trade.marketCapTier ?? "UNCLASSIFIED";
      deployedByTier[tierKey] += cost;
    }

    return CAP_BUCKET_ORDER.map(({ key, label }) => {
      const deployedInr = deployedByTier[key];
      const pctOfCapital =
        capitalBaseInr > 0 ? (deployedInr / capitalBaseInr) * 100 : 0;
      const limitPct =
        key === "UNCLASSIFIED" ? null : config.marketCapLimits[key];
      const isOverCap = limitPct !== null && pctOfCapital > limitPct;
      const barWidthPct =
        limitPct !== null && limitPct > 0
          ? Math.min(100, (pctOfCapital / limitPct) * 100)
          : Math.min(100, pctOfCapital);

      return {
        key,
        label,
        deployedInr,
        pctOfCapital,
        limitPct,
        isOverCap,
        barWidthPct,
      };
    });
  }, [activeTrades, capitalBaseInr, config.marketCapLimits]);

  // 2. List Universe Breakdown
  const universeBuckets = useMemo(() => {
    const map: Record<ListUniverse, { lotCount: number; investedInr: number }> = {
      F40: { lotCount: 0, investedInr: 0 },
      E40: { lotCount: 0, investedInr: 0 },
      S200: { lotCount: 0, investedInr: 0 },
      OTHER: { lotCount: 0, investedInr: 0 },
    };

    for (const trade of activeTrades) {
      const universe = UNIVERSE_ORDER.includes(trade.listUniverse)
        ? trade.listUniverse
        : "OTHER";
      map[universe].lotCount += 1;
      map[universe].investedInr += trade.remainingQty * trade.buyPrice;
    }

    const totalDeployed =
      deployedCapitalInr > 0
        ? deployedCapitalInr
        : Object.values(map).reduce((sum, item) => sum + item.investedInr, 0);

    return UNIVERSE_ORDER.map((universe) => {
      const { lotCount, investedInr } = map[universe];
      const pctOfDeployed =
        totalDeployed > 0 ? (investedInr / totalDeployed) * 100 : 0;

      return {
        universe,
        lotCount,
        investedInr,
        pctOfDeployed,
      };
    });
  }, [activeTrades, deployedCapitalInr]);

  // 3. Account Allocation
  const accountBuckets = useMemo(() => {
    const accountById = new Map(accounts.map((acc) => [acc.id, acc]));

    return ACCOUNT_ORDER.map(({ id, label }) => {
      const account = accountById.get(id);
      const accountCapBase = account?.capitalBaseInr ?? 0;

      let deployedInr = 0;
      let unrealizedPnlInr = 0;
      let hasValuedLots = false;

      for (const trade of activeTrades) {
        if (trade.accountId !== id) continue;
        const cost = trade.remainingQty * trade.buyPrice;
        deployedInr += cost;
        if (trade.cmp !== null && Number.isFinite(trade.cmp)) {
          hasValuedLots = true;
          unrealizedPnlInr += trade.remainingQty * trade.cmp - cost;
        }
      }

      const utilizedPct =
        accountCapBase > 0 ? (deployedInr / accountCapBase) * 100 : 0;

      return {
        id,
        label: account?.name || label,
        capitalBaseInr: accountCapBase,
        deployedInr,
        utilizedPct,
        unrealizedPnlInr,
        hasValuedLots,
      };
    });
  }, [accounts, activeTrades]);

  return (
    <section
      aria-label="Portfolio Exposure & Allocation"
      className="grid grid-cols-1 gap-3 lg:grid-cols-3"
    >
      {/* Panel 1: Market Cap Exposure vs Limit */}
      <div className="hify-card rounded-xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)]">
              Market Cap Exposure vs Limit
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Deployed % of capital base against tier cap
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {capBuckets.map((bucket) => (
            <div key={bucket.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-[var(--text-main)]">
                    {bucket.label}
                  </span>
                  {bucket.limitPct !== null && (
                    <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                      ({bucket.limitPct}%)
                    </span>
                  )}
                  {bucket.isOverCap && (
                    <span className="rounded bg-[var(--error)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--error)]">
                      Over Cap
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span className="text-[var(--text-main)]">
                    {fmtInrCompact(bucket.deployedInr)}
                  </span>
                  <span
                    className={
                      bucket.isOverCap
                        ? "font-semibold text-[var(--error)]"
                        : "text-[var(--text-muted)]"
                    }
                  >
                    {bucket.pctOfCapital.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--section-bg)]">
                <div
                  className={`h-full rounded-full transition-all ${
                    bucket.isOverCap
                      ? "bg-[var(--error)]"
                      : "bg-[var(--primary)]"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, bucket.barWidthPct))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Panel 2: List Universe Breakdown */}
      <div className="hify-card rounded-xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)]">
              List Universe Breakdown
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Lot count, invested cost &amp; share of deployed
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {universeBuckets.map((bucket) => (
            <div key={bucket.universe} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-[var(--text-main)]">
                    {bucket.universe}
                  </span>
                  <span className="rounded bg-[var(--section-bg)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {bucket.lotCount} {bucket.lotCount === 1 ? "lot" : "lots"}
                  </span>
                </div>

                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span className="text-[var(--text-main)]">
                    {fmtInrCompact(bucket.investedInr)}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {bucket.pctOfDeployed.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--section-bg)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all"
                  style={{
                    width: `${Math.max(0, Math.min(100, bucket.pctOfDeployed))}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Panel 3: Account Allocation */}
      <div className="hify-card rounded-xl p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)]">
              Account Allocation
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Deployed vs capital base &amp; unrealized P&amp;L
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3.5">
          {accountBuckets.map((acc) => {
            const isOverUtilized = acc.utilizedPct > 100;
            const pnlColor = !acc.hasValuedLots
              ? "text-[var(--text-muted)]"
              : acc.unrealizedPnlInr > 0
              ? "text-[var(--success)]"
              : acc.unrealizedPnlInr < 0
              ? "text-[var(--error)]"
              : "text-[var(--text-muted)]";

            return (
              <div key={acc.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--text-main)]">
                    {acc.label}
                  </span>
                  <span
                    className={`font-mono text-[11px] tabular-nums font-medium ${pnlColor}`}
                  >
                    {acc.hasValuedLots
                      ? `${acc.unrealizedPnlInr > 0 ? "+" : ""}${fmtInrCompact(
                          acc.unrealizedPnlInr
                        )}`
                      : "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                  <span>
                    {fmtInrCompact(acc.deployedInr)} /{" "}
                    {fmtInrCompact(acc.capitalBaseInr)}
                  </span>
                  <span
                    className={
                      isOverUtilized
                        ? "font-semibold text-[var(--error)]"
                        : "text-[var(--text-main)]"
                    }
                  >
                    {acc.utilizedPct.toFixed(1)}% utilized
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--section-bg)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isOverUtilized
                        ? "bg-[var(--error)]"
                        : "bg-[var(--success)]"
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, acc.utilizedPct))}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
