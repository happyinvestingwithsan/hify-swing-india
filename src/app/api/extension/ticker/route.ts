import { NextRequest, NextResponse } from "next/server";
import { normalizeBrokerSymbol } from "@/lib/broker-bridge";
import {
  buildTickerConsolidatedView,
  computeOpenTradeMetrics,
  daysBetween,
  resolveCapitalBaseInr,
} from "@/lib/journal-engine";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  ACCOUNT_IDS,
  AccountId,
  LIST_UNIVERSE_PRIORITY,
  ListUniverse,
  MarketCapTier,
} from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>(ACCOUNT_IDS);

function pickHigherPriorityUniverse(
  current: ListUniverse,
  candidate: ListUniverse,
): ListUniverse {
  return LIST_UNIVERSE_PRIORITY[candidate] < LIST_UNIVERSE_PRIORITY[current]
    ? candidate
    : current;
}

export async function GET(request: NextRequest) {
  const rawSymbol = request.nextUrl.searchParams.get("symbol");
  const symbol = rawSymbol ? normalizeBrokerSymbol(rawSymbol) : "";

  if (!symbol) {
    return NextResponse.json(
      { ok: false, error: "symbol query parameter is required." },
      { status: 400 },
    );
  }

  const accountIdParam = request.nextUrl.searchParams.get("accountId");
  if (
    accountIdParam !== null &&
    accountIdParam !== "" &&
    accountIdParam !== "ALL" &&
    !VALID_ACCOUNT_IDS.has(accountIdParam as AccountId)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "accountId must be KITE_SELF, KITE_FATHER, DHAN_FATHER, or ALL.",
      },
      { status: 400 },
    );
  }

  const selectedAccountId: AccountId | undefined =
    accountIdParam && accountIdParam !== "" && accountIdParam !== "ALL"
      ? (accountIdParam as AccountId)
      : undefined;

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const config = repo.getAdminConfig();
    const accounts = repo.getAccounts(true);

    const openTrades = repo
      .listOpenTrades(
        selectedAccountId ? { accountId: selectedAccountId } : undefined,
      )
      .filter(
        (trade) =>
          trade.remainingQty > 0 &&
          normalizeBrokerSymbol(trade.ticker) === symbol,
      );

    const openOpportunities = repo
      .listOpportunities(
        selectedAccountId ? { accountId: selectedAccountId } : undefined,
      )
      .filter((opp) => normalizeBrokerSymbol(opp.ticker) === symbol);

    const remarksHistory = repo
      .listJournalNotes({
        ticker: symbol,
        ...(selectedAccountId ? { accountId: selectedAccountId } : {}),
      })
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
      );

    const consolidatedRows = buildTickerConsolidatedView(
      openTrades,
      accounts,
      config,
      selectedAccountId ?? "ALL",
    );
    const consolidated = consolidatedRows[0] ?? null;

    const held = openTrades.length > 0 && consolidated !== null;

    let capType: MarketCapTier | null = consolidated?.marketCapTier ?? null;
    if (capType === null) {
      for (const opp of openOpportunities) {
        if (opp.marketCapTier !== null) {
          capType = opp.marketCapTier;
          break;
        }
      }
    }

    let list: ListUniverse = consolidated?.listUniverse ?? "OTHER";
    for (const opp of openOpportunities) {
      list = pickHigherPriorityUniverse(list, opp.listUniverse);
    }

    const capLimitPct =
      capType !== null ? config.marketCapLimits[capType] : null;
    const allocatedPct = held ? consolidated.allocatedPct : 0;
    const remainingPct =
      capLimitPct !== null ? capLimitPct - allocatedPct : null;

    const lineItems = openTrades.map((trade) => {
      const metrics = computeOpenTradeMetrics(trade);
      return {
        tradeUuid: trade.tradeUuid,
        accountId: trade.accountId,
        buyDate: trade.buyDate,
        buyPrice: trade.buyPrice,
        qty: trade.qty,
        remainingQty: trade.remainingQty,
        strategy: trade.strategy,
        targetPrice: trade.targetPrice,
        currentPnlInr: metrics.gainInr,
        currentPnlPct: metrics.currGainPct,
      };
    });

    const consolidatedView = consolidated
      ? {
          totalQty: consolidated.totalQty,
          weightedAvgPrice: consolidated.weightedAvgBuyPrice,
        }
      : null;

    const capitalBaseInr = resolveCapitalBaseInr(
      accounts,
      config,
      selectedAccountId ?? "KITE_FATHER",
    );
    const remainingHeadroomInr =
      remainingPct !== null && capitalBaseInr > 0
        ? Math.max(0, (remainingPct / 100) * capitalBaseInr)
        : 0;
    const latestCmp =
      openTrades.find((t) => t.cmp !== null)?.cmp ??
      openOpportunities.find((o) => o.cmp !== null)?.cmp ??
      null;
    const latestAth =
      openTrades.find((t) => t.athPrice !== null)?.athPrice ??
      openOpportunities.find((o) => o.athPrice !== null)?.athPrice ??
      null;
    const athFallPct =
      latestCmp !== null && latestAth !== null && latestAth > 0
        ? Math.round(((latestAth - latestCmp) / latestAth) * 10000) / 100
        : null;

    const todayIso = new Date().toISOString().slice(0, 10);
    const lastNoteDate =
      remarksHistory.length > 0
        ? remarksHistory[remarksHistory.length - 1].createdAt.slice(0, 10)
        : null;
    const weeklyReviewDue =
      held &&
      (lastNoteDate === null || daysBetween(lastNoteDate, todayIso) > 7);

    const worthAddingStatus =
      remainingPct === null
        ? "UNRANKED"
        : remainingPct > 0
          ? "ALLOWED"
          : config.riskManagementEnabled
            ? "OVER_CAP"
            : "RISK_OVERRIDE";

    return NextResponse.json({
      ok: true,
      symbol,
      held,
      capType,
      list,
      capLimitPct,
      allocatedPct,
      remainingPct,
      tradeCount: lineItems.length,
      lineItems,
      consolidatedView,
      openOpportunities,
      remarksHistory,
      worthAdding: {
        status: worthAddingStatus,
        remainingHeadroomInr: Math.round(remainingHeadroomInr * 100) / 100,
        cmp: latestCmp,
        athPrice: latestAth,
        athFallPct,
        riskManagementEnabled: config.riskManagementEnabled,
      },
      weeklyReview: {
        due: weeklyReviewDue,
        lastNoteDate,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to load extension ticker context." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
