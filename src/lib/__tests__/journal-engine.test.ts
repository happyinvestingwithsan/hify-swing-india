import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildTickerConsolidatedView,
  calculatePlannedQty,
  checkCapHeadroom,
  closeOpenTradeLot,
  computeAnnualizedReturnPct,
  computeGainAfterBookingPct,
  computeOpenTradeMetrics,
  daysBetween,
  formatIndianFyMonth,
  resolveCapitalBaseInr,
} from "../journal-engine";
import {
  type Account,
  type AdminConfig,
  DEFAULT_MARKET_CAP_LIMITS,
  DEFAULT_MARKET_CAP_RANK_CUTOFFS,
  type OpenTrade,
} from "../types";

const BASE_ACCOUNTS: Account[] = [
  {
    id: "KITE_SELF",
    name: "Self Kite",
    broker: "KITE",
    capitalBaseInr: 1_000_000,
    availableCashInr: 250_000,
    isActive: true,
  },
  {
    id: "KITE_FATHER",
    name: "Father Kite",
    broker: "KITE",
    capitalBaseInr: 1_000_000,
    availableCashInr: 300_000,
    isActive: true,
  },
  {
    id: "DHAN_FATHER",
    name: "Father Dhan",
    broker: "DHAN",
    capitalBaseInr: 500_000,
    availableCashInr: 100_000,
    isActive: false,
  },
];

const BASE_CONFIG: AdminConfig = {
  marketCapLimits: { ...DEFAULT_MARKET_CAP_LIMITS },
  marketCapRankCutoffs: { ...DEFAULT_MARKET_CAP_RANK_CUTOFFS },
  capitalAllocationMode: "CONSOLIDATED",
  brokerExecutionMode: "PAYLOAD_CSV",
  riskManagementEnabled: true,
  customActionFilters: [],
  cScrMinTriggerPct: 0.5,
  strategyListMatrix: {},
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makeOpenTrade(overrides: Partial<OpenTrade> = {}): OpenTrade {
  return {
    tradeUuid: "OT-001",
    accountId: "KITE_SELF",
    ticker: "RELIANCE",
    companyName: "Reliance Industries",
    listUniverse: "F40",
    marketCapTier: "LARGE",
    abcdStage: "A",
    strategy: "ATH_BO",
    buyDate: "2025-10-01",
    buyPrice: 1000,
    qty: 50,
    remainingQty: 50,
    targetPrice: 1200,
    cmp: 1100,
    todayPct: 1.2,
    athPrice: 1300,
    gttSellStatus: "NONE",
    gttSellPrice: null,
    actionFilter: "Hold",
    lastReviewDate: null,
    source: "MANUAL",
    createdAt: "2025-10-01T04:00:00.000Z",
    updatedAt: "2025-10-01T04:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

describe("journal-engine", () => {
  it("formats Indian FY months (Apr-Mar)", () => {
    assert.equal(formatIndianFyMonth("2025-11-10"), "FY2526-08");
    assert.equal(formatIndianFyMonth("2025-02-15"), "FY2425-11");
    assert.equal(formatIndianFyMonth("2025-04-01"), "FY2526-01");
    assert.equal(formatIndianFyMonth("2026-03-31"), "FY2526-12");
  });

  it("guards daysOpen === 0 in computeAnnualizedReturnPct (no NaN or Infinity)", () => {
    assert.equal(daysBetween("2025-11-10", "2025-11-10"), 0);
    assert.equal(daysBetween("2025-11-12", "2025-11-10"), 0);
    assert.equal(computeAnnualizedReturnPct(15, 0), null);
    assert.equal(computeAnnualizedReturnPct(15, -3), null);

    const ann = computeAnnualizedReturnPct(10, 365);
    assert.ok(ann !== null);
    assert.ok(Math.abs(ann - 10) < 1e-9);
  });

  it("computes open trade metrics and gain after booking %", () => {
    const trade = makeOpenTrade();
    const metrics = computeOpenTradeMetrics(trade, "2025-10-31");
    assert.equal(metrics.buyValue, 50_000);
    assert.equal(metrics.currentValue, 55_000);
    assert.equal(metrics.gainInr, 5_000);
    assert.ok(metrics.currGainPct !== null && Math.abs(metrics.currGainPct - 10) < 1e-9);
    assert.ok(metrics.remGainPct !== null && Math.abs(metrics.remGainPct - (100 / 1100) * 100) < 1e-9);
    assert.equal(metrics.potentialGainInr, 10_000);
    assert.ok(metrics.potentialGainPct !== null && Math.abs(metrics.potentialGainPct - 20) < 1e-9);
    assert.equal(metrics.daysOpen, 30);
    assert.ok(metrics.annualizedPct !== null && Number.isFinite(metrics.annualizedPct));

    const postExit = computeGainAfterBookingPct(1210, 1100);
    assert.ok(postExit !== null && Math.abs(postExit - 10) < 1e-9);
    assert.equal(computeGainAfterBookingPct(null, 1100), null);
  });

  it("performs Non-FIFO partial close on Trade B leaving Trade A untouched", () => {
    const tradeA = makeOpenTrade({
      tradeUuid: "OT-A",
      buyDate: "2025-09-01",
      buyPrice: 900,
      qty: 40,
      remainingQty: 40,
    });
    const tradeB = makeOpenTrade({
      tradeUuid: "OT-B",
      buyDate: "2025-10-01",
      buyPrice: 1000,
      qty: 60,
      remainingQty: 60,
      cmp: 1150,
    });

    const snapshotA = structuredClone(tradeA);
    const { updatedOpenTrade, closedTrade } = closeOpenTradeLot(
      tradeB,
      25,
      1200,
      "2025-11-01",
      "CT-001"
    );

    assert.deepEqual(tradeA, snapshotA);
    assert.equal(updatedOpenTrade.tradeUuid, "OT-B");
    assert.equal(updatedOpenTrade.remainingQty, 35);
    assert.equal(updatedOpenTrade.qty, 60);

    assert.equal(closedTrade.tradeUuid, "CT-001");
    assert.equal(closedTrade.parentTradeUuid, "OT-B");
    assert.equal(closedTrade.status, "PARTIAL_BOOKED");
    assert.equal(closedTrade.qty, 25);
    assert.equal(closedTrade.realizedPnlInr, 5000);
    assert.ok(Math.abs(closedTrade.realizedPct - 20) < 1e-9);
    assert.equal(closedTrade.fyMonth, "FY2526-08");
  });

  it("sets remainingQty = 0 and status FULLY_BOOKED on full close", () => {
    const trade = makeOpenTrade({
      tradeUuid: "OT-FULL",
      buyDate: "2025-11-10",
      buyPrice: 500,
      qty: 20,
      remainingQty: 20,
    });

    const { updatedOpenTrade, closedTrade } = closeOpenTradeLot(
      trade,
      20,
      550,
      "2025-11-10",
      "CT-FULL"
    );

    assert.equal(updatedOpenTrade.remainingQty, 0);
    assert.equal(closedTrade.status, "FULLY_BOOKED");
    assert.equal(closedTrade.annualizedPct, 0);

    assert.throws(() =>
      closeOpenTradeLot(updatedOpenTrade, 1, 550, "2025-11-11", "CT-ERR")
    );
  });

  it("builds consolidated view with weighted avg price and Cost-based % Allocated / % Alloc Left", () => {
    const trades: OpenTrade[] = [
      makeOpenTrade({
        tradeUuid: "OT-1",
        ticker: "reliance",
        buyPrice: 1000,
        qty: 40,
        remainingQty: 40,
        cmp: 1100,
      }),
      makeOpenTrade({
        tradeUuid: "OT-2",
        accountId: "KITE_FATHER",
        ticker: "RELIANCE ",
        buyPrice: 1200,
        qty: 20,
        remainingQty: 20,
        cmp: 1100,
      }),
    ];

    // Active accounts sum = 1,000,000 + 1,000,000 = 2,000,000 (DHAN_FATHER is inactive)
    assert.equal(resolveCapitalBaseInr(BASE_ACCOUNTS, BASE_CONFIG), 2_000_000);

    const perAccountConfig: AdminConfig = {
      ...BASE_CONFIG,
      capitalAllocationMode: "PER_ACCOUNT",
    };
    assert.equal(
      resolveCapitalBaseInr(BASE_ACCOUNTS, perAccountConfig, "KITE_SELF"),
      1_000_000
    );

    const rows = buildTickerConsolidatedView(trades, BASE_ACCOUNTS, BASE_CONFIG);
    assert.equal(rows.length, 1);

    const row = rows[0];
    assert.equal(row.ticker, "RELIANCE");
    assert.equal(row.lotCount, 2);
    assert.equal(row.totalQty, 60);
    // Cost = 40*1000 + 20*1200 = 64,000; weighted avg = 64,000 / 60
    assert.equal(row.totalBuyValue, 64_000);
    assert.ok(Math.abs(row.weightedAvgBuyPrice - 64_000 / 60) < 1e-9);
    // Current = 60 * 1100 = 66,000
    assert.equal(row.totalCurrentValue, 66_000);
    // Allocated % = 64,000 / 2,000,000 * 100 = 3.2%
    assert.ok(Math.abs(row.allocatedPct - 3.2) < 1e-9);
    assert.equal(row.maxCapLimitPct, 5.0);
    // Alloc Left % = 5.0 - 3.2 = 1.8%
    assert.ok(row.allocLeftPct !== null && Math.abs(row.allocLeftPct - 1.8) < 1e-9);
  });

  it("enforces Market Cap limits (5%/3%/1.5%/1%) when riskManagementEnabled is true and overrides when false", () => {
    const capitalBase = 1_000_000;

    // LARGE: 5% = 50,000; MID: 3% = 30,000; SMALL: 1.5% = 15,000; MICRO: 1% = 10,000
    const largeOk = checkCapHeadroom(20_000, 30_000, capitalBase, "LARGE", BASE_CONFIG);
    assert.equal(largeOk.withinLimit, true);
    assert.equal(largeOk.allowed, true);
    assert.equal(largeOk.warning, null);

    const midBlocked = checkCapHeadroom(20_000, 15_000, capitalBase, "MID", BASE_CONFIG);
    assert.equal(midBlocked.maxLimitPct, 3.0);
    assert.equal(midBlocked.withinLimit, false);
    assert.equal(midBlocked.allowed, false);
    assert.ok(midBlocked.warning !== null);

    const smallBlocked = checkCapHeadroom(10_000, 6_000, capitalBase, "SMALL", BASE_CONFIG);
    assert.equal(smallBlocked.maxLimitPct, 1.5);
    assert.equal(smallBlocked.allowed, false);

    const microBlocked = checkCapHeadroom(8_000, 3_000, capitalBase, "MICRO", BASE_CONFIG);
    assert.equal(microBlocked.maxLimitPct, 1.0);
    assert.equal(microBlocked.allowed, false);

    const overrideConfig: AdminConfig = {
      ...BASE_CONFIG,
      riskManagementEnabled: false,
    };
    const midOverridden = checkCapHeadroom(20_000, 15_000, capitalBase, "MID", overrideConfig);
    assert.equal(midOverridden.withinLimit, false);
    assert.equal(midOverridden.allowed, true);
    assert.ok(midOverridden.warning?.includes("Risk override active"));
  });

  it("calculates planned integer qty using min(limitPrice, ltp)", () => {
    const withLowerLimit = calculatePlannedQty(50_000, 480, 500);
    assert.equal(withLowerLimit.referencePrice, 480);
    assert.equal(withLowerLimit.qty, 104); // floor(50000 / 480) = 104
    assert.equal(withLowerLimit.deployedCapitalInr, 104 * 480);

    const withHigherLimit = calculatePlannedQty(50_000, 520, 500);
    assert.equal(withHigherLimit.referencePrice, 500);
    assert.equal(withHigherLimit.qty, 100);
    assert.equal(withHigherLimit.deployedCapitalInr, 50_000);

    const withNullLimit = calculatePlannedQty(50_000, null, 333);
    assert.equal(withNullLimit.referencePrice, 333);
    assert.equal(withNullLimit.qty, 150);
  });
});
