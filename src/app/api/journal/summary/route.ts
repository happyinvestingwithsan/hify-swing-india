import { NextRequest, NextResponse } from "next/server";
import {
  buildDailyActions,
  scoreOpportunity,
  sortAndFitOpportunities,
} from "@/lib/action-engine";
import {
  buildTickerConsolidatedView,
  computeGainAfterBookingPct,
  computeOpenTradeMetrics,
  resolveCapitalBaseInr,
} from "@/lib/journal-engine";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import { AccountId } from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<string>([
  "ALL",
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);

export async function GET(request: NextRequest) {
  const rawAccountId = request.nextUrl.searchParams.get("accountId") ?? "ALL";
  if (!VALID_ACCOUNT_IDS.has(rawAccountId)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Invalid accountId. Expected ALL, KITE_SELF, KITE_FATHER, or DHAN_FATHER.",
      },
      { status: 400 },
    );
  }

  const selectedAccountId = rawAccountId as AccountId | "ALL";
  const accountFilter =
    selectedAccountId === "ALL" ? undefined : selectedAccountId;

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();

    const accounts = repo.getAccounts(true);
    const config = repo.getAdminConfig();
    const capitalBaseInr = resolveCapitalBaseInr(
      accounts,
      config,
      selectedAccountId,
    );

    const availableCashInr =
      selectedAccountId === "ALL"
        ? accounts
            .filter((a) => a.isActive)
            .reduce((sum, a) => sum + a.availableCashInr, 0)
        : (accounts.find((a) => a.id === selectedAccountId)?.availableCashInr ??
          0);

    const allOpenTrades = repo
      .listOpenTrades()
      .filter((t) => t.remainingQty > 0 && t.deletedAt === null);

    const filteredOpenTrades = accountFilter
      ? allOpenTrades.filter((t) => t.accountId === accountFilter)
      : allOpenTrades;

    const rawOpportunities = repo.listOpportunities(
      accountFilter ? { accountId: accountFilter } : undefined,
    );

    const scoredOpportunities = rawOpportunities.map((opp) =>
      scoreOpportunity(opp, allOpenTrades, accounts, config),
    );
    const opportunities = sortAndFitOpportunities(
      scoredOpportunities,
      availableCashInr,
    );

    const openTrades = filteredOpenTrades.map((trade) => ({
      ...trade,
      metrics: computeOpenTradeMetrics(trade),
    }));

    const consolidatedHoldings = buildTickerConsolidatedView(
      allOpenTrades,
      accounts,
      config,
      selectedAccountId,
    );

    const rawClosedTrades = repo.listClosedTrades(
      accountFilter ? { accountId: accountFilter } : undefined,
    );
    const closedTrades = rawClosedTrades.map((trade) => ({
      ...trade,
      gainAfterBookingPct: computeGainAfterBookingPct(
        trade.cmpAtView,
        trade.sellPrice,
      ),
    }));

    const dailyActions = buildDailyActions({
      openTrades: filteredOpenTrades,
      opportunities: rawOpportunities,
      config,
    });

    const deployedCapitalInr = filteredOpenTrades.reduce(
      (sum, t) => sum + t.remainingQty * t.buyPrice,
      0,
    );
    const deployedPct =
      capitalBaseInr > 0 ? (deployedCapitalInr / capitalBaseInr) * 100 : 0;

    let valuedCostInr = 0;
    let unrealizedPnlInr = 0;
    let currentPortfolioValueInr = 0;
    for (const trade of filteredOpenTrades) {
      const cost = trade.remainingQty * trade.buyPrice;
      if (trade.cmp !== null && Number.isFinite(trade.cmp)) {
        const currentVal = trade.remainingQty * trade.cmp;
        valuedCostInr += cost;
        unrealizedPnlInr += currentVal - cost;
        currentPortfolioValueInr += currentVal;
      } else {
        currentPortfolioValueInr += cost;
      }
    }

    const unrealizedPnlPct =
      valuedCostInr > 0 ? (unrealizedPnlInr / valuedCostInr) * 100 : 0;
    const realizedPnlInr = rawClosedTrades.reduce(
      (sum, t) => sum + t.realizedPnlInr,
      0,
    );
    const winningClosedCount = rawClosedTrades.filter(
      (t) => t.realizedPnlInr > 0,
    ).length;
    const winRatePct =
      rawClosedTrades.length > 0
        ? (winningClosedCount / rawClosedTrades.length) * 100
        : 0;

    const kpis = {
      capitalBaseInr,
      availableCashInr,
      deployedCapitalInr,
      deployedPct,
      currentPortfolioValueInr,
      unrealizedPnlInr,
      unrealizedPnlPct,
      realizedPnlInr,
      openLotsCount: filteredOpenTrades.length,
      closedTradesCount: rawClosedTrades.length,
      opportunitiesCount: opportunities.length,
      readyOpportunitiesCount: opportunities.filter(
        (o) => o.cashStatus === "READY",
      ).length,
      dailyActionsCount: dailyActions.length,
      winRatePct,
    };

    return NextResponse.json({
      ok: true,
      accounts,
      config,
      capitalBaseInr,
      availableCashInr,
      opportunities,
      openTrades,
      consolidatedHoldings,
      closedTrades,
      dailyActions,
      kpis,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to build journal summary." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
