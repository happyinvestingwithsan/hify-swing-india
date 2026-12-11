import type { MasterTradeRecord } from "../lib/drive-master-schema";

const MS_PER_DAY = 86_400_000;

export interface EquityCurvePoint {
  date: string;
  tradeUuid: string;
  symbol: string;
  realizedPnlInr: number;
  cumulativePnlInr: number;
}

export interface JournalAnalyticsResult {
  equityCurve: EquityCurvePoint[];
  totalRealizedPnlInr: number;
  winRatePct: number;
  maxDrawdownPct: number;
  annualizedReturnPct: number;
  closedTradeCount: number;
  openTradeCount: number;
  winningTrades: number;
  losingTrades: number;
}

export type JournalAnalyticsWorkerRequest =
  | MasterTradeRecord[]
  | {
      trades: MasterTradeRecord[];
      capitalBaseInr?: number;
    };

export type JournalAnalyticsWorkerResponse =
  | { ok: true; analytics: JournalAnalyticsResult }
  | { ok: false; error: string };

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseDateMs(dateStr: string): number {
  const ms = Date.parse(dateStr);
  return Number.isFinite(ms) ? ms : 0;
}

export function computeJournalAnalytics(
  trades: MasterTradeRecord[],
  capitalBaseInr?: number
): JournalAnalyticsResult {
  const activeTrades = trades.filter((t) => t.deleted_at === null);
  const openTradeCount = activeTrades.filter((t) => t.lot_kind === "OPEN").length;

  const closedRecords = activeTrades
    .filter((t) => t.lot_kind === "CLOSED" && t.closed_trade !== undefined)
    .sort((a, b) => {
      const sellA = a.closed_trade!.sellDate;
      const sellB = b.closed_trade!.sellDate;
      const dateCmp = sellA.localeCompare(sellB);
      if (dateCmp !== 0) return dateCmp;
      const createdCmp = a.created_at.localeCompare(b.created_at);
      return createdCmp !== 0 ? createdCmp : a.trade_uuid.localeCompare(b.trade_uuid);
    });

  if (closedRecords.length === 0) {
    return {
      equityCurve: [],
      totalRealizedPnlInr: 0,
      winRatePct: 0,
      maxDrawdownPct: 0,
      annualizedReturnPct: 0,
      closedTradeCount: 0,
      openTradeCount,
      winningTrades: 0,
      losingTrades: 0,
    };
  }

  let totalRealizedPnl = 0;
  let winningTrades = 0;
  let losingTrades = 0;
  let totalCostBasis = 0;
  let earliestBuyMs = Infinity;
  let latestSellMs = -Infinity;

  const equityCurve: EquityCurvePoint[] = [];

  for (const record of closedRecords) {
    const closed = record.closed_trade!;
    totalRealizedPnl += closed.realizedPnlInr;
    totalCostBasis += closed.buyPrice * closed.qty;

    if (closed.realizedPnlInr > 0) {
      winningTrades += 1;
    } else if (closed.realizedPnlInr < 0) {
      losingTrades += 1;
    }

    const buyMs = parseDateMs(closed.buyDate);
    const sellMs = parseDateMs(closed.sellDate);
    if (buyMs > 0 && buyMs < earliestBuyMs) earliestBuyMs = buyMs;
    if (sellMs > 0 && sellMs > latestSellMs) latestSellMs = sellMs;

    equityCurve.push({
      date: closed.sellDate,
      tradeUuid: record.trade_uuid,
      symbol: record.symbol,
      realizedPnlInr: round2(closed.realizedPnlInr),
      cumulativePnlInr: round2(totalRealizedPnl),
    });
  }

  const effectiveBase =
    capitalBaseInr !== undefined && capitalBaseInr > 0
      ? capitalBaseInr
      : totalCostBasis > 0
        ? totalCostBasis
        : 0;

  let maxDrawdownPct = 0;
  if (effectiveBase > 0) {
    let peakEquity = effectiveBase;
    for (const point of equityCurve) {
      const currentEquity = effectiveBase + point.cumulativePnlInr;
      if (currentEquity > peakEquity) {
        peakEquity = currentEquity;
      }
      if (peakEquity > 0) {
        const ddPct = ((peakEquity - currentEquity) / peakEquity) * 100;
        if (ddPct > maxDrawdownPct) {
          maxDrawdownPct = ddPct;
        }
      }
    }
  }

  let annualizedReturnPct = 0;
  if (effectiveBase > 0 && Number.isFinite(earliestBuyMs) && Number.isFinite(latestSellMs)) {
    const spanDays = Math.max(1, (latestSellMs - earliestBuyMs) / MS_PER_DAY);
    const totalReturnRatio = totalRealizedPnl / effectiveBase;
    if (1 + totalReturnRatio <= 0) {
      annualizedReturnPct = -100;
    } else {
      annualizedReturnPct = (Math.pow(1 + totalReturnRatio, 365 / spanDays) - 1) * 100;
    }
  }

  const winRatePct = (winningTrades / closedRecords.length) * 100;

  return {
    equityCurve,
    totalRealizedPnlInr: round2(totalRealizedPnl),
    winRatePct: round2(winRatePct),
    maxDrawdownPct: round2(maxDrawdownPct),
    annualizedReturnPct: round2(annualizedReturnPct),
    closedTradeCount: closedRecords.length,
    openTradeCount,
    winningTrades,
    losingTrades,
  };
}

interface WorkerGlobalScopeLike {
  onmessage: ((event: MessageEvent<JournalAnalyticsWorkerRequest>) => void) | null;
  postMessage: (message: JournalAnalyticsWorkerResponse) => void;
}

if (typeof self !== "undefined") {
  const workerSelf = self as unknown as WorkerGlobalScopeLike;
  workerSelf.onmessage = (event: MessageEvent<JournalAnalyticsWorkerRequest>) => {
    try {
      const payload = event.data;
      const trades = Array.isArray(payload) ? payload : payload?.trades ?? [];
      const capitalBaseInr = Array.isArray(payload)
        ? undefined
        : payload?.capitalBaseInr;

      const analytics = computeJournalAnalytics(trades, capitalBaseInr);
      workerSelf.postMessage({ ok: true, analytics });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Analytics worker failed";
      workerSelf.postMessage({ ok: false, error: message });
    }
  };
}
