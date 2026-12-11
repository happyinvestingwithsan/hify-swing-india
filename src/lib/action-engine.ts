import {
  calculatePlannedQty,
  checkCapHeadroom,
  daysBetween,
  resolveCapitalBaseInr,
  type CapHeadroomResult,
} from "./journal-engine";
import {
  LIST_UNIVERSE_PRIORITY,
  type Account,
  type AccountId,
  type AdminConfig,
  type MarketCapTier,
  type OpenTrade,
  type Opportunity,
} from "./types";

export type ExecutionHint = "EXECUTE_AT_LTP" | "WAIT_FOR_GTT";

export type CashStatus = "READY" | "WAIT_FOR_CAPITAL" | "CAP_BLOCKED";

export interface ScoredOpportunity extends Opportunity {
  referencePrice: number;
  athFallPct: number;
  potentialGainPct: number;
  pctToTrigger: number;
  executionHint: ExecutionHint;
  cScr: number;
  plannedQty: number;
  requiredCapitalInr: number;
  actualAllocPct: number;
  capCheck: CapHeadroomResult;
  existingExposureInr: number;
  isExistingTicker: boolean;
}

export interface FittedOpportunity extends ScoredOpportunity {
  fitsAvailableCash: boolean;
  cashStatus: CashStatus;
}

export type DailyActionKind =
  | "MISSING_CMP"
  | "SELL_AT_TARGET"
  | "GTT_READY"
  | "REVIEW_DUE";

export type DailyActionPriority = "HIGH" | "MEDIUM" | "LOW";

export interface DailyActionItem {
  actionKey: string;
  kind: DailyActionKind;
  priority: DailyActionPriority;
  sourceType: "OPEN_TRADE" | "OPPORTUNITY";
  tradeUuid: string;
  accountId: AccountId;
  ticker: string;
  companyName: string;
  strategy: string;
  title: string;
  subtitle: string;
  dueDate: string;
}

const PRIORITY_ORDER: Record<DailyActionPriority, number> = {
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const KIND_ORDER: Record<DailyActionKind, number> = {
  SELL_AT_TARGET: 1,
  GTT_READY: 2,
  MISSING_CMP: 3,
  REVIEW_DUE: 4,
};

function isPositiveFinite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function resolveMarketCapTier(
  opp: Opportunity,
  config: AdminConfig
): MarketCapTier {
  if (opp.marketCapTier !== null) {
    return opp.marketCapTier;
  }
  if (isPositiveFinite(opp.marketCapRank)) {
    if (opp.marketCapRank <= config.marketCapRankCutoffs.LARGE) return "LARGE";
    if (opp.marketCapRank <= config.marketCapRankCutoffs.MID) return "MID";
    if (opp.marketCapRank <= config.marketCapRankCutoffs.SMALL) return "SMALL";
  }
  return "MICRO";
}

function computeReferencePrice(
  limitPrice: number | null,
  cmp: number | null
): number {
  const hasLimit = isPositiveFinite(limitPrice);
  const hasCmp = isPositiveFinite(cmp);
  if (hasLimit && hasCmp) {
    return Math.min(limitPrice, cmp);
  }
  if (hasCmp) return cmp;
  if (hasLimit) return limitPrice;
  return 0;
}

function computeExecutionPricing(opp: Opportunity): {
  referencePrice: number;
  pctToTrigger: number;
  executionHint: ExecutionHint;
} {
  const referencePrice = computeReferencePrice(opp.limitPrice, opp.cmp);
  const hasCmp = isPositiveFinite(opp.cmp);
  const hasLimit = isPositiveFinite(opp.limitPrice);

  const pctToTrigger = hasCmp
    ? Math.max(0, ((opp.cmp! - referencePrice) / opp.cmp!) * 100)
    : 0;

  const executionHint: ExecutionHint =
    hasCmp && hasLimit && opp.cmp! <= opp.limitPrice!
      ? "EXECUTE_AT_LTP"
      : "WAIT_FOR_GTT";

  return { referencePrice, pctToTrigger, executionHint };
}

/**
 * Scores a single opportunity with ATH fall %, potential gain %, trigger distance,
 * C-Scr composite score, planned quantity, and Market Cap headroom check.
 */
export function scoreOpportunity(
  opp: Opportunity,
  openTrades: OpenTrade[],
  accounts: Account[],
  config: AdminConfig
): ScoredOpportunity {
  const { referencePrice, pctToTrigger, executionHint } =
    computeExecutionPricing(opp);

  const athFallPct =
    isPositiveFinite(opp.athPrice) && isPositiveFinite(opp.cmp)
      ? ((opp.athPrice - opp.cmp) / opp.athPrice) * 100
      : 0;

  const potentialGainPct =
    isPositiveFinite(opp.targetPrice) && referencePrice > 0
      ? ((opp.targetPrice - referencePrice) / referencePrice) * 100
      : 0;

  const minTriggerClamp =
    isPositiveFinite(config.cScrMinTriggerPct) ? config.cScrMinTriggerPct : 0.1;
  const effectiveTriggerPct = Math.max(pctToTrigger, minTriggerClamp);

  const cScr =
    athFallPct * 0.3 +
    potentialGainPct * 0.3 +
    (1 / effectiveTriggerPct) * 0.2 +
    opp.userConviction * 0.2;

  const normalizedTicker = opp.ticker.trim().toUpperCase();
  const activeMatchingLots = openTrades.filter((t) => {
    if (t.deletedAt !== null || t.remainingQty <= 0) return false;
    if (t.ticker.trim().toUpperCase() !== normalizedTicker) return false;
    if (
      config.capitalAllocationMode === "PER_ACCOUNT" &&
      t.accountId !== opp.accountId
    ) {
      return false;
    }
    return true;
  });

  const existingExposureInr = activeMatchingLots.reduce(
    (sum, t) => sum + t.remainingQty * t.buyPrice,
    0
  );
  const isExistingTicker = activeMatchingLots.length > 0;

  const capitalBaseInr = resolveCapitalBaseInr(accounts, config, opp.accountId);
  const tier = resolveMarketCapTier(opp, config);
  const maxLimitPct = config.marketCapLimits[tier];
  const maxAllowedCostInr = (maxLimitPct / 100) * capitalBaseInr;
  const remainingHeadroomInr = Math.max(0, maxAllowedCostInr - existingExposureInr);

  const ltpForSizing = isPositiveFinite(opp.cmp)
    ? opp.cmp
    : isPositiveFinite(opp.limitPrice)
      ? opp.limitPrice
      : 0;

  const desiredCapitalInr = isPositiveFinite(opp.targetAllocPct)
    ? (opp.targetAllocPct / 100) * capitalBaseInr
    : remainingHeadroomInr;
  const sizingBudgetInr = config.riskManagementEnabled
    ? Math.min(desiredCapitalInr, remainingHeadroomInr)
    : desiredCapitalInr;

  const planned = calculatePlannedQty(
    sizingBudgetInr,
    opp.limitPrice,
    ltpForSizing
  );

  const actualAllocPct =
    capitalBaseInr > 0 ? (planned.deployedCapitalInr / capitalBaseInr) * 100 : 0;

  const capCheck = checkCapHeadroom(
    existingExposureInr,
    planned.deployedCapitalInr,
    capitalBaseInr,
    tier,
    config
  );

  return {
    ...opp,
    referencePrice,
    athFallPct,
    potentialGainPct,
    pctToTrigger,
    executionHint,
    cScr,
    plannedQty: planned.qty,
    requiredCapitalInr: planned.deployedCapitalInr,
    actualAllocPct,
    capCheck,
    existingExposureInr,
    isExistingTicker,
  };
}

/**
 * Sorts scored opportunities by the 3-condition priority rule
 * (athFallPct DESC, potentialGainPct DESC, pctToTrigger ASC, then universe & cap rank)
 * and greedily fits them into `availableCashInr`.
 */
export function sortAndFitOpportunities(
  scored: ScoredOpportunity[],
  availableCashInr: number
): FittedOpportunity[] {
  const sorted = [...scored].sort((a, b) => {
    if (b.athFallPct !== a.athFallPct) {
      return b.athFallPct - a.athFallPct;
    }
    if (b.potentialGainPct !== a.potentialGainPct) {
      return b.potentialGainPct - a.potentialGainPct;
    }
    if (a.pctToTrigger !== b.pctToTrigger) {
      return a.pctToTrigger - b.pctToTrigger;
    }
    const univDiff =
      LIST_UNIVERSE_PRIORITY[a.listUniverse] -
      LIST_UNIVERSE_PRIORITY[b.listUniverse];
    if (univDiff !== 0) {
      return univDiff;
    }
    const rankA = a.marketCapRank ?? Number.POSITIVE_INFINITY;
    const rankB = b.marketCapRank ?? Number.POSITIVE_INFINITY;
    return rankA - rankB;
  });

  let remainingCash = Math.max(0, availableCashInr);

  return sorted.map((item) => {
    if (
      item.capCheck.allowed &&
      item.requiredCapitalInr > 0 &&
      remainingCash >= item.requiredCapitalInr
    ) {
      remainingCash -= item.requiredCapitalInr;
      return {
        ...item,
        fitsAvailableCash: true,
        cashStatus: "READY",
      };
    }

    return {
      ...item,
      fitsAvailableCash: false,
      cashStatus: item.capCheck.allowed ? "WAIT_FOR_CAPITAL" : "CAP_BLOCKED",
    };
  });
}

/**
 * Builds the prioritized daily action queue across active open trades and opportunities.
 */
export function buildDailyActions(params: {
  openTrades: OpenTrade[];
  opportunities: Opportunity[];
  config: AdminConfig;
  todayIso?: string;
}): DailyActionItem[] {
  const today = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const items: DailyActionItem[] = [];

  for (const trade of params.openTrades) {
    if (trade.deletedAt !== null || trade.remainingQty <= 0) continue;

    if (!isPositiveFinite(trade.cmp)) {
      items.push({
        actionKey: `open:${trade.tradeUuid}:missing_cmp`,
        kind: "MISSING_CMP",
        priority: "HIGH",
        sourceType: "OPEN_TRADE",
        tradeUuid: trade.tradeUuid,
        accountId: trade.accountId,
        ticker: trade.ticker,
        companyName: trade.companyName,
        strategy: trade.strategy,
        title: `Update CMP for ${trade.ticker}`,
        subtitle: `Open lot (${trade.remainingQty} qty @ ₹${trade.buyPrice.toFixed(2)}) missing live CMP`,
        dueDate: today,
      });
    } else if (isPositiveFinite(trade.targetPrice)) {
      if (trade.cmp >= trade.targetPrice) {
        items.push({
          actionKey: `open:${trade.tradeUuid}:sell_at_target`,
          kind: "SELL_AT_TARGET",
          priority: "HIGH",
          sourceType: "OPEN_TRADE",
          tradeUuid: trade.tradeUuid,
          accountId: trade.accountId,
          ticker: trade.ticker,
          companyName: trade.companyName,
          strategy: trade.strategy,
          title: `Sell @ Target for ${trade.ticker}`,
          subtitle: `CMP ₹${trade.cmp.toFixed(2)} >= Target ₹${trade.targetPrice.toFixed(2)} (${trade.remainingQty} qty)`,
          dueDate: today,
        });
      } else if (
        trade.cmp >= trade.targetPrice * 0.7 &&
        (trade.gttSellStatus === "NONE" || trade.gttSellStatus === "PLANNED")
      ) {
        items.push({
          actionKey: `open:${trade.tradeUuid}:gtt_ready`,
          kind: "GTT_READY",
          priority: "HIGH",
          sourceType: "OPEN_TRADE",
          tradeUuid: trade.tradeUuid,
          accountId: trade.accountId,
          ticker: trade.ticker,
          companyName: trade.companyName,
          strategy: trade.strategy,
          title: `Place Sell GTT for ${trade.ticker} @ ₹${trade.targetPrice.toFixed(2)}`,
          subtitle: `CMP ₹${trade.cmp.toFixed(2)} is within 30% of Target (${trade.remainingQty} qty)`,
          dueDate: today,
        });
      }
    }

    if (
      trade.lastReviewDate === null ||
      daysBetween(trade.lastReviewDate, today) > 7
    ) {
      items.push({
        actionKey: `open:${trade.tradeUuid}:review_due`,
        kind: "REVIEW_DUE",
        priority: "MEDIUM",
        sourceType: "OPEN_TRADE",
        tradeUuid: trade.tradeUuid,
        accountId: trade.accountId,
        ticker: trade.ticker,
        companyName: trade.companyName,
        strategy: trade.strategy,
        title: `Weekly review due for ${trade.ticker}`,
        subtitle: trade.lastReviewDate
          ? `Last reviewed ${trade.lastReviewDate} (>7 days ago)`
          : "Never reviewed",
        dueDate: today,
      });
    }
  }

  for (const opp of params.opportunities) {
    if (opp.deletedAt !== null) continue;

    if (!isPositiveFinite(opp.cmp)) {
      items.push({
        actionKey: `opp:${opp.tradeUuid}:missing_cmp`,
        kind: "MISSING_CMP",
        priority: "HIGH",
        sourceType: "OPPORTUNITY",
        tradeUuid: opp.tradeUuid,
        accountId: opp.accountId,
        ticker: opp.ticker,
        companyName: opp.companyName,
        strategy: opp.strategy,
        title: `Update CMP for ${opp.ticker}`,
        subtitle: `Opportunity (${opp.listUniverse}) missing live CMP`,
        dueDate: today,
      });
    } else if (isPositiveFinite(opp.limitPrice)) {
      const { pctToTrigger, executionHint } = computeExecutionPricing(opp);
      if (executionHint === "EXECUTE_AT_LTP" || pctToTrigger <= 1.0) {
        items.push({
          actionKey: `opp:${opp.tradeUuid}:gtt_ready`,
          kind: "GTT_READY",
          priority: "HIGH",
          sourceType: "OPPORTUNITY",
          tradeUuid: opp.tradeUuid,
          accountId: opp.accountId,
          ticker: opp.ticker,
          companyName: opp.companyName,
          strategy: opp.strategy,
          title:
            executionHint === "EXECUTE_AT_LTP"
              ? `Execute @ LTP for ${opp.ticker}`
              : `Buy GTT Ready for ${opp.ticker}`,
          subtitle: `CMP ₹${opp.cmp.toFixed(2)} vs Limit ₹${opp.limitPrice.toFixed(2)} (${pctToTrigger.toFixed(2)}% to trigger)`,
          dueDate: today,
        });
      }
    }

    if (
      opp.lastReviewDate === null ||
      daysBetween(opp.lastReviewDate, today) > 7
    ) {
      items.push({
        actionKey: `opp:${opp.tradeUuid}:review_due`,
        kind: "REVIEW_DUE",
        priority: "MEDIUM",
        sourceType: "OPPORTUNITY",
        tradeUuid: opp.tradeUuid,
        accountId: opp.accountId,
        ticker: opp.ticker,
        companyName: opp.companyName,
        strategy: opp.strategy,
        title: `Weekly review due for ${opp.ticker}`,
        subtitle: opp.lastReviewDate
          ? `Last reviewed ${opp.lastReviewDate} (>7 days ago)`
          : "Never reviewed",
        dueDate: today,
      });
    }
  }

  return items.sort((a, b) => {
    const prioDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (prioDiff !== 0) return prioDiff;
    const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.ticker.localeCompare(b.ticker);
  });
}
