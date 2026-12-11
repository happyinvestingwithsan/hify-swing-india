import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBoundedSheetBatchUpdate,
  buildHeaderMappedSheetRows,
  DRIVE_FOLDER_NAME,
  DRIVE_MASTER_FILENAME,
  DriveSyncClient,
  GOOGLE_OAUTH_SCOPES,
  parseHeaderMappedSheetEdits,
  reconcileMasterJsonLww,
  SYNC_DEBOUNCE_MS,
} from "../drive-sync";
import {
  MASTER_APP_IDENTIFIER,
  MASTER_SCHEMA_VERSION,
  MasterJournalV1,
  MasterTradeRecord,
} from "../drive-master-schema";
import { computeJournalAnalytics } from "../../workers/journal_analytics.worker";

function createBaseMaster(overrides?: Partial<MasterJournalV1>): MasterJournalV1 {
  return {
    schema_version: MASTER_SCHEMA_VERSION,
    app_identifier: MASTER_APP_IDENTIFIER,
    last_modified: "2026-02-01T10:00:00.000Z",
    client_device_id: "device_local",
    linked_sheet_id: "sheet_123",
    user_settings: {
      default_account_id: "KITE_SELF",
      base_currency: "INR",
      sync_frequency_seconds: 30,
      admin_config: {
        marketCapLimits: {
          LARGE: 10,
          MID: 7,
          SMALL: 5,
          MICRO: 3,
        },
        marketCapRankCutoffs: {
          LARGE: 100,
          MID: 250,
          SMALL: 500,
        },
        capitalAllocationMode: "CONSOLIDATED",
        brokerExecutionMode: "PAYLOAD_CSV",
        riskManagementEnabled: true,
        customActionFilters: ["Hold"],
        cScrMinTriggerPct: 0.2,
        strategyListMatrix: { VCP: ["F40", "E40"] },
        updatedAt: "2026-02-01T10:00:00.000Z",
      },
    },
    accounts: {
      KITE_SELF: {
        id: "KITE_SELF",
        name: "Self Kite",
        broker: "KITE",
        capital_base_inr: 1_000_000,
        available_cash_inr: 500_000,
        is_active: true,
        updated_at: "2026-02-01T10:00:00.000Z",
        deleted_at: null,
        version_clock: 1,
      },
    },
    trades: {},
    opportunities: {},
    stock_notes: {},
    sync_state: {
      sheet_head_revision: null,
      sheet_last_sync_timestamp: null,
      last_synced_hash: null,
    },
    ...overrides,
  };
}

function makeOpenTradeRecord(
  uuid: string,
  symbol: string,
  updatedAt: string,
  deletedAt: string | null = null,
  versionClock = 1
): MasterTradeRecord {
  return {
    id: uuid,
    trade_uuid: uuid,
    account_id: "KITE_SELF",
    symbol,
    exchange: "NSE",
    asset_class: "EQUITY",
    direction: "LONG",
    lot_kind: "OPEN",
    status: "OPEN",
    created_at: "2026-01-10T09:15:00.000Z",
    updated_at: updatedAt,
    deleted_at: deletedAt,
    version_clock: versionClock,
    open_trade: {
      tradeUuid: uuid,
      accountId: "KITE_SELF",
      ticker: symbol,
      companyName: `${symbol} Ltd`,
      listUniverse: "F40",
      marketCapTier: "LARGE",
      abcdStage: "B",
      strategy: "VCP",
      buyDate: "2026-01-10",
      buyPrice: 1000,
      qty: 10,
      remainingQty: 10,
      targetPrice: 1200,
      cmp: 1100,
      todayPct: 1.5,
      athPrice: 1300,
      gttSellStatus: "PLACED",
      gttSellPrice: 1200,
      actionFilter: "Hold",
      lastReviewDate: "2026-02-01",
      source: "MANUAL",
      createdAt: "2026-01-10T09:15:00.000Z",
      updatedAt,
      deletedAt,
    },
  };
}

function makeClosedTradeRecord(
  uuid: string,
  symbol: string,
  sellDate: string,
  realizedPnlInr: number,
  buyPrice = 1000,
  qty = 10,
  deletedAt: string | null = null
): MasterTradeRecord {
  const sellPrice = buyPrice + realizedPnlInr / qty;
  const realizedPct = ((sellPrice - buyPrice) / buyPrice) * 100;
  return {
    id: uuid,
    trade_uuid: uuid,
    account_id: "KITE_SELF",
    symbol,
    exchange: "NSE",
    asset_class: "EQUITY",
    direction: "LONG",
    lot_kind: "CLOSED",
    status: "FULLY_BOOKED",
    created_at: `${sellDate}T15:30:00.000Z`,
    updated_at: `${sellDate}T15:30:00.000Z`,
    deleted_at: deletedAt,
    version_clock: 1,
    closed_trade: {
      tradeUuid: uuid,
      parentTradeUuid: `parent_${uuid}`,
      accountId: "KITE_SELF",
      ticker: symbol,
      strategy: "VCP",
      listUniverse: "F40",
      buyDate: "2026-01-01",
      buyPrice,
      sellDate,
      sellPrice,
      qty,
      status: "FULLY_BOOKED",
      realizedPnlInr,
      realizedPct,
      annualizedPct: 24,
      fyMonth: "FY26-Jan",
      cmpAtView: sellPrice,
      createdAt: `${sellDate}T15:30:00.000Z`,
      deletedAt,
    },
  };
}

describe("drive-sync", () => {
  it("exports sovereign Drive & Sheets constants and minimal OAuth scopes", () => {
    assert.deepEqual(GOOGLE_OAUTH_SCOPES, [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/spreadsheets",
    ]);
    assert.equal(DRIVE_MASTER_FILENAME, "hify_trading_journal_master_v1.json");
    assert.equal(DRIVE_FOLDER_NAME, "HIFY Nexus");
    assert.equal(SYNC_DEBOUNCE_MS, 2500);
  });

  it("reconcileMasterJsonLww picks newer updated_at, uses version_clock tie-breaker, and preserves newer deleted_at tombstones", () => {
    const local = createBaseMaster({
      trades: {
        // Remote has newer updated_at
        t_remote_newer: makeOpenTradeRecord(
          "t_remote_newer",
          "RELIANCE",
          "2026-02-01T10:00:00.000Z"
        ),
        // Local has newer updated_at
        t_local_newer: makeOpenTradeRecord(
          "t_local_newer",
          "TCS",
          "2026-02-03T10:00:00.000Z"
        ),
        // Remote has newer deletion tombstone
        t_deleted_remote: makeOpenTradeRecord(
          "t_deleted_remote",
          "INFY",
          "2026-02-01T10:00:00.000Z",
          null
        ),
        // Same timestamp, remote has higher version_clock
        t_tie_clock: makeOpenTradeRecord(
          "t_tie_clock",
          "TRENT",
          "2026-02-02T10:00:00.000Z",
          null,
          1
        ),
      },
      stock_notes: {
        "NSE:RELIANCE": [
          {
            id: "sn_1",
            ticker: "RELIANCE",
            trade_uuid: "t_remote_newer",
            account_id: "KITE_SELF",
            note_type: "THESIS",
            content: "Old local note",
            author: "Trader",
            created_at: "2026-01-10T09:00:00.000Z",
            updated_at: "2026-01-10T09:00:00.000Z",
            deleted_at: null,
            version_clock: 1,
          },
        ],
      },
    });

    const remoteTradeNewer = makeOpenTradeRecord(
      "t_remote_newer",
      "RELIANCE",
      "2026-02-04T12:00:00.000Z"
    );
    remoteTradeNewer.open_trade!.cmp = 1225;

    const remoteClockWinner = makeOpenTradeRecord(
      "t_tie_clock",
      "TRENT",
      "2026-02-02T10:00:00.000Z",
      null,
      3
    );
    remoteClockWinner.open_trade!.cmp = 7500;

    const remote = createBaseMaster({
      last_modified: "2026-02-05T08:00:00.000Z",
      accounts: {
        KITE_SELF: {
          id: "KITE_SELF",
          name: "Self Kite",
          broker: "KITE",
          capital_base_inr: 1_500_000,
          available_cash_inr: 650_000,
          is_active: true,
          updated_at: "2026-02-04T12:00:00.000Z",
          deleted_at: null,
          version_clock: 2,
        },
      },
      trades: {
        t_remote_newer: remoteTradeNewer,
        t_local_newer: makeOpenTradeRecord(
          "t_local_newer",
          "TCS",
          "2026-02-01T10:00:00.000Z"
        ),
        t_deleted_remote: makeOpenTradeRecord(
          "t_deleted_remote",
          "INFY",
          "2026-02-01T10:00:00.000Z",
          "2026-02-05T09:00:00.000Z"
        ),
        t_tie_clock: remoteClockWinner,
      },
      stock_notes: {
        "NSE:RELIANCE": [
          {
            id: "sn_1",
            ticker: "RELIANCE",
            trade_uuid: "t_remote_newer",
            account_id: "KITE_SELF",
            note_type: "THESIS",
            content: "Updated remote thesis",
            author: "Trader",
            created_at: "2026-01-10T09:00:00.000Z",
            updated_at: "2026-02-04T10:00:00.000Z",
            deleted_at: null,
            version_clock: 2,
          },
        ],
      },
    });

    const merged = reconcileMasterJsonLww(local, remote);

    assert.equal(merged.accounts.KITE_SELF.capital_base_inr, 1_500_000);
    assert.equal(merged.trades.t_remote_newer.open_trade?.cmp, 1225);
    assert.equal(merged.trades.t_local_newer.updated_at, "2026-02-03T10:00:00.000Z");
    assert.equal(merged.trades.t_deleted_remote.deleted_at, "2026-02-05T09:00:00.000Z");
    assert.equal(merged.trades.t_tie_clock.open_trade?.cmp, 7500);
    assert.equal(merged.stock_notes["NSE:RELIANCE"][0].content, "Updated remote thesis");
  });

  it("buildBoundedSheetBatchUpdate targets strictly Trades Log!A2:P{n+1} (16 cols) and _HIFY_SYSTEM_METADATA!A2:D{n+1}", () => {
    const master = createBaseMaster({
      trades: {
        t_1: makeOpenTradeRecord("t_1", "RELIANCE", "2026-02-01T10:00:00.000Z"),
        t_2: makeClosedTradeRecord("t_2", "TRENT", "2026-02-02", 5000),
        t_deleted: makeOpenTradeRecord(
          "t_deleted",
          "WIPRO",
          "2026-02-03T10:00:00.000Z",
          "2026-02-03T11:00:00.000Z"
        ),
      },
    });

    const batch = buildBoundedSheetBatchUpdate("sheet_xyz", master);

    assert.equal(batch.spreadsheetId, "sheet_xyz");
    assert.equal(batch.data.length, 2);

    const tradesRange = batch.data[0];
    const metaRange = batch.data[1];

    // 2 active trades (deleted trade excluded) -> rows 2..3
    assert.equal(tradesRange.range, "Trades Log!A2:P3");
    assert.equal(tradesRange.values.length, 2);
    for (const row of tradesRange.values) {
      assert.equal(row.length, 16, "Must project strictly 16 columns (A:P)");
    }
    assert.ok(!tradesRange.range.includes("Q"));
    assert.ok(!tradesRange.range.includes("Z"));

    assert.equal(metaRange.range, "_HIFY_SYSTEM_METADATA!A2:D3");
    assert.equal(metaRange.values.length, 2);
    for (const row of metaRange.values) {
      assert.equal(row.length, 4);
    }
    assert.equal(metaRange.values[0][0], 2);
    assert.equal(metaRange.values[0][1], "t_1");
    assert.equal(typeof metaRange.values[0][2], "string");
  });

  it("DriveSyncClient short-circuits checkRemoteModified, retries pushSheetBatchUpdate, and debounces sync", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async (input) => {
      calls += 1;
      const url = String(input);

      if (url.includes("/drive/v3/files/")) {
        return new Response(
          JSON.stringify({
            id: "file_1",
            modifiedTime: "2026-02-01T10:00:00.000Z",
            version: "7",
            md5Checksum: "abc123",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (calls === 2) {
        return new Response("Rate limit", { status: 429 });
      }

      return new Response(
        JSON.stringify({
          responses: [{}, {}],
          totalUpdatedRows: 2,
          totalUpdatedCells: 20,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const client = new DriveSyncClient(async () => "test_oauth_token", {
      fetchImpl: mockFetch,
      maxRetries: 2,
      baseBackoffMs: 5,
    });

    const unchanged = await client.checkRemoteModified(
      "file_1",
      Date.parse("2026-02-01T10:00:00.000Z")
    );
    assert.equal(unchanged.modified, false);

    const master = createBaseMaster({
      trades: {
        t_1: makeOpenTradeRecord("t_1", "RELIANCE", "2026-02-01T10:00:00.000Z"),
      },
    });
    const pushResult = await client.pushSheetBatchUpdate("sheet_123", master);
    assert.equal(pushResult.updatedRanges, 2);
    assert.equal(pushResult.totalUpdatedRows, 2);

    // Debounce coalescing
    let syncExecutions = 0;
    void client.scheduleDebouncedSync(async () => {
      syncExecutions += 1;
    }, 20);
    await client.scheduleDebouncedSync(async () => {
      syncExecutions += 1;
    }, 20);
    assert.equal(syncExecutions, 1);
  });

  it("computeJournalAnalytics calculates equity curve, win rate, max drawdown %, and annualized return %", () => {
    const trades: MasterTradeRecord[] = [
      makeClosedTradeRecord("c_1", "RELIANCE", "2026-01-15", 10_000, 1000, 100),
      makeClosedTradeRecord("c_2", "TCS", "2026-01-30", -15_000, 1000, 100),
      makeClosedTradeRecord("c_3", "TRENT", "2026-02-15", 25_000, 1000, 100),
      makeClosedTradeRecord(
        "c_deleted",
        "INFY",
        "2026-02-20",
        -50_000,
        1000,
        100,
        "2026-02-21T10:00:00.000Z"
      ),
    ];

    const analytics = computeJournalAnalytics(trades, 100_000);

    assert.equal(analytics.closedTradeCount, 3);
    assert.equal(analytics.winningTrades, 2);
    assert.equal(analytics.losingTrades, 1);
    assert.equal(analytics.totalRealizedPnlInr, 20_000);
    assert.equal(analytics.winRatePct, 66.67);
    // Peak equity: 100k + 10k = 110k; Trough: 110k - 15k = 95k -> 15k / 110k = 13.64%
    assert.equal(analytics.maxDrawdownPct, 13.64);
    assert.equal(analytics.equityCurve.length, 3);
    assert.equal(analytics.equityCurve[2].cumulativePnlInr, 20_000);
    assert.ok(analytics.annualizedReturnPct > 0);
  });

  it("buildHeaderMappedSheetRows and parseHeaderMappedSheetEdits adapt to reordered/renamed template columns", () => {
    const templateHeaders = [
      "Stock",
      "Target Alloc %",
      "My Custom Formula",
      "Planned Qty",
      "Target Price",
    ];
    const records = [
      {
        ticker: "RELIANCE",
        target_alloc_pct: 2.5,
        planned_qty: 20,
        target_price: 1500,
      },
    ];

    const mapped = buildHeaderMappedSheetRows(templateHeaders, records);
    assert.deepEqual(mapped.rows, [["RELIANCE", 2.5, null, 20, 1500]]);

    const parsed = parseHeaderMappedSheetEdits(templateHeaders, [
      ["RELIANCE", 3.0, "=B2*100", 24, 1550],
    ]);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].ticker, "RELIANCE");
    assert.equal(parsed[0].target_alloc_pct, 3.0);
    assert.equal(parsed[0].target_price, 1550);
  });
});
