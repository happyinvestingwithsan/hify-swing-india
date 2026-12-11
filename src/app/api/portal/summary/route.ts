import { NextRequest, NextResponse } from "next/server";
import {
  buildDailyActions,
  scoreOpportunity,
  sortAndFitOpportunities,
} from "@/lib/action-engine";
import { resolveCapitalBaseInr } from "@/lib/journal-engine";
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
    const fittedOpportunities = sortAndFitOpportunities(
      scoredOpportunities,
      availableCashInr,
    );

    const rawClosedTrades = repo.listClosedTrades(
      accountFilter ? { accountId: accountFilter } : undefined,
    );

    const dailyActions = buildDailyActions({
      openTrades: filteredOpenTrades,
      opportunities: rawOpportunities,
      config,
    });

    const deployedCostInr = filteredOpenTrades.reduce(
      (sum, t) => sum + t.remainingQty * t.buyPrice,
      0,
    );

    let unrealizedPnlInr = 0;
    for (const trade of filteredOpenTrades) {
      if (trade.cmp !== null && Number.isFinite(trade.cmp)) {
        unrealizedPnlInr += trade.remainingQty * (trade.cmp - trade.buyPrice);
      }
    }

    const realizedPnlInr = rawClosedTrades.reduce(
      (sum, t) => sum + t.realizedPnlInr,
      0,
    );

    const topOpportunities = fittedOpportunities.slice(0, 5);

    const recentClosedTrades = [...rawClosedTrades]
      .sort((a, b) => {
        const sellDateDiff = b.sellDate.localeCompare(a.sellDate);
        if (sellDateDiff !== 0) return sellDateDiff;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 5);

    return NextResponse.json({
      ok: true,
      segment: "INDIAN_SWING",
      capitalAllocationMode: config.capitalAllocationMode,
      capitalBaseInr,
      availableCashInr,
      deployedCostInr,
      unrealizedPnlInr,
      realizedPnlInr,
      counts: {
        opportunities: fittedOpportunities.length,
        openTrades: filteredOpenTrades.length,
        closedTrades: rawClosedTrades.length,
        dailyActions: dailyActions.length,
      },
      topOpportunities,
      recentClosedTrades,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to build portal summary." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
