import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { IndianJournalRepository } from "../sqlite-repository";
import {
  applyMasterJsonToRepository,
  MASTER_APP_IDENTIFIER,
  MASTER_SCHEMA_VERSION,
  serializeJournalToMasterJson,
} from "../drive-master-schema";
import { ClosedTrade, OpenTrade, Opportunity } from "../types";

describe("drive-master-schema", () => {
  it("round-trips non-FIFO lots, tombstones, closed trades, accounts, admin config, and stock_notes", () => {
    const sourceRepo = new IndianJournalRepository(":memory:");

    try {
      // 1. Customize accounts & admin config
      sourceRepo.upsertAccount({
        id: "KITE_SELF",
        name: "Self Kite",
        broker: "KITE",
        capitalBaseInr: 1_500_000,
        availableCashInr: 420_000,
        isActive: true,
      });
      sourceRepo.upsertAccount({
        id: "DHAN_FATHER",
        name: "Father Dhan",
        broker: "DHAN",
        capitalBaseInr: 800_000,
        availableCashInr: 310_000,
        isActive: false,
      });

      sourceRepo.updateAdminConfig({
        capitalAllocationMode: "PER_ACCOUNT",
        brokerExecutionMode: "KITE_OAUTH",
        riskManagementEnabled: false,
        cScrMinTriggerPct: 0.25,
        customActionFilters: ["Hold", "Custom Watch"],
        strategyListMatrix: { VCP: ["F40", "E40"] },
      });

      // 2. Multiple non-FIFO open lots for the same ticker (RELIANCE lot A & lot B)
      const relianceLotA: OpenTrade = {
        tradeUuid: "open_rel_lot_a",
        accountId: "KITE_SELF",
        ticker: "RELIANCE",
        companyName: "Reliance Industries Ltd",
        listUniverse: "F40",
        marketCapTier: "LARGE",
        abcdStage: "B",
        strategy: "VCP",
        buyDate: "2026-01-10",
        buyPrice: 1250,
        qty: 20,
        remainingQty: 20,
        targetPrice: 1450,
        cmp: 1320,
        todayPct: 1.2,
        athPrice: 1608,
        gttSellStatus: "PLACED",
        gttSellPrice: 1450,
        actionFilter: "Hold",
        lastReviewDate: "2026-01-20",
        source: "MANUAL",
        createdAt: "2026-01-10T09:15:00.000Z",
        updatedAt: "2026-01-20T10:00:00.000Z",
        deletedAt: null,
      };

      const relianceLotB: OpenTrade = {
        ...relianceLotA,
        tradeUuid: "open_rel_lot_b",
        buyDate: "2026-01-18",
        buyPrice: 1295,
        qty: 15,
        remainingQty: 15,
        strategy: "ATH_BO",
        createdAt: "2026-01-18T09:30:00.000Z",
        updatedAt: "2026-01-21T10:00:00.000Z",
      };

      // 3. Soft-deleted open trade tombstone
      const deletedOpenTrade: OpenTrade = {
        ...relianceLotA,
        tradeUuid: "open_tcs_deleted",
        ticker: "TCS",
        companyName: "Tata Consultancy Services",
        deletedAt: "2026-01-22T11:00:00.000Z",
      };

      sourceRepo.upsertOpenTrade(relianceLotA);
      sourceRepo.upsertOpenTrade(relianceLotB);
      sourceRepo.upsertOpenTrade(deletedOpenTrade);

      // 4. Active + soft-deleted opportunities
      const activeOpp: Opportunity = {
        tradeUuid: "opp_trent_1",
        accountId: "KITE_SELF",
        ticker: "TRENT",
        companyName: "Trent Ltd",
        listUniverse: "E40",
        marketCapTier: "LARGE",
        marketCapRank: 45,
        abcdStage: "C",
        strategy: "VCP",
        limitPrice: 6800,
        targetPrice: 7800,
        cmp: 6900,
        todayPct: 0.8,
        athPrice: 8345,
        athDate: "2025-10-14",
        userConviction: 9,
        actionFilter: "GTT Ready",
        lastReviewDate: "2026-01-20",
        source: "TV_EXTENSION",
        gttStatus: "PLANNED",
        analysisNotes: "Stage 2 base contraction",
        createdAt: "2026-01-15T08:00:00.000Z",
        updatedAt: "2026-01-20T08:00:00.000Z",
        deletedAt: null,
      };

      const deletedOpp: Opportunity = {
        ...activeOpp,
        tradeUuid: "opp_infy_deleted",
        ticker: "INFY",
        companyName: "Infosys Ltd",
        deletedAt: "2026-01-23T09:00:00.000Z",
      };

      sourceRepo.upsertOpportunity(activeOpp);
      sourceRepo.upsertOpportunity(deletedOpp);

      // 5. Closed trade
      const closedLot: ClosedTrade = {
        tradeUuid: "closed_rel_lot_0",
        parentTradeUuid: "open_rel_lot_0",
        accountId: "KITE_SELF",
        ticker: "RELIANCE",
        strategy: "VCP",
        listUniverse: "F40",
        buyDate: "2025-12-01",
        buyPrice: 1200,
        sellDate: "2026-01-05",
        sellPrice: 1320,
        qty: 10,
        status: "FULLY_BOOKED",
        realizedPnlInr: 1200,
        realizedPct: 10,
        annualizedPct: 104.29,
        fyMonth: "FY26_Jan",
        cmpAtView: 1320,
        createdAt: "2026-01-05T15:30:00.000Z",
        deletedAt: null,
      };
      sourceRepo.insertClosedTrade(closedLot);

      // 6. Stock notes for NSE:RELIANCE
      sourceRepo.addJournalNote({
        ticker: "RELIANCE",
        tradeUuid: "open_rel_lot_a",
        accountId: "KITE_SELF",
        noteType: "THESIS",
        content: "Breakout above 1250 weekly pivot with volume",
        author: "USER",
        createdAt: "2026-01-10T09:20:00.000Z",
      });

      // Serialize -> Master JSON
      const master = serializeJournalToMasterJson(sourceRepo, {
        clientDeviceId: "test_device_win",
        linkedSheetId: "sheet_123",
        syncState: {
          sheet_head_revision: "rev_1",
          sheet_last_sync_timestamp: 1737500000000,
          last_synced_hash: "abc123",
        },
      });

      assert.equal(master.schema_version, MASTER_SCHEMA_VERSION);
      assert.equal(master.app_identifier, MASTER_APP_IDENTIFIER);
      assert.equal(master.client_device_id, "test_device_win");
      assert.equal(master.linked_sheet_id, "sheet_123");
      assert.ok(master.trades["open_rel_lot_a"]);
      assert.ok(master.trades["open_rel_lot_b"]);
      assert.ok(master.trades["closed_rel_lot_0"]);
      assert.equal(
        master.trades["open_tcs_deleted"].deleted_at,
        "2026-01-22T11:00:00.000Z",
      );
      assert.equal(
        master.opportunities["opp_infy_deleted"].deleted_at,
        "2026-01-23T09:00:00.000Z",
      );
      assert.equal(master.stock_notes["NSE:RELIANCE"]?.length, 1);

      // Apply to a fresh in-memory SQLite DB
      const targetRepo = new IndianJournalRepository(":memory:");
      try {
        const applySummary = applyMasterJsonToRepository(targetRepo, master);
        assert.equal(applySummary.accountsApplied, 4);
        assert.equal(applySummary.opportunitiesApplied, 2);
        assert.equal(applySummary.openTradesApplied, 3);
        assert.equal(applySummary.closedTradesApplied, 1);
        assert.equal(applySummary.notesApplied, 1);
        assert.equal(applySummary.tombstonesPreserved, 2);

        // Verify non-FIFO lots remain separate
        const activeOpenTrades = targetRepo.listOpenTrades({
          includeDeleted: false,
        });
        assert.equal(activeOpenTrades.length, 2);
        const lotA = activeOpenTrades.find(
          (t) => t.tradeUuid === "open_rel_lot_a",
        );
        const lotB = activeOpenTrades.find(
          (t) => t.tradeUuid === "open_rel_lot_b",
        );
        assert.ok(lotA);
        assert.ok(lotB);
        assert.equal(lotA.buyPrice, 1250);
        assert.equal(lotB.buyPrice, 1295);

        // Verify tombstones preserved when querying includeDeleted: true
        const allOpenTrades = targetRepo.listOpenTrades({
          includeDeleted: true,
        });
        assert.equal(allOpenTrades.length, 3);
        const tcsDeleted = allOpenTrades.find(
          (t) => t.tradeUuid === "open_tcs_deleted",
        );
        assert.equal(tcsDeleted?.deletedAt, "2026-01-22T11:00:00.000Z");

        const activeOpps = targetRepo.listOpportunities({
          includeDeleted: false,
        });
        assert.equal(activeOpps.length, 1);
        const allOpps = targetRepo.listOpportunities({ includeDeleted: true });
        assert.equal(allOpps.length, 2);
        const infyDeleted = allOpps.find(
          (o) => o.tradeUuid === "opp_infy_deleted",
        );
        assert.equal(infyDeleted?.deletedAt, "2026-01-23T09:00:00.000Z");

        // Verify closed trades, accounts, admin config, and stock notes
        const closedTrades = targetRepo.listClosedTrades({
          includeDeleted: true,
        });
        assert.equal(closedTrades.length, 1);
        assert.equal(closedTrades[0].realizedPnlInr, 1200);

        const accounts = targetRepo.getAccounts(true);
        const selfKite = accounts.find((a) => a.id === "KITE_SELF");
        const dhanFather = accounts.find((a) => a.id === "DHAN_FATHER");
        assert.equal(selfKite?.capitalBaseInr, 1_500_000);
        assert.equal(dhanFather?.isActive, false);

        const config = targetRepo.getAdminConfig();
        assert.equal(config.capitalAllocationMode, "PER_ACCOUNT");
        assert.equal(config.brokerExecutionMode, "KITE_OAUTH");
        assert.equal(config.riskManagementEnabled, false);
        assert.deepEqual(config.strategyListMatrix, { VCP: ["F40", "E40"] });

        const notes = targetRepo.listJournalNotes({ ticker: "RELIANCE" });
        assert.equal(notes.length, 1);
        assert.equal(
          notes[0].content,
          "Breakout above 1250 weekly pivot with volume",
        );

        // Verify idempotency on second apply
        const secondApply = applyMasterJsonToRepository(targetRepo, master);
        assert.equal(secondApply.notesApplied, 0);
        assert.equal(
          targetRepo.listClosedTrades({ includeDeleted: true }).length,
          1,
        );
        assert.equal(targetRepo.listJournalNotes({ ticker: "RELIANCE" }).length, 1);
      } finally {
        targetRepo.close();
      }
    } finally {
      sourceRepo.close();
    }
  });
});
