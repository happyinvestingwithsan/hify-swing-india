import {
  type Account,
  type AccountId,
  type AdminConfig,
  type ClosedTrade,
  type ClosedTradeStatus,
  LIST_UNIVERSE_PRIORITY,
  type ListUniverse,
  type MarketCapTier,
  type OpenTrade,
} from "./types";

const MS_PER_DAY = 86_400_000;

export interface OpenTradeMetrics {
  buyValue: number;
  currentValue: number | null;
  gainInr: number | null;
  currGainPct: number | null;
  remGainPct: number | null;
  potentialGainInr: number | null;
  potentialGainPct: number | null;
  daysOpen: number;
  annualizedPct: number | null;
}

export interface TickerConsolidatedRow {
  ticker: string;
  companyName: string;
  listUniverse: ListUniverse;
  marketCapTier: MarketCapTier | null;
  accountIds: AccountId[];
  lotCount: number;
  totalQty: number;
  weightedAvgBuyPrice: number;
  totalBuyValue: number;
  totalCurrentValue: number | null;
  weightedGainPct: number | null;
  allocatedPct: number;
  maxCapLimitPct: number | null;
  allocLeftPct: number | null;
}

export interface CloseOpenTradeResult {
  updatedOpenTrade: OpenTrade;
  closedTrade: ClosedTrade;
}

export interface CapHeadroomResult {
  projectedPct: number;
  maxLimitPct: number;
  headroomPct: number;
  withinLimit: boolean;
  allowed: boolean;
  warning: string | null;
}

export interface PlannedQtyResult {
  referencePrice: number;
  qty: number;
  deployedCapitalInr: number;
}

function parseIsoCalendarParts(
  dateIso: string
): { year: number; month: number; day: number } | null {
  const prefixMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso.trim());
  if (prefixMatch) {
    const year = Number(prefixMatch[1]);
    const month = Number(prefixMatch[2]);
    const day = Number(prefixMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
    return null;
  }

  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return {
    year: parsed.getUTCFullYear(),
    month: parsed.getUTCMonth() + 1,
    day: parsed.getUTCDate(),
  };
}

function toUtcMidnightMs(dateIso: string): number | null {
  const parts = parseIsoCalendarParts(dateIso);
  if (!parts) {
    return null;
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

/**
 * Computes safe non-negative integer calendar days between two ISO date strings.
 */
export function daysBetween(startIso: string, endIso: string): number {
  const startMs = toUtcMidnightMs(startIso);
  const endMs = toUtcMidnightMs(endIso);
  if (startMs === null || endMs === null) {
    return 0;
  }
  return Math.max(0, Math.round((endMs - startMs) / MS_PER_DAY));
}

/**
 * Formats an ISO date into Indian Financial Year (Apr-Mar) month string,
 * e.g. `2025-11-10` -> `FY2526-08`, `2025-02-15` -> `FY2425-11`.
 */
export function formatIndianFyMonth(dateIso: string): string {
  const parts = parseIsoCalendarParts(dateIso);
  if (!parts) {
    throw new Error(`Invalid ISO date for Indian FY formatting: "${dateIso}"`);
  }

  const fyStartYear = parts.month >= 4 ? parts.year : parts.year - 1;
  const fyMonth = parts.month >= 4 ? parts.month - 3 : parts.month + 9;

  const fyStartShort = String(fyStartYear % 100).padStart(2, "0");
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, "0");
  const monthStr = String(fyMonth).padStart(2, "0");

  return `FY${fyStartShort}${fyEndShort}-${monthStr}`;
}

/**
 * Computes annualized return % (XIRR proxy) with an explicit 0-day guard.
 * Returns `null` when `daysOpen <= 0` to prevent `Infinity` or `NaN`.
 */
export function computeAnnualizedReturnPct(
  gainPct: number,
  daysOpen: number
): number | null {
  if (
    !Number.isFinite(gainPct) ||
    !Number.isFinite(daysOpen) ||
    daysOpen <= 0
  ) {
    return null;
  }

  const base = 1 + gainPct / 100;
  if (base <= 0) {
    return base === 0 ? -100 : null;
  }

  const annualized = (Math.pow(base, 365 / daysOpen) - 1) * 100;
  return Number.isFinite(annualized) ? annualized : null;
}

/**
 * Computes post-exit price movement % (`((cmp - sellPrice) / sellPrice) * 100`).
 */
export function computeGainAfterBookingPct(
  cmp: number | null,
  sellPrice: number
): number | null {
  if (
    cmp === null ||
    !Number.isFinite(cmp) ||
    !Number.isFinite(sellPrice) ||
    sellPrice <= 0
  ) {
    return null;
  }
  return ((cmp - sellPrice) / sellPrice) * 100;
}

/**
 * Computes live per-line-item risk and return metrics for an open trade lot.
 */
export function computeOpenTradeMetrics(
  trade: OpenTrade,
  referenceDateIso?: string
): OpenTradeMetrics {
  const activeQty = trade.remainingQty;
  const buyValue = activeQty * trade.buyPrice;
  const currentValue = trade.cmp !== null ? activeQty * trade.cmp : null;
  const gainInr = currentValue !== null ? currentValue - buyValue : null;
  const currGainPct =
    gainInr !== null && buyValue > 0 ? (gainInr / buyValue) * 100 : null;

  const remGainPct =
    trade.targetPrice !== null && trade.cmp !== null && trade.cmp > 0
      ? ((trade.targetPrice - trade.cmp) / trade.cmp) * 100
      : null;

  const potentialGainInr =
    trade.targetPrice !== null
      ? (trade.targetPrice - trade.buyPrice) * activeQty
      : null;

  const potentialGainPct =
    trade.targetPrice !== null && trade.buyPrice > 0
      ? ((trade.targetPrice - trade.buyPrice) / trade.buyPrice) * 100
      : null;

  const refDate = referenceDateIso ?? new Date().toISOString().slice(0, 10);
  const daysOpen = daysBetween(trade.buyDate, refDate);
  const annualizedPct =
    currGainPct !== null
      ? computeAnnualizedReturnPct(currGainPct, daysOpen)
      : null;

  return {
    buyValue,
    currentValue,
    gainInr,
    currGainPct,
    remGainPct,
    potentialGainInr,
    potentialGainPct,
    daysOpen,
    annualizedPct,
  };
}

/**
 * Resolves the active capital base in INR according to `capitalAllocationMode`.
 */
export function resolveCapitalBaseInr(
  accounts: Account[],
  config: AdminConfig,
  selectedAccountId?: AccountId | "ALL"
): number {
  if (
    config.capitalAllocationMode === "PER_ACCOUNT" &&
    selectedAccountId &&
    selectedAccountId !== "ALL"
  ) {
    const account =
      accounts.find((a) => a.id === selectedAccountId && a.isActive) ??
      accounts.find((a) => a.id === selectedAccountId);
    return account ? account.capitalBaseInr : 0;
  }

  return accounts
    .filter((a) => a.isActive)
    .reduce((sum, a) => sum + a.capitalBaseInr, 0);
}

/**
 * Builds a read-only Ticker Consolidated View for Kite/Dhan matching and cap-allocation checks.
 * Never mutates or merges underlying non-FIFO `OpenTrade` line items.
 */
export function buildTickerConsolidatedView(
  openTrades: OpenTrade[],
  accounts: Account[],
  config: AdminConfig,
  selectedAccountId?: AccountId | "ALL"
): TickerConsolidatedRow[] {
  const capitalBaseInr = resolveCapitalBaseInr(
    accounts,
    config,
    selectedAccountId
  );

  const filtered = openTrades.filter((trade) => {
    if (trade.deletedAt !== null || trade.remainingQty <= 0) {
      return false;
    }
    if (
      selectedAccountId &&
      selectedAccountId !== "ALL" &&
      trade.accountId !== selectedAccountId
    ) {
      return false;
    }
    return true;
  });

  const groups = new Map<string, OpenTrade[]>();
  for (const trade of filtered) {
    const key = trade.ticker.trim().toUpperCase();
    const existing = groups.get(key);
    if (existing) {
      existing.push(trade);
    } else {
      groups.set(key, [trade]);
    }
  }

  const rows: TickerConsolidatedRow[] = [];
  for (const [ticker, lots] of groups.entries()) {
    let totalQty = 0;
    let totalBuyValue = 0;
    let companyName = "";
    let listUniverse: ListUniverse = lots[0].listUniverse;
    let marketCapTier: MarketCapTier | null = null;
    let fallbackCmp: number | null = null;
    const accountSet = new Set<AccountId>();

    for (const lot of lots) {
      totalQty += lot.remainingQty;
      totalBuyValue += lot.remainingQty * lot.buyPrice;
      accountSet.add(lot.accountId);
      if (!companyName && lot.companyName) {
        companyName = lot.companyName;
      }
      if (
        LIST_UNIVERSE_PRIORITY[lot.listUniverse] <
        LIST_UNIVERSE_PRIORITY[listUniverse]
      ) {
        listUniverse = lot.listUniverse;
      }
      if (marketCapTier === null && lot.marketCapTier !== null) {
        marketCapTier = lot.marketCapTier;
      }
      if (fallbackCmp === null && lot.cmp !== null) {
        fallbackCmp = lot.cmp;
      }
    }

    const weightedAvgBuyPrice = totalQty > 0 ? totalBuyValue / totalQty : 0;

    let totalCurrentValue: number | null = null;
    if (fallbackCmp !== null) {
      totalCurrentValue = lots.reduce((sum, lot) => {
        const cmp = lot.cmp ?? fallbackCmp!;
        return sum + lot.remainingQty * cmp;
      }, 0);
    }

    const weightedGainPct =
      totalCurrentValue !== null && totalBuyValue > 0
        ? ((totalCurrentValue - totalBuyValue) / totalBuyValue) * 100
        : null;

    const allocatedPct =
      capitalBaseInr > 0 ? (totalBuyValue / capitalBaseInr) * 100 : 0;

    const maxCapLimitPct =
      marketCapTier !== null ? config.marketCapLimits[marketCapTier] : null;

    const allocLeftPct =
      maxCapLimitPct !== null ? maxCapLimitPct - allocatedPct : null;

    rows.push({
      ticker,
      companyName,
      listUniverse,
      marketCapTier,
      accountIds: Array.from(accountSet),
      lotCount: lots.length,
      totalQty,
      weightedAvgBuyPrice,
      totalBuyValue,
      totalCurrentValue,
      weightedGainPct,
      allocatedPct,
      maxCapLimitPct,
      allocLeftPct,
    });
  }

  return rows;
}

/**
 * Non-FIFO lot closure: closes `sellQty` strictly against `trade.tradeUuid`.
 */
export function closeOpenTradeLot(
  trade: OpenTrade,
  sellQty: number,
  sellPrice: number,
  sellDateIso: string,
  closeTradeUuid: string
): CloseOpenTradeResult {
  if (!Number.isFinite(sellQty) || sellQty <= 0) {
    throw new Error(`sellQty must be > 0 (received ${sellQty})`);
  }
  if (sellQty > trade.remainingQty) {
    throw new Error(
      `sellQty (${sellQty}) exceeds remainingQty (${trade.remainingQty}) for ${trade.tradeUuid}`
    );
  }
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
    throw new Error(`sellPrice must be > 0 (received ${sellPrice})`);
  }

  const newRemainingQty = trade.remainingQty - sellQty;
  const status: ClosedTradeStatus =
    newRemainingQty === 0 ? "FULLY_BOOKED" : "PARTIAL_BOOKED";

  const buyValue = sellQty * trade.buyPrice;
  const sellValue = sellQty * sellPrice;
  const realizedPnlInr = sellValue - buyValue;
  const realizedPct = buyValue > 0 ? (realizedPnlInr / buyValue) * 100 : 0;
  const daysOpen = daysBetween(trade.buyDate, sellDateIso);
  const annualizedPct = computeAnnualizedReturnPct(realizedPct, daysOpen) ?? 0;
  const fyMonth = formatIndianFyMonth(sellDateIso);
  const nowIso = new Date().toISOString();

  const updatedOpenTrade: OpenTrade = {
    ...trade,
    remainingQty: newRemainingQty,
    updatedAt: nowIso,
  };

  const closedTrade: ClosedTrade = {
    tradeUuid: closeTradeUuid,
    parentTradeUuid: trade.tradeUuid,
    accountId: trade.accountId,
    ticker: trade.ticker,
    strategy: trade.strategy,
    listUniverse: trade.listUniverse,
    buyDate: trade.buyDate,
    buyPrice: trade.buyPrice,
    sellDate: sellDateIso,
    sellPrice,
    qty: sellQty,
    status,
    realizedPnlInr,
    realizedPct,
    annualizedPct,
    fyMonth,
    cmpAtView: trade.cmp,
    createdAt: nowIso,
    deletedAt: null,
  };

  return { updatedOpenTrade, closedTrade };
}

/**
 * Checks whether adding `additionalCostInr` to `existingCostInr` stays within
 * the configured Market Cap limit, respecting `config.riskManagementEnabled`.
 */
export function checkCapHeadroom(
  existingCostInr: number,
  additionalCostInr: number,
  capitalBaseInr: number,
  tier: MarketCapTier,
  config: AdminConfig
): CapHeadroomResult {
  const maxLimitPct = config.marketCapLimits[tier];
  const totalCostInr = existingCostInr + additionalCostInr;
  const projectedPct =
    capitalBaseInr > 0
      ? (totalCostInr / capitalBaseInr) * 100
      : totalCostInr > 0
        ? 100
        : 0;
  const headroomPct = maxLimitPct - projectedPct;
  const withinLimit = projectedPct <= maxLimitPct;
  const allowed = withinLimit || !config.riskManagementEnabled;

  let warning: string | null = null;
  if (!withinLimit) {
    warning = config.riskManagementEnabled
      ? `Projected allocation ${projectedPct.toFixed(2)}% exceeds ${tier} cap limit of ${maxLimitPct.toFixed(2)}%`
      : `Risk override active: projected allocation ${projectedPct.toFixed(2)}% exceeds ${tier} cap limit of ${maxLimitPct.toFixed(2)}%`;
  }

  return {
    projectedPct,
    maxLimitPct,
    headroomPct,
    withinLimit,
    allowed,
    warning,
  };
}

/**
 * Computes integer planned share quantity using `min(limitPrice, ltp)` when limitPrice > 0.
 */
export function calculatePlannedQty(
  targetCapitalInr: number,
  limitPrice: number | null,
  ltp: number
): PlannedQtyResult {
  const referencePrice =
    limitPrice !== null && limitPrice > 0 ? Math.min(limitPrice, ltp) : ltp;

  if (
    !Number.isFinite(referencePrice) ||
    referencePrice <= 0 ||
    !Number.isFinite(targetCapitalInr) ||
    targetCapitalInr <= 0
  ) {
    return {
      referencePrice: Number.isFinite(referencePrice)
        ? Math.max(0, referencePrice)
        : 0,
      qty: 0,
      deployedCapitalInr: 0,
    };
  }

  const qty = Math.floor(targetCapitalInr / referencePrice);
  const deployedCapitalInr = qty * referencePrice;

  return {
    referencePrice,
    qty,
    deployedCapitalInr,
  };
}
