import crypto from "node:crypto";
import {
  BrokerHoldingsRow,
  BrokerTradebookRow,
  parseBrokerCsv,
} from "./broker-bridge";
import {
  compareHifyVsFifo,
  computeFifoFromExecutions,
  DualMethodTickerComparison,
  exportCaTaxCsv,
  FifoLedgerResult,
} from "./fifo-tax-engine";
import { buildTickerConsolidatedView, closeOpenTradeLot } from "./journal-engine";
import { IndianJournalRepository } from "./sqlite-repository";
import {
  AccountId,
  BrokerType,
  CreateBrokerExecutionInput,
  OpenTrade,
} from "./types";

export interface AggregatedSameDayExecution {
  groupKey: string;
  accountId: AccountId;
  broker: BrokerType;
  ticker: string;
  side: "BUY" | "SELL";
  tradeDate: string;
  totalQty: number;
  weightedAvgPrice: number;
  fillCount: number;
  rawFills: BrokerTradebookRow[];
}

export interface SplitLotSpec {
  qty: number;
  strategy: string;
  targetPrice: number | null;
  notes?: string;
}

export interface CorporateActionFlag {
  ticker: string;
  brokerQty: number;
  dbQty: number;
  brokerAvgPrice: number;
  dbAvgPrice: number;
  qtyRatio: number;
  priceRatio: number;
  reason: string;
}

export type ReconcileQueueKind =
  | "NEW_BUY"
  | "NEW_SELL"
  | "MISSING_BUY_OR_TRANSFER"
  | "MISSING_SELL_OR_CLOSED"
  | "CORPORATE_ACTION_GUARD";

export interface ReconcileQueueItem {
  id: string;
  kind: ReconcileQueueKind;
  accountId: AccountId;
  broker: BrokerType;
  ticker: string;
  tradeDate: string;
  qty: number;
  price: number;
  fillCount: number;
  rawFills: BrokerTradebookRow[];
  candidateOpenLots: Array<{
    tradeUuid: string;
    buyDate: string;
    buyPrice: number;
    remainingQty: number;
    strategy: string;
    targetPrice: number | null;
  }>;
  brokerQty?: number;
  dbQty?: number;
  brokerAvgPrice?: number;
  dbAvgPrice?: number;
  corporateAction?: CorporateActionFlag;
  suggestedAction: string;
}

export interface ReconcilePreviewResult {
  accountId: AccountId;
  broker: BrokerType;
  journalCutoffDate: string | null;
  preCutoffExecutionCount: number;
  preCutoffExecutions: CreateBrokerExecutionInput[];
  queue: ReconcileQueueItem[];
  matchedHoldingsCount: number;
  dualComparison: DualMethodTickerComparison[];
  fifoSummary: {
    totalOpenCostInr: number;
    totalRealizedPnlInr: number;
    stcgPnlInr: number;
    ltcgPnlInr: number;
  };
}

export interface ApprovedBuyAction {
  kind: "NEW_BUY";
  accountId: AccountId;
  broker: BrokerType;
  ticker: string;
  tradeDate: string;
  weightedAvgPrice: number;
  rawFills: BrokerTradebookRow[];
  splits?: SplitLotSpec[];
  strategy?: string;
  targetPrice?: number | null;
  isTransfer?: boolean;
  isDiscrepant?: boolean;
}

export interface ApprovedSellAction {
  kind: "NEW_SELL";
  accountId: AccountId;
  broker: BrokerType;
  ticker: string;
  tradeDate: string;
  sellPrice: number;
  rawFills: BrokerTradebookRow[];
  allocations: Array<{
    parentTradeUuid: string;
    qtyToClose: number;
  }>;
  isTransfer?: boolean;
  isDiscrepant?: boolean;
}

export interface ApprovedTransferAction {
  kind: "MARK_TRANSFER";
  accountId: AccountId;
  broker: BrokerType;
  ticker: string;
  tradeDate: string;
  qty: number;
  price: number;
  strategy?: string;
}

export type ApprovedReconcileAction =
  | ApprovedBuyAction
  | ApprovedSellAction
  | ApprovedTransferAction;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Groups raw Tradebook fills by `(accountId, ticker, tradeDate, side)` and computes
 * weighted-average price and total quantity for same-day executions.
 */
export function aggregateSameDayExecutions(
  rows: BrokerTradebookRow[],
  accountId: AccountId,
): AggregatedSameDayExecution[] {
  const groups = new Map<string, BrokerTradebookRow[]>();

  for (const row of rows) {
    const key = `${accountId}::${row.ticker}::${row.tradeDate}::${row.side}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const aggregated: AggregatedSameDayExecution[] = [];
  for (const [groupKey, fills] of groups.entries()) {
    const totalQty = round2(fills.reduce((sum, f) => sum + f.qty, 0));
    const totalVal = fills.reduce((sum, f) => sum + f.qty * f.price, 0);
    const weightedAvgPrice = totalQty > 0 ? round2(totalVal / totalQty) : 0;

    aggregated.push({
      groupKey,
      accountId,
      broker: fills[0].broker,
      ticker: fills[0].ticker,
      side: fills[0].side,
      tradeDate: fills[0].tradeDate,
      totalQty,
      weightedAvgPrice,
      fillCount: fills.length,
      rawFills: fills,
    });
  }

  return aggregated.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
}

/**
 * Validates split-lot quantities against a day's aggregated buy total.
 */
export function validateSplitLots(
  totalQty: number,
  splits: SplitLotSpec[],
): void {
  if (splits.length === 0) {
    throw new Error("At least one split lot is required.");
  }
  const sumQty = round2(splits.reduce((sum, s) => sum + s.qty, 0));
  if (Math.abs(sumQty - round2(totalQty)) > 1e-4) {
    throw new Error(
      `Split quantities (${sumQty}) must equal total day quantity (${totalQty}).`,
    );
  }
  for (const s of splits) {
    if (!Number.isFinite(s.qty) || s.qty <= 0) {
      throw new Error("Each split lot qty must be > 0.");
    }
  }
}

/**
 * Flags likely stock splits or bonus issues so they are not misread as missing trades.
 */
export function detectCorporateActionAnomaly(
  ticker: string,
  brokerQty: number,
  dbQty: number,
  brokerAvgPrice: number,
  dbAvgPrice: number,
): CorporateActionFlag | null {
  if (brokerQty <= 0 || dbQty <= 0 || brokerAvgPrice <= 0 || dbAvgPrice <= 0) {
    return null;
  }

  const qtyRatio = brokerQty / dbQty;
  const priceRatio = brokerAvgPrice / dbAvgPrice;
  const brokerValue = brokerQty * brokerAvgPrice;
  const dbValue = dbQty * dbAvgPrice;
  const valueDiffPct = Math.abs(brokerValue - dbValue) / dbValue;

  if (qtyRatio >= 1.9 && priceRatio <= 0.55 && valueDiffPct <= 0.15) {
    return {
      ticker,
      brokerQty,
      dbQty,
      brokerAvgPrice,
      dbAvgPrice,
      qtyRatio: round2(qtyRatio),
      priceRatio: round2(priceRatio),
      reason: `Possible split/bonus (${round2(qtyRatio)}x qty, ${round2(priceRatio)}x avg price, cost value within ${(valueDiffPct * 100).toFixed(1)}%).`,
    };
  }

  return null;
}

/**
 * Builds an interactive Review & Approve Queue comparing Kite/Broker Tradebook + Holdings
 * against SQLite without mutating the database.
 */
export function buildReconciliationQueue(
  repo: IndianJournalRepository,
  params: {
    accountId: AccountId;
    broker: BrokerType;
    tradebookCsv?: string;
    holdingsCsv?: string;
    journalCutoffDate?: string | null;
  },
): ReconcilePreviewResult {
  const { accountId, broker, tradebookCsv, holdingsCsv, journalCutoffDate } = params;
  const cutoff =
    journalCutoffDate && /^\d{4}-\d{2}-\d{2}$/.test(journalCutoffDate)
      ? journalCutoffDate
      : null;
  const existingExecs = repo.listBrokerExecutions({ accountId });
  const existingTradeIds = new Set(existingExecs.map((e) => e.tradeId));

  const openTrades = repo.listOpenTrades({ accountId, includeDeleted: false });
  const closedTrades = repo.listClosedTrades({ accountId, includeDeleted: false });
  const activeOpenLots = openTrades.filter((t) => t.remainingQty > 0);

  const queue: ReconcileQueueItem[] = [];
  const preCutoffExecutions: CreateBrokerExecutionInput[] = [];

  // 1. Tradebook CSV -> pre-cutoff FIFO ledger + post-cutoff BUYs/SELLs
  if (tradebookCsv && tradebookCsv.trim() !== "") {
    const allNewRows = parseBrokerCsv(tradebookCsv, broker, "TRADEBOOK").filter(
      (r) => !existingTradeIds.has(r.tradeId),
    );
    const parsedRows: BrokerTradebookRow[] = [];

    for (const row of allNewRows) {
      if (cutoff && row.tradeDate < cutoff) {
        preCutoffExecutions.push({
          accountId,
          broker,
          tradeId: row.tradeId,
          orderId: row.orderId,
          ticker: row.ticker,
          rawSymbol: row.rawSymbol,
          side: row.side,
          qty: row.qty,
          price: row.price,
          tradeDate: row.tradeDate,
          exchange: row.exchange,
          isTransfer: false,
          isDiscrepant: false,
          linkedTradeUuid: null,
        });
      } else {
        parsedRows.push(row);
      }
    }

    const aggregated = aggregateSameDayExecutions(parsedRows, accountId);

    for (const agg of aggregated) {
      const candidateLots = activeOpenLots
        .filter((l) => l.ticker === agg.ticker)
        .map((l) => ({
          tradeUuid: l.tradeUuid,
          buyDate: l.buyDate,
          buyPrice: l.buyPrice,
          remainingQty: l.remainingQty,
          strategy: l.strategy,
          targetPrice: l.targetPrice,
        }));

      if (agg.side === "BUY") {
        queue.push({
          id: `buy:${agg.groupKey}`,
          kind: "NEW_BUY",
          accountId,
          broker,
          ticker: agg.ticker,
          tradeDate: agg.tradeDate,
          qty: agg.totalQty,
          price: agg.weightedAvgPrice,
          fillCount: agg.fillCount,
          rawFills: agg.rawFills,
          candidateOpenLots: candidateLots,
          suggestedAction:
            agg.fillCount > 1
              ? `Add averaged lot (${agg.fillCount} fills) or Split for separate targets`
              : "Add Open Trade lot",
        });
      } else {
        queue.push({
          id: `sell:${agg.groupKey}`,
          kind: "NEW_SELL",
          accountId,
          broker,
          ticker: agg.ticker,
          tradeDate: agg.tradeDate,
          qty: agg.totalQty,
          price: agg.weightedAvgPrice,
          fillCount: agg.fillCount,
          rawFills: agg.rawFills,
          candidateOpenLots: candidateLots,
          suggestedAction:
            candidateLots.length > 1
              ? "Select which non-FIFO lot(s) this SELL closed"
              : "Close matching Open Trade lot",
        });
      }
    }
  }

  // 2. Holdings CSV vs SQLite Open Trades
  let matchedHoldingsCount = 0;
  if (holdingsCsv && holdingsCsv.trim() !== "") {
    const holdingsRows: BrokerHoldingsRow[] = parseBrokerCsv(
      holdingsCsv,
      broker,
      "HOLDINGS",
    );
    const consolidated = buildTickerConsolidatedView(
      activeOpenLots,
      repo.getAccounts(true),
      repo.getAdminConfig(),
    );
    const dbByTicker = new Map(consolidated.map((c) => [c.ticker, c]));
    const seenTickers = new Set<string>();

    for (const h of holdingsRows) {
      seenTickers.add(h.ticker);
      const dbRow = dbByTicker.get(h.ticker);
      const dbQty = dbRow?.totalQty ?? 0;
      const dbAvg = dbRow?.weightedAvgBuyPrice ?? 0;
      const delta = round2(h.qty - dbQty);

      if (Math.abs(delta) <= 1e-4) {
        matchedHoldingsCount += 1;
        continue;
      }

      const corpAction = detectCorporateActionAnomaly(
        h.ticker,
        h.qty,
        dbQty,
        h.avgPrice,
        dbAvg,
      );

      if (corpAction) {
        queue.push({
          id: `corp:${accountId}:${h.ticker}`,
          kind: "CORPORATE_ACTION_GUARD",
          accountId,
          broker,
          ticker: h.ticker,
          tradeDate: new Date().toISOString().slice(0, 10),
          qty: Math.abs(delta),
          price: h.avgPrice,
          fillCount: 0,
          rawFills: [],
          candidateOpenLots: [],
          brokerQty: h.qty,
          dbQty,
          brokerAvgPrice: h.avgPrice,
          dbAvgPrice: dbAvg,
          corporateAction: corpAction,
          suggestedAction: corpAction.reason,
        });
      } else if (delta > 0) {
        queue.push({
          id: `missing-buy:${accountId}:${h.ticker}`,
          kind: "MISSING_BUY_OR_TRANSFER",
          accountId,
          broker,
          ticker: h.ticker,
          tradeDate: new Date().toISOString().slice(0, 10),
          qty: delta,
          price: h.avgPrice,
          fillCount: 0,
          rawFills: [],
          candidateOpenLots: [],
          brokerQty: h.qty,
          dbQty,
          brokerAvgPrice: h.avgPrice,
          dbAvgPrice: dbAvg,
          suggestedAction: `Broker holds +${delta} qty vs DB. Mark as Transfer/Discrepant or Add Lot.`,
        });
      } else {
        queue.push({
          id: `missing-sell:${accountId}:${h.ticker}`,
          kind: "MISSING_SELL_OR_CLOSED",
          accountId,
          broker,
          ticker: h.ticker,
          tradeDate: new Date().toISOString().slice(0, 10),
          qty: Math.abs(delta),
          price: h.avgPrice,
          fillCount: 0,
          rawFills: [],
          candidateOpenLots: activeOpenLots
            .filter((l) => l.ticker === h.ticker)
            .map((l) => ({
              tradeUuid: l.tradeUuid,
              buyDate: l.buyDate,
              buyPrice: l.buyPrice,
              remainingQty: l.remainingQty,
              strategy: l.strategy,
              targetPrice: l.targetPrice,
            })),
          brokerQty: h.qty,
          dbQty,
          brokerAvgPrice: h.avgPrice,
          dbAvgPrice: dbAvg,
          suggestedAction: `DB has +${Math.abs(delta)} qty not in Broker Holdings. Close lot or mark Discrepant.`,
        });
      }
    }

    for (const [ticker, dbRow] of dbByTicker.entries()) {
      if (!seenTickers.has(ticker) && dbRow.totalQty > 0) {
        queue.push({
          id: `missing-sell:${accountId}:${ticker}`,
          kind: "MISSING_SELL_OR_CLOSED",
          accountId,
          broker,
          ticker,
          tradeDate: new Date().toISOString().slice(0, 10),
          qty: dbRow.totalQty,
          price: dbRow.weightedAvgBuyPrice,
          fillCount: 0,
          rawFills: [],
          candidateOpenLots: activeOpenLots
            .filter((l) => l.ticker === ticker)
            .map((l) => ({
              tradeUuid: l.tradeUuid,
              buyDate: l.buyDate,
              buyPrice: l.buyPrice,
              remainingQty: l.remainingQty,
              strategy: l.strategy,
              targetPrice: l.targetPrice,
            })),
          brokerQty: 0,
          dbQty: dbRow.totalQty,
          brokerAvgPrice: 0,
          dbAvgPrice: dbRow.weightedAvgBuyPrice,
          suggestedAction: `DB holds ${dbRow.totalQty} qty but 0 in Broker Holdings. Close or mark Discrepant.`,
        });
      }
    }
  }

  const fifoResult: FifoLedgerResult = computeFifoFromExecutions(existingExecs);
  const dualComparison = compareHifyVsFifo(openTrades, closedTrades, fifoResult);

  return {
    accountId,
    broker,
    journalCutoffDate: cutoff,
    preCutoffExecutionCount: preCutoffExecutions.length,
    preCutoffExecutions,
    queue,
    matchedHoldingsCount,
    dualComparison,
    fifoSummary: {
      totalOpenCostInr: fifoResult.totalOpenCostInr,
      totalRealizedPnlInr: fifoResult.totalRealizedPnlInr,
      stcgPnlInr: fifoResult.stcgPnlInr,
      ltcgPnlInr: fifoResult.ltcgPnlInr,
    },
  };
}

/**
 * Commits only explicitly user-approved reconciliation actions to SQLite
 * (recording raw executions in `broker_executions` and updating non-FIFO lots).
 */
export function applyApprovedReconciliationActions(
  repo: IndianJournalRepository,
  actions: ApprovedReconcileAction[],
): {
  executionsInserted: number;
  lotsCreated: number;
  lotsClosed: number;
} {
  let executionsInserted = 0;
  let lotsCreated = 0;
  let lotsClosed = 0;
  const now = new Date().toISOString();

  for (const action of actions) {
    if (action.kind === "NEW_BUY") {
      const totalQty = round2(
        action.rawFills.reduce((sum, f) => sum + f.qty, 0),
      );
      const splits: SplitLotSpec[] =
        action.splits && action.splits.length > 0
          ? action.splits
          : [
              {
                qty: totalQty,
                strategy: action.strategy || "SWING",
                targetPrice: action.targetPrice ?? null,
              },
            ];

      validateSplitLots(totalQty, splits);

      const createdUuids: string[] = [];
      for (const split of splits) {
        const uuid = crypto.randomUUID();
        repo.upsertOpenTrade({
          tradeUuid: uuid,
          accountId: action.accountId,
          ticker: action.ticker,
          companyName: action.ticker,
          listUniverse: "OTHER",
          marketCapTier: null,
          abcdStage: "NONE",
          strategy: split.strategy || "SWING",
          buyDate: action.tradeDate,
          buyPrice: action.weightedAvgPrice,
          qty: split.qty,
          remainingQty: split.qty,
          targetPrice: split.targetPrice,
          cmp: null,
          todayPct: null,
          athPrice: null,
          gttSellStatus: "NONE",
          gttSellPrice: null,
          actionFilter: "Hold",
          lastReviewDate: action.tradeDate,
          source: "MANUAL",
          isTransfer: Boolean(action.isTransfer),
          isDiscrepant: Boolean(action.isDiscrepant),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });
        createdUuids.push(uuid);
        lotsCreated += 1;
      }

      const execInputs: CreateBrokerExecutionInput[] = action.rawFills.map(
        (fill) => ({
          accountId: action.accountId,
          broker: action.broker,
          tradeId: fill.tradeId,
          orderId: fill.orderId,
          ticker: fill.ticker,
          rawSymbol: fill.rawSymbol,
          side: "BUY",
          qty: fill.qty,
          price: fill.price,
          tradeDate: fill.tradeDate,
          exchange: fill.exchange,
          isTransfer: Boolean(action.isTransfer),
          isDiscrepant: Boolean(action.isDiscrepant),
          linkedTradeUuid: createdUuids[0] ?? null,
        }),
      );
      executionsInserted += repo.insertBrokerExecutions(execInputs).inserted;
    } else if (action.kind === "NEW_SELL") {
      const openTrades = repo.listOpenTrades({
        accountId: action.accountId,
        includeDeleted: false,
      });
      const openByUuid = new Map(openTrades.map((t) => [t.tradeUuid, t]));

      for (const alloc of action.allocations) {
        const lot = openByUuid.get(alloc.parentTradeUuid);
        if (!lot) {
          throw new Error(
            `Open lot ${alloc.parentTradeUuid} not found for ${action.ticker}.`,
          );
        }
        const closedResult = closeOpenTradeLot(
          lot,
          alloc.qtyToClose,
          action.sellPrice,
          action.tradeDate,
          crypto.randomUUID(),
        );
        repo.upsertOpenTrade(closedResult.updatedOpenTrade);
        repo.insertClosedTrade({
          ...closedResult.closedTrade,
          isTransfer: Boolean(action.isTransfer),
          isDiscrepant: Boolean(action.isDiscrepant),
        });
        lotsClosed += 1;
      }

      const execInputs: CreateBrokerExecutionInput[] = action.rawFills.map(
        (fill) => ({
          accountId: action.accountId,
          broker: action.broker,
          tradeId: fill.tradeId,
          orderId: fill.orderId,
          ticker: fill.ticker,
          rawSymbol: fill.rawSymbol,
          side: "SELL",
          qty: fill.qty,
          price: fill.price,
          tradeDate: fill.tradeDate,
          exchange: fill.exchange,
          isTransfer: Boolean(action.isTransfer),
          isDiscrepant: Boolean(action.isDiscrepant),
          linkedTradeUuid: action.allocations[0]?.parentTradeUuid ?? null,
        }),
      );
      executionsInserted += repo.insertBrokerExecutions(execInputs).inserted;
    } else if (action.kind === "MARK_TRANSFER") {
      const uuid = crypto.randomUUID();
      const tradeId = `TRANSFER-${action.accountId}-${action.ticker}-${action.tradeDate}-${action.qty}`;
      repo.upsertOpenTrade({
        tradeUuid: uuid,
        accountId: action.accountId,
        ticker: action.ticker,
        companyName: action.ticker,
        listUniverse: "OTHER",
        marketCapTier: null,
        abcdStage: "NONE",
        strategy: action.strategy || "TRANSFER",
        buyDate: action.tradeDate,
        buyPrice: action.price,
        qty: action.qty,
        remainingQty: action.qty,
        targetPrice: null,
        cmp: null,
        todayPct: null,
        athPrice: null,
        gttSellStatus: "NONE",
        gttSellPrice: null,
        actionFilter: "Hold",
        lastReviewDate: action.tradeDate,
        source: "MANUAL",
        isTransfer: true,
        isDiscrepant: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      lotsCreated += 1;
      executionsInserted += repo.insertBrokerExecutions([
        {
          accountId: action.accountId,
          broker: action.broker,
          tradeId,
          orderId: null,
          ticker: action.ticker,
          rawSymbol: action.ticker,
          side: "BUY",
          qty: action.qty,
          price: action.price,
          tradeDate: action.tradeDate,
          exchange: "NSE",
          isTransfer: true,
          isDiscrepant: true,
          linkedTradeUuid: uuid,
        },
      ]).inserted;
    }
  }

  return { executionsInserted, lotsCreated, lotsClosed };
}

export { exportCaTaxCsv };
