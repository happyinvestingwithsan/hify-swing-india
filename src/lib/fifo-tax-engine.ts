import { formatIndianFyMonth } from "./journal-engine";
import { AccountId, BrokerExecution, ClosedTrade, OpenTrade } from "./types";

export interface FifoOpenLot {
  accountId: AccountId;
  ticker: string;
  buyDate: string;
  buyPrice: number;
  qty: number;
  tradeId: string;
  isTransfer: boolean;
}

export interface FifoOpenHoldingSummary {
  accountId: AccountId;
  ticker: string;
  totalQty: number;
  fifoAvgPrice: number;
  totalCostInr: number;
  lots: FifoOpenLot[];
}

export type TaxClassification = "STCG" | "LTCG";

export interface FifoRealizedTaxLot {
  accountId: AccountId;
  ticker: string;
  buyDate: string;
  sellDate: string;
  qty: number;
  buyPrice: number;
  sellPrice: number;
  buyValueInr: number;
  sellValueInr: number;
  realizedPnlInr: number;
  realizedPct: number;
  holdingDays: number;
  taxType: TaxClassification;
  fy: string;
  fyMonth: string;
  isTransfer: boolean;
}

export interface FifoUnmatchedSell {
  accountId: AccountId;
  ticker: string;
  sellDate: string;
  sellPrice: number;
  unmatchedQty: number;
  tradeId: string;
}

export interface FifoLedgerResult {
  openHoldings: FifoOpenHoldingSummary[];
  realizedLots: FifoRealizedTaxLot[];
  unmatchedSells: FifoUnmatchedSell[];
  totalOpenCostInr: number;
  totalRealizedPnlInr: number;
  stcgPnlInr: number;
  ltcgPnlInr: number;
}

export interface DualMethodTickerComparison {
  accountId: AccountId;
  ticker: string;
  hifyQty: number;
  fifoQty: number;
  qtyDelta: number;
  hifyAvgPrice: number;
  fifoAvgPrice: number;
  avgPriceDelta: number;
  hifyRealizedPnlInr: number;
  fifoRealizedPnlInr: number;
  realizedPnlDeltaInr: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

function computeIndianFy(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "FY-UNKNOWN";
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endYear = (startYear + 1) % 100;
  return `FY${startYear % 100}${String(endYear).padStart(2, "0")}`;
}

/**
 * Computes broker-aligned FIFO open holdings and CA Tax (STCG/LTCG) realized lots
 * from the immutable `broker_executions` ledger.
 */
export function computeFifoFromExecutions(
  executions: BrokerExecution[],
): FifoLedgerResult {
  const sorted = [...executions].sort((a, b) => {
    const dateCmp = a.tradeDate.localeCompare(b.tradeDate);
    if (dateCmp !== 0) return dateCmp;
    // Process BUYs before SELLs on the same date so intraday/same-day fills match cleanly
    if (a.side !== b.side) return a.side === "BUY" ? -1 : 1;
    return a.id - b.id;
  });

  const queues = new Map<string, FifoOpenLot[]>();
  const realizedLots: FifoRealizedTaxLot[] = [];
  const unmatchedSells: FifoUnmatchedSell[] = [];

  for (const exec of sorted) {
    if (exec.qty <= 0) continue;
    const key = `${exec.accountId}::${exec.ticker}`;
    let queue = queues.get(key);
    if (!queue) {
      queue = [];
      queues.set(key, queue);
    }

    if (exec.side === "BUY") {
      queue.push({
        accountId: exec.accountId,
        ticker: exec.ticker,
        buyDate: exec.tradeDate,
        buyPrice: exec.price,
        qty: exec.qty,
        tradeId: exec.tradeId,
        isTransfer: exec.isTransfer,
      });
      continue;
    }

    let remainingSell = exec.qty;
    while (remainingSell > 1e-6 && queue.length > 0) {
      const head = queue[0];
      const matchedQty = Math.min(remainingSell, head.qty);
      const buyValue = matchedQty * head.buyPrice;
      const sellValue = matchedQty * exec.price;
      const realizedPnl = sellValue - buyValue;
      const holdingDays = diffDaysInclusive(head.buyDate, exec.tradeDate);

      realizedLots.push({
        accountId: exec.accountId,
        ticker: exec.ticker,
        buyDate: head.buyDate,
        sellDate: exec.tradeDate,
        qty: round2(matchedQty),
        buyPrice: round2(head.buyPrice),
        sellPrice: round2(exec.price),
        buyValueInr: round2(buyValue),
        sellValueInr: round2(sellValue),
        realizedPnlInr: round2(realizedPnl),
        realizedPct: buyValue > 0 ? round2((realizedPnl / buyValue) * 100) : 0,
        holdingDays,
        taxType: holdingDays > 365 ? "LTCG" : "STCG",
        fy: computeIndianFy(exec.tradeDate),
        fyMonth: formatIndianFyMonth(exec.tradeDate),
        isTransfer: head.isTransfer || exec.isTransfer,
      });

      head.qty = round2(head.qty - matchedQty);
      remainingSell = round2(remainingSell - matchedQty);
      if (head.qty <= 1e-6) {
        queue.shift();
      }
    }

    if (remainingSell > 1e-6) {
      unmatchedSells.push({
        accountId: exec.accountId,
        ticker: exec.ticker,
        sellDate: exec.tradeDate,
        sellPrice: exec.price,
        unmatchedQty: round2(remainingSell),
        tradeId: exec.tradeId,
      });
    }
  }

  const openHoldings: FifoOpenHoldingSummary[] = [];
  let totalOpenCostInr = 0;

  for (const lots of queues.values()) {
    const activeLots = lots.filter((l) => l.qty > 1e-6);
    if (activeLots.length === 0) continue;
    const totalQty = round2(activeLots.reduce((sum, l) => sum + l.qty, 0));
    const cost = activeLots.reduce((sum, l) => sum + l.qty * l.buyPrice, 0);
    totalOpenCostInr += cost;

    openHoldings.push({
      accountId: activeLots[0].accountId,
      ticker: activeLots[0].ticker,
      totalQty,
      fifoAvgPrice: totalQty > 0 ? round2(cost / totalQty) : 0,
      totalCostInr: round2(cost),
      lots: activeLots,
    });
  }

  openHoldings.sort((a, b) => a.ticker.localeCompare(b.ticker));

  let totalRealizedPnlInr = 0;
  let stcgPnlInr = 0;
  let ltcgPnlInr = 0;
  for (const lot of realizedLots) {
    totalRealizedPnlInr += lot.realizedPnlInr;
    if (lot.taxType === "LTCG") {
      ltcgPnlInr += lot.realizedPnlInr;
    } else {
      stcgPnlInr += lot.realizedPnlInr;
    }
  }

  return {
    openHoldings,
    realizedLots,
    unmatchedSells,
    totalOpenCostInr: round2(totalOpenCostInr),
    totalRealizedPnlInr: round2(totalRealizedPnlInr),
    stcgPnlInr: round2(stcgPnlInr),
    ltcgPnlInr: round2(ltcgPnlInr),
  };
}

/**
 * Compares HIFY Non-FIFO journal lots against Kite-aligned FIFO holdings & P&L.
 * Quantity should always match (qtyDelta === 0) even when avg price differs due to specific-lot closing.
 */
export function compareHifyVsFifo(
  openTrades: OpenTrade[],
  closedTrades: ClosedTrade[],
  fifoResult: FifoLedgerResult,
): DualMethodTickerComparison[] {
  const keys = new Set<string>();
  const hifyOpenMap = new Map<string, { qty: number; cost: number }>();
  const hifyClosedMap = new Map<string, number>();

  for (const t of openTrades) {
    if (t.deletedAt || t.remainingQty <= 0) continue;
    const key = `${t.accountId}::${t.ticker}`;
    keys.add(key);
    const cur = hifyOpenMap.get(key) ?? { qty: 0, cost: 0 };
    cur.qty += t.remainingQty;
    cur.cost += t.remainingQty * t.buyPrice;
    hifyOpenMap.set(key, cur);
  }

  for (const c of closedTrades) {
    if (c.deletedAt) continue;
    const key = `${c.accountId}::${c.ticker}`;
    keys.add(key);
    hifyClosedMap.set(key, (hifyClosedMap.get(key) ?? 0) + c.realizedPnlInr);
  }

  const fifoOpenMap = new Map<string, FifoOpenHoldingSummary>();
  for (const h of fifoResult.openHoldings) {
    const key = `${h.accountId}::${h.ticker}`;
    keys.add(key);
    fifoOpenMap.set(key, h);
  }

  const fifoClosedMap = new Map<string, number>();
  for (const r of fifoResult.realizedLots) {
    const key = `${r.accountId}::${r.ticker}`;
    keys.add(key);
    fifoClosedMap.set(key, (fifoClosedMap.get(key) ?? 0) + r.realizedPnlInr);
  }

  const comparisons: DualMethodTickerComparison[] = [];
  for (const key of keys) {
    const [accountId, ticker] = key.split("::") as [AccountId, string];
    const hOpen = hifyOpenMap.get(key) ?? { qty: 0, cost: 0 };
    const fOpen = fifoOpenMap.get(key);
    const hQty = round2(hOpen.qty);
    const fQty = round2(fOpen?.totalQty ?? 0);
    const hAvg = hQty > 0 ? round2(hOpen.cost / hQty) : 0;
    const fAvg = fOpen?.fifoAvgPrice ?? 0;
    const hPnl = round2(hifyClosedMap.get(key) ?? 0);
    const fPnl = round2(fifoClosedMap.get(key) ?? 0);

    comparisons.push({
      accountId,
      ticker,
      hifyQty: hQty,
      fifoQty: fQty,
      qtyDelta: round2(hQty - fQty),
      hifyAvgPrice: hAvg,
      fifoAvgPrice: fAvg,
      avgPriceDelta: round2(hAvg - fAvg),
      hifyRealizedPnlInr: hPnl,
      fifoRealizedPnlInr: fPnl,
      realizedPnlDeltaInr: round2(hPnl - fPnl),
    });
  }

  return comparisons.sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/**
 * Generates a CA / Tax-ready CSV string from FIFO realized lots.
 */
export function exportCaTaxCsv(realizedLots: FifoRealizedTaxLot[]): string {
  const header = [
    "Account",
    "Ticker",
    "Buy Date",
    "Sell Date",
    "Qty",
    "Buy Price",
    "Sell Price",
    "Buy Value",
    "Sell Value",
    "Realized P&L",
    "Realized %",
    "Holding Days",
    "Tax Type",
    "FY",
    "FY Month",
    "Transfer Flag",
  ].join(",");

  const rows = realizedLots.map((lot) =>
    [
      lot.accountId,
      lot.ticker,
      lot.buyDate,
      lot.sellDate,
      lot.qty,
      lot.buyPrice,
      lot.sellPrice,
      lot.buyValueInr,
      lot.sellValueInr,
      lot.realizedPnlInr,
      lot.realizedPct,
      lot.holdingDays,
      lot.taxType,
      lot.fy,
      lot.fyMonth,
      lot.isTransfer ? "TRANSFER" : "TRADE",
    ].join(","),
  );

  return [header, ...rows].join("\n");
}
