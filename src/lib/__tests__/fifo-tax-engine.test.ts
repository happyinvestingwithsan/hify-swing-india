import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareHifyVsFifo,
  computeFifoFromExecutions,
  exportCaTaxCsv,
} from "../fifo-tax-engine";
import { BrokerExecution, ClosedTrade, OpenTrade } from "../types";

function makeExec(
  id: number,
  side: "BUY" | "SELL",
  tradeDate: string,
  qty: number,
  price: number,
  ticker = "RELIANCE",
): BrokerExecution {
  return {
    id,
    accountId: "KITE_SELF",
    broker: "KITE",
    tradeId: `T-${id}`,
    orderId: `O-${id}`,
    ticker,
    rawSymbol: ticker,
    side,
    qty,
    price,
    tradeDate,
    exchange: "NSE",
    isTransfer: false,
    isDiscrepant: false,
    linkedTradeUuid: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("fifo-tax-engine", () => {
  it("computes FIFO vs HIFY Non-FIFO divergence with 0 qty delta", () => {
    // Day 1: Buy 20 @ 100, Day 3: Buy 20 @ 120, Day 5: Sell 20 @ 140
    const executions: BrokerExecution[] = [
      makeExec(1, "BUY", "2026-01-01", 20, 100),
      makeExec(2, "BUY", "2026-01-03", 20, 120),
      makeExec(3, "SELL", "2026-01-05", 20, 140),
    ];

    const fifo = computeFifoFromExecutions(executions);
    assert.equal(fifo.openHoldings.length, 1);
    assert.equal(fifo.openHoldings[0].totalQty, 20);
    // FIFO closed Day 1 (100), so remaining avg is Day 3 (120)
    assert.equal(fifo.openHoldings[0].fifoAvgPrice, 120);
    assert.equal(fifo.totalRealizedPnlInr, 800); // 20 * (140 - 100)
    assert.equal(fifo.realizedLots[0].taxType, "STCG");

    // HIFY Non-FIFO closed Day 3 (120) quick-target lot, keeping Day 1 (100)
    const hifyOpen: OpenTrade[] = [
      {
        tradeUuid: "lot-1",
        accountId: "KITE_SELF",
        ticker: "RELIANCE",
        companyName: "Reliance",
        listUniverse: "F40",
        marketCapTier: "LARGE",
        abcdStage: "NONE",
        strategy: "SWING",
        buyDate: "2026-01-01",
        buyPrice: 100,
        qty: 20,
        remainingQty: 20,
        targetPrice: 150,
        cmp: 140,
        todayPct: 0,
        athPrice: 160,
        gttSellStatus: "NONE",
        gttSellPrice: null,
        actionFilter: "Hold",
        lastReviewDate: null,
        source: "MANUAL",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        deletedAt: null,
      },
    ];

    const hifyClosed: ClosedTrade[] = [
      {
        tradeUuid: "closed-1",
        parentTradeUuid: "lot-2",
        accountId: "KITE_SELF",
        ticker: "RELIANCE",
        strategy: "QUICK",
        listUniverse: "F40",
        buyDate: "2026-01-03",
        buyPrice: 120,
        sellDate: "2026-01-05",
        sellPrice: 140,
        qty: 20,
        status: "FULLY_BOOKED",
        realizedPnlInr: 400,
        realizedPct: 16.67,
        annualizedPct: 100,
        fyMonth: "FY2526-01",
        cmpAtView: 140,
        createdAt: "2026-01-05T00:00:00.000Z",
        deletedAt: null,
      },
    ];

    const cmp = compareHifyVsFifo(hifyOpen, hifyClosed, fifo);
    assert.equal(cmp.length, 1);
    assert.equal(cmp[0].qtyDelta, 0);
    assert.equal(cmp[0].hifyAvgPrice, 100);
    assert.equal(cmp[0].fifoAvgPrice, 120);
    assert.equal(cmp[0].hifyRealizedPnlInr, 400);
    assert.equal(cmp[0].fifoRealizedPnlInr, 800);
  });

  it("classifies LTCG (> 365 days) vs STCG and exports CA tax CSV", () => {
    const executions: BrokerExecution[] = [
      makeExec(1, "BUY", "2024-01-01", 10, 500, "TCS"),
      makeExec(2, "SELL", "2025-06-01", 10, 700, "TCS"),
    ];

    const fifo = computeFifoFromExecutions(executions);
    assert.equal(fifo.realizedLots.length, 1);
    assert.equal(fifo.realizedLots[0].taxType, "LTCG");
    assert.equal(fifo.ltcgPnlInr, 2000);
    assert.equal(fifo.stcgPnlInr, 0);

    const csv = exportCaTaxCsv(fifo.realizedLots);
    assert.match(csv, /TCS,2024-01-01,2025-06-01,10,500,700/);
    assert.match(csv, /,LTCG,/);
  });
});
