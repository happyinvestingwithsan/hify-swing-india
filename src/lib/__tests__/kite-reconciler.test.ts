import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregateSameDayExecutions,
  applyApprovedReconciliationActions,
  buildReconciliationQueue,
  detectCorporateActionAnomaly,
  validateSplitLots,
} from "../kite-reconciler";
import { IndianJournalRepository } from "../sqlite-repository";

const SAMPLE_TRADEBOOK_CSV = [
  "symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
  "RELIANCE,INE002A01018,2026-03-10,NSE,EQ,EQ,buy,false,60,1200,T1,O1,2026-03-10T10:00:00",
  "RELIANCE,INE002A01018,2026-03-10,NSE,EQ,EQ,buy,false,40,1250,T2,O2,2026-03-10T11:00:00",
].join("\n");

const SAMPLE_HOLDINGS_CSV = [
  "Instrument,Qty.,Avg. cost,LTP,Cur. val,P&L,Net chg.,Day chg.",
  "RELIANCE,100,1220,1300,130000,8000,6.5,0.5",
].join("\n");

describe("kite-reconciler", () => {
  it("averages same-day fills and supports splitting 100 qty into 50+50 strategy lots", () => {
    const repo = new IndianJournalRepository(":memory:");
    try {
      const preview = buildReconciliationQueue(repo, {
        accountId: "KITE_FATHER",
        broker: "KITE",
        tradebookCsv: SAMPLE_TRADEBOOK_CSV,
      });

      assert.equal(preview.queue.length, 1);
      const buyItem = preview.queue[0];
      assert.equal(buyItem.kind, "NEW_BUY");
      assert.equal(buyItem.qty, 100);
      assert.equal(buyItem.price, 1220); // (60*1200 + 40*1250)/100
      assert.equal(buyItem.fillCount, 2);

      // Invalid split sum throws
      assert.throws(() =>
        validateSplitLots(100, [
          { qty: 50, strategy: "SWING", targetPrice: 1400 },
        ]),
      );

      // Approve split 50 + 50
      const commit = applyApprovedReconciliationActions(repo, [
        {
          kind: "NEW_BUY",
          accountId: "KITE_FATHER",
          broker: "KITE",
          ticker: "RELIANCE",
          tradeDate: "2026-03-10",
          weightedAvgPrice: 1220,
          rawFills: buyItem.rawFills,
          splits: [
            { qty: 50, strategy: "SWING_SHORT", targetPrice: 1350 },
            { qty: 50, strategy: "POSITIONAL", targetPrice: 1600 },
          ],
        },
      ]);

      assert.equal(commit.lotsCreated, 2);
      assert.equal(commit.executionsInserted, 2);

      // Now Holdings CSV matches DB with 0 delta
      const after = buildReconciliationQueue(repo, {
        accountId: "KITE_FATHER",
        broker: "KITE",
        tradebookCsv: SAMPLE_TRADEBOOK_CSV,
        holdingsCsv: SAMPLE_HOLDINGS_CSV,
      });

      assert.equal(after.queue.length, 0);
      assert.equal(after.matchedHoldingsCount, 1);
      assert.equal(after.dualComparison[0].qtyDelta, 0);
    } finally {
      repo.close();
    }
  });

  it("detects corporate action splits/bonuses without false trade errors", () => {
    const flag = detectCorporateActionAnomaly("HDFCBANK", 200, 100, 800, 1600);
    assert.ok(flag);
    assert.equal(flag.qtyRatio, 2);
    assert.equal(flag.priceRatio, 0.5);
  });

  it("aggregates same-day fills cleanly", () => {
    const agg = aggregateSameDayExecutions(
      [
        {
          broker: "KITE",
          tradeId: "1",
          orderId: null,
          ticker: "INFY",
          rawSymbol: "INFY",
          side: "BUY",
          qty: 10,
          price: 1500,
          tradeDate: "2026-03-11",
          exchange: "NSE",
        },
        {
          broker: "KITE",
          tradeId: "2",
          orderId: null,
          ticker: "INFY",
          rawSymbol: "INFY",
          side: "BUY",
          qty: 10,
          price: 1600,
          tradeDate: "2026-03-11",
          exchange: "NSE",
        },
      ],
      "KITE_SELF",
    );
    assert.equal(agg.length, 1);
    assert.equal(agg[0].totalQty, 20);
    assert.equal(agg[0].weightedAvgPrice, 1550);
  });

  it("separates pre-cutoff trades into FIFO/Tax ledger while keeping post-cutoff rows in review queue", () => {
    const repo = new IndianJournalRepository(":memory:");
    try {
      const mixedCsv = [
        "symbol,trade_date,trade_type,quantity,price,trade_id",
        "TCS,2024-06-15,buy,10,3800,OLD1",
        "TCS,2024-09-20,sell,10,4100,OLD2",
        "INFY,2025-04-10,buy,15,1450,NEW1",
      ].join("\n");

      const preview = buildReconciliationQueue(repo, {
        accountId: "KITE_FATHER",
        broker: "KITE",
        tradebookCsv: mixedCsv,
        journalCutoffDate: "2025-03-01",
      });

      assert.equal(preview.preCutoffExecutionCount, 2);
      assert.equal(preview.queue.length, 1);
      assert.equal(preview.queue[0].ticker, "INFY");
    } finally {
      repo.close();
    }
  });
});
