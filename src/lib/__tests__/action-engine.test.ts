import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyActions,
  scoreOpportunity,
  sortAndFitOpportunities,
} from "../action-engine";
import {
  DEFAULT_MARKET_CAP_LIMITS,
  DEFAULT_MARKET_CAP_RANK_CUTOFFS,
  type Account,
  type AdminConfig,
  type OpenTrade,
  type Opportunity,
} from "../types";

const BASE_ACCOUNTS: Account[] = [
  {
    id: "KITE_SELF",
    name: "Self Kite",
    broker: "KITE",
    capitalBaseInr: 1_000_000,
    availableCashInr: 100_000,
    isActive: true,
  },
];

const BASE_CONFIG: AdminConfig = {
  marketCapLimits: { ...DEFAULT_MARKET_CAP_LIMITS },
  marketCapRankCutoffs: { ...DEFAULT_MARKET_CAP_RANK_CUTOFFS },
  capitalAllocationMode: "CONSOLIDATED",
  brokerExecutionMode: "PAYLOAD_CSV",
  riskManagementEnabled: true,
  customActionFilters: [],
  cScrMinTriggerPct: 0.1,
  strategyListMatrix: {
    ABCD: ["F40", "E40", "S200"],
  },
  updatedAt: "2026-12-01T00:00:00.000Z",
};

function makeOpportunity(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    tradeUuid: "opp-1",
    accountId: "KITE_SELF",
    ticker: "TCS",
    companyName: "Tata Consultancy Services",
    listUniverse: "F40",
    marketCapTier: "LARGE",
    marketCapRank: 2,
    abcdStage: "C",
    strategy: "ABCD",
    limitPrice: 100,
    targetPrice: 150,
    cmp: 105,
    todayPct: 0.5,
    athPrice: 200,
    athDate: "2025-01-10",
    userConviction: 8,
    actionFilter: "Hold",
    lastReviewDate: "2026-12-01",
    source: "MANUAL",
    gttStatus: "NONE",
    analysisNotes: "",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function makeOpenTrade(overrides: Partial<OpenTrade> = {}): OpenTrade {
  return {
    tradeUuid: "open-1",
    accountId: "KITE_SELF",
    ticker: "INFY",
    companyName: "Infosys",
    listUniverse: "F40",
    marketCapTier: "LARGE",
    abcdStage: "C",
    strategy: "ABCD",
    buyDate: "2026-11-01",
    buyPrice: 1000,
    qty: 10,
    remainingQty: 10,
    targetPrice: 1200,
    cmp: 1050,
    todayPct: 0.2,
    athPrice: 1500,
    gttSellStatus: "NONE",
    gttSellPrice: null,
    actionFilter: "Hold",
    lastReviewDate: "2026-12-01",
    source: "MANUAL",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

describe("scoreOpportunity", () => {
  it("clamps pctToTrigger to cScrMinTriggerPct when cmp <= limitPrice and marks EXECUTE_AT_LTP", () => {
    const opp = makeOpportunity({
      tradeUuid: "opp-ltp",
      cmp: 95,
      limitPrice: 100,
      targetPrice: 142.5,
      athPrice: 190,
      userConviction: 9,
    });

    const scored = scoreOpportunity(opp, [], BASE_ACCOUNTS, BASE_CONFIG);

    assert.equal(scored.referencePrice, 95);
    assert.equal(scored.pctToTrigger, 0);
    assert.equal(scored.executionHint, "EXECUTE_AT_LTP");
    assert.equal(scored.athFallPct, 50);
    assert.equal(scored.potentialGainPct, 50);
    assert.ok(Number.isFinite(scored.cScr));
    // cScr = 50*0.3 + 50*0.3 + (1/0.1)*0.2 + 9*0.2 = 15 + 15 + 2 + 1.8 = 33.8
    assert.ok(Math.abs(scored.cScr - 33.8) < 1e-9);
  });
});

describe("sortAndFitOpportunities", () => {
  it("sorts strictly by athFallPct DESC, potentialGainPct DESC, pctToTrigger ASC, then universe & rank", () => {
    // A: athFall 40%, potGain 25%, trigger 20%
    const oppA = makeOpportunity({
      tradeUuid: "A",
      ticker: "A",
      athPrice: 200,
      cmp: 120, // athFall = 40%
      limitPrice: 96, // trigger = 20%
      targetPrice: 120, // potGain = (120 - 96) / 96 = 25%
    });
    // B: athFall 50% (highest athFall -> should be #1)
    const oppB = makeOpportunity({
      tradeUuid: "B",
      ticker: "B",
      athPrice: 200,
      cmp: 100, // athFall = 50%
      limitPrice: 95,
      targetPrice: 120,
    });
    // C: athFall 40%, potGain 50% (higher potGain than A & D -> #2)
    const oppC = makeOpportunity({
      tradeUuid: "C",
      ticker: "C",
      athPrice: 200,
      cmp: 120, // athFall = 40%
      limitPrice: 100,
      targetPrice: 150, // potGain = 50%
    });
    // D: athFall 40%, potGain 25%, trigger 0% (closer trigger than A -> #3, ahead of A #4)
    const oppD = makeOpportunity({
      tradeUuid: "D",
      ticker: "D",
      athPrice: 200,
      cmp: 120, // athFall = 40%
      limitPrice: 120, // trigger = 0%
      targetPrice: 150, // potGain = (150 - 120) / 120 = 25%
    });

    const scored = [oppA, oppB, oppC, oppD].map((o) =>
      scoreOpportunity(o, [], BASE_ACCOUNTS, BASE_CONFIG)
    );
    const fitted = sortAndFitOpportunities(scored, 500_000);

    assert.deepEqual(
      fitted.map((x) => x.tradeUuid),
      ["B", "C", "D", "A"]
    );
  });

  it("greedily tags READY, WAIT_FOR_CAPITAL, and CAP_BLOCKED", () => {
    // LARGE cap limit = 5% of 1,000,000 = 50,000 per ticker
    const opp1 = makeOpportunity({
      tradeUuid: "opp-1",
      ticker: "RELIANCE",
      athPrice: 200,
      cmp: 100, // 50% fall -> #1
      limitPrice: 100,
      targetPrice: 150,
    });
    const opp2 = makeOpportunity({
      tradeUuid: "opp-2",
      ticker: "TCS",
      athPrice: 200,
      cmp: 110, // 45% fall -> #2
      limitPrice: 110,
      targetPrice: 150,
    });
    const opp3 = makeOpportunity({
      tradeUuid: "opp-3",
      ticker: "INFY",
      athPrice: 200,
      cmp: 120, // 40% fall -> #3 (already has 60,000 exposure > 50,000 limit -> CAP_BLOCKED)
      limitPrice: 100,
      targetPrice: 150,
    });

    const existingOpen = [
      makeOpenTrade({
        ticker: "INFY",
        buyPrice: 1000,
        remainingQty: 60, // 60,000 > 50,000 LARGE cap limit
      }),
    ];

    const scored = [opp1, opp2, opp3].map((o) =>
      scoreOpportunity(o, existingOpen, BASE_ACCOUNTS, BASE_CONFIG)
    );

    // Available cash = 60,000: fits opp-1 (50,000 -> READY), leaves 10,000 (< opp-2's ~49,940 -> WAIT_FOR_CAPITAL)
    const fitted = sortAndFitOpportunities(scored, 60_000);

    const byId = new Map(fitted.map((f) => [f.tradeUuid, f]));
    assert.equal(byId.get("opp-1")?.fitsAvailableCash, true);
    assert.equal(byId.get("opp-1")?.cashStatus, "READY");

    assert.equal(byId.get("opp-2")?.fitsAvailableCash, false);
    assert.equal(byId.get("opp-2")?.cashStatus, "WAIT_FOR_CAPITAL");

    assert.equal(byId.get("opp-3")?.fitsAvailableCash, false);
    assert.equal(byId.get("opp-3")?.cashStatus, "CAP_BLOCKED");
  });
});

describe("buildDailyActions", () => {
  it("detects MISSING_CMP, SELL_AT_TARGET, GTT_READY, and REVIEW_DUE", () => {
    const todayIso = "2026-12-02";

    const openTrades: OpenTrade[] = [
      makeOpenTrade({
        tradeUuid: "ot-missing-cmp",
        ticker: "MISSING1",
        cmp: null,
        lastReviewDate: "2026-12-01",
      }),
      makeOpenTrade({
        tradeUuid: "ot-sell-target",
        ticker: "TARGET1",
        targetPrice: 1200,
        cmp: 1210,
        lastReviewDate: "2026-12-01",
      }),
      makeOpenTrade({
        tradeUuid: "ot-gtt-ready",
        ticker: "GTT1",
        targetPrice: 1000,
        cmp: 750, // >= 700 (within 30% of target)
        gttSellStatus: "NONE",
        lastReviewDate: "2026-12-01",
      }),
      makeOpenTrade({
        tradeUuid: "ot-review-due",
        ticker: "REVIEW1",
        targetPrice: 1000,
        cmp: 500,
        lastReviewDate: "2026-11-20", // > 7 days ago
      }),
    ];

    const opportunities: Opportunity[] = [
      makeOpportunity({
        tradeUuid: "opp-missing-cmp",
        ticker: "OPPMISS",
        cmp: 0,
        lastReviewDate: "2026-12-01",
      }),
      makeOpportunity({
        tradeUuid: "opp-gtt-ready",
        ticker: "OPPGTT",
        cmp: 100.5,
        limitPrice: 100, // ~0.4975% to trigger <= 1.0%
        lastReviewDate: "2026-12-01",
      }),
      makeOpportunity({
        tradeUuid: "opp-ltp-ready",
        ticker: "OPPLTP",
        cmp: 98,
        limitPrice: 100, // EXECUTE_AT_LTP
        lastReviewDate: null, // also REVIEW_DUE
      }),
    ];

    const actions = buildDailyActions({
      openTrades,
      opportunities,
      config: BASE_CONFIG,
      todayIso,
    });

    const keys = new Set(actions.map((a) => `${a.kind}:${a.tradeUuid}`));
    assert.ok(keys.has("MISSING_CMP:ot-missing-cmp"));
    assert.ok(keys.has("SELL_AT_TARGET:ot-sell-target"));
    assert.ok(keys.has("GTT_READY:ot-gtt-ready"));
    assert.ok(keys.has("REVIEW_DUE:ot-review-due"));
    assert.ok(keys.has("MISSING_CMP:opp-missing-cmp"));
    assert.ok(keys.has("GTT_READY:opp-gtt-ready"));
    assert.ok(keys.has("GTT_READY:opp-ltp-ready"));
    assert.ok(keys.has("REVIEW_DUE:opp-ltp-ready"));
  });
});
