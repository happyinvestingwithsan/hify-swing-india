import crypto from "node:crypto";
import { buildTickerConsolidatedView } from "./journal-engine";
import { IndianJournalRepository } from "./sqlite-repository";
import {
  AccountId,
  BrokerExecutionMode,
  BrokerType,
  GttOrder,
  OpenTrade,
  Opportunity,
} from "./types";

export interface BrokerTradebookRow {
  broker: BrokerType;
  tradeId: string;
  orderId: string | null;
  ticker: string;
  rawSymbol: string;
  side: "BUY" | "SELL";
  qty: number;
  price: number;
  tradeDate: string;
  exchange: string;
}

export interface BrokerHoldingsRow {
  broker: BrokerType;
  ticker: string;
  rawSymbol: string;
  qty: number;
  avgPrice: number;
  lastPrice: number | null;
}

export interface KiteGttPayloadInput {
  tradeUuid: string | null;
  accountId: AccountId;
  ticker: string;
  side: "BUY" | "SELL";
  triggerPrice: number;
  qty: number;
  lastPrice: number;
  mode: BrokerExecutionMode;
}

export interface KiteGttPayload {
  mode: BrokerExecutionMode;
  tradeUuid: string | null;
  accountId: AccountId;
  type: "single";
  condition: {
    exchange: "NSE";
    tradingsymbol: string;
    trigger_values: [number];
    last_price: number;
  };
  orders: [
    {
      exchange: "NSE";
      tradingsymbol: string;
      transaction_type: "BUY" | "SELL";
      quantity: number;
      order_type: "LIMIT";
      product: "CNC";
      price: number;
    },
  ];
}

export interface TransitionTriggeredBuyGttInput {
  gttOrderId: number;
  executionPrice: number;
  executionDate: string;
}

export interface TransitionTriggeredBuyGttResult {
  gttOrder: GttOrder;
  opportunity: Opportunity | null;
  openTrade: OpenTrade;
}

export interface BrokerHoldingsReconciliationRow {
  ticker: string;
  brokerQty: number;
  dbQty: number;
  qtyDelta: number;
  brokerAvgPrice: number;
  dbAvgPrice: number;
  status: "MATCH" | "DELTA";
}

/**
 * Normalizes broker/feed stock symbols while preserving canonical NSE symbols
 * such as `M&M`, `M&MFIN`, `J&KBANK`, `BAJAJ-AUTO`, and `NAM-INDIA`.
 */
export function normalizeBrokerSymbol(raw: string): string {
  let symbol = raw.trim().toUpperCase();
  symbol = symbol.replace(/,+$/, "").trim();
  symbol = symbol.replace(/^(NSE|BSE):/, "");
  symbol = symbol.replace(/(\.NS|\.BO|-EQ)$/i, "");
  symbol = symbol.replace(/,+$/, "").trim();
  return symbol;
}

/**
 * Computes GTT limit price from trigger price using `ROUNDUP(Trigger * 1.001, 0)`.
 */
export function computeGttLimitPrice(
  triggerPrice: number,
  bufferMultiplier = 1.001,
): number {
  if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) {
    throw new Error("triggerPrice must be a positive finite number.");
  }
  if (!Number.isFinite(bufferMultiplier) || bufferMultiplier <= 0) {
    throw new Error("bufferMultiplier must be a positive finite number.");
  }
  return Math.ceil(triggerPrice * bufferMultiplier);
}

/**
 * RFC-4180 compliant CSV parser that properly handles quoted fields,
 * escaped quotes (`""`), embedded commas/newlines, and UTF-8 BOM.
 */
function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== "")) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseCsvRecords(csvText: string): Record<string, string>[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map(normalizeHeader);
  const records: Record<string, string>[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const record: Record<string, string> = {};
    for (let col = 0; col < headers.length; col++) {
      const key = headers[col];
      if (key) {
        record[key] = row[col] ?? "";
      }
    }
    records.push(record);
  }

  return records;
}

function pickField(
  record: Record<string, string>,
  candidates: string[],
): string {
  for (const key of candidates) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return "";
}

function parseNumericField(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeTradeDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return new Date().toISOString().slice(0, 10);
  }

  const isoPrefix = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoPrefix) {
    return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(trimmed);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const month = dmyMatch[2].padStart(2, "0");
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return new Date().toISOString().slice(0, 10);
}

function parseSide(raw: string): "BUY" | "SELL" | null {
  const upper = raw.trim().toUpperCase();
  if (upper === "B" || upper === "BUY") return "BUY";
  if (upper === "S" || upper === "SELL") return "SELL";
  return null;
}

function buildFallbackTradeId(
  broker: BrokerType,
  ticker: string,
  side: "BUY" | "SELL",
  tradeDate: string,
  qty: number,
  price: number,
  rowIndex: number,
): string {
  return crypto
    .createHash("sha256")
    .update(`${broker}:${ticker}:${side}:${tradeDate}:${qty}:${price}:${rowIndex}`)
    .digest("hex")
    .slice(0, 16);
}

function parseTradebookRecords(
  csvText: string,
  broker: BrokerType,
): BrokerTradebookRow[] {
  const records = parseCsvRecords(csvText);
  const results: BrokerTradebookRow[] = [];

  records.forEach((record, index) => {
    const rawSymbol = pickField(record, [
      "symbol",
      "tradingsymbol",
      "trading_symbol",
      "scrip_name",
      "security_name",
      "instrument",
    ]);
    const ticker = normalizeBrokerSymbol(rawSymbol);
    const side = parseSide(
      pickField(record, [
        "trade_type",
        "transaction_type",
        "buy_sell",
        "side",
        "type",
      ]),
    );
    const qty = parseNumericField(
      pickField(record, ["quantity", "qty", "traded_qty", "filled_qty"]),
    );
    const price = parseNumericField(
      pickField(record, [
        "price",
        "trade_price",
        "avg_price",
        "average_price",
        "rate",
      ]),
    );

    if (!ticker || !side || qty === null || qty <= 0 || price === null || price <= 0) {
      return;
    }

    const tradeDate = normalizeTradeDate(
      pickField(record, [
        "trade_date",
        "order_execution_time",
        "date",
        "order_date",
        "exchange_time",
        "execution_time",
      ]),
    );

    const rawTradeId = pickField(record, [
      "trade_id",
      "exchange_trade_id",
      "order_id",
      "exchange_order_id",
    ]);
    const orderId =
      pickField(record, ["order_id", "exchange_order_id"]) || null;
    const exchange =
      pickField(record, ["exchange"]).toUpperCase() || "NSE";

    results.push({
      broker,
      tradeId:
        rawTradeId ||
        buildFallbackTradeId(broker, ticker, side, tradeDate, qty, price, index),
      orderId,
      ticker,
      rawSymbol,
      side,
      qty,
      price,
      tradeDate,
      exchange,
    });
  });

  return results;
}

function parseHoldingsRecords(
  csvText: string,
  broker: BrokerType,
): BrokerHoldingsRow[] {
  const records = parseCsvRecords(csvText);
  const results: BrokerHoldingsRow[] = [];

  for (const record of records) {
    const rawSymbol = pickField(record, [
      "instrument",
      "symbol",
      "tradingsymbol",
      "trading_symbol",
      "scrip_name",
      "security_name",
    ]);
    const ticker = normalizeBrokerSymbol(rawSymbol);
    const qty = parseNumericField(
      pickField(record, ["qty", "quantity", "total_qty", "net_qty"]),
    );
    const avgPrice = parseNumericField(
      pickField(record, [
        "avg_cost",
        "avg_price",
        "average_price",
        "buy_avg",
        "cost_price",
      ]),
    );

    if (!ticker || qty === null || qty <= 0 || avgPrice === null || avgPrice < 0) {
      continue;
    }

    const lastPrice = parseNumericField(
      pickField(record, ["ltp", "last_price", "cmp", "closing_price"]),
    );

    results.push({
      broker,
      ticker,
      rawSymbol,
      qty,
      avgPrice,
      lastPrice,
    });
  }

  return results;
}

export function parseBrokerCsv(
  csvText: string,
  broker: BrokerType,
  kind: "TRADEBOOK",
): BrokerTradebookRow[];
export function parseBrokerCsv(
  csvText: string,
  broker: BrokerType,
  kind: "HOLDINGS",
): BrokerHoldingsRow[];
export function parseBrokerCsv(
  csvText: string,
  broker: BrokerType,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[];
export function parseBrokerCsv(
  csvText: string,
  broker: BrokerType,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[] {
  return kind === "TRADEBOOK"
    ? parseTradebookRecords(csvText, broker)
    : parseHoldingsRecords(csvText, broker);
}

export function parseKiteCsv(
  csvText: string,
  kind: "TRADEBOOK",
): BrokerTradebookRow[];
export function parseKiteCsv(
  csvText: string,
  kind: "HOLDINGS",
): BrokerHoldingsRow[];
export function parseKiteCsv(
  csvText: string,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[];
export function parseKiteCsv(
  csvText: string,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[] {
  return kind === "TRADEBOOK"
    ? parseTradebookRecords(csvText, "KITE")
    : parseHoldingsRecords(csvText, "KITE");
}

export function parseDhanCsv(
  csvText: string,
  kind: "TRADEBOOK",
): BrokerTradebookRow[];
export function parseDhanCsv(
  csvText: string,
  kind: "HOLDINGS",
): BrokerHoldingsRow[];
export function parseDhanCsv(
  csvText: string,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[];
export function parseDhanCsv(
  csvText: string,
  kind: "TRADEBOOK" | "HOLDINGS",
): BrokerTradebookRow[] | BrokerHoldingsRow[] {
  return kind === "TRADEBOOK"
    ? parseTradebookRecords(csvText, "DHAN")
    : parseHoldingsRecords(csvText, "DHAN");
}

/**
 * Builds a single-leg NSE CNC LIMIT Kite GTT payload.
 */
export function buildKiteGttPayload(
  input: KiteGttPayloadInput,
): KiteGttPayload {
  const tradingsymbol = normalizeBrokerSymbol(input.ticker);
  if (!tradingsymbol) {
    throw new Error("ticker must not be empty.");
  }
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error("qty must be a positive finite number.");
  }
  if (!Number.isFinite(input.lastPrice) || input.lastPrice <= 0) {
    throw new Error("lastPrice must be a positive finite number.");
  }

  const limitPrice = computeGttLimitPrice(input.triggerPrice);

  return {
    mode: input.mode,
    tradeUuid: input.tradeUuid,
    accountId: input.accountId,
    type: "single",
    condition: {
      exchange: "NSE",
      tradingsymbol,
      trigger_values: [input.triggerPrice],
      last_price: input.lastPrice,
    },
    orders: [
      {
        exchange: "NSE",
        tradingsymbol,
        transaction_type: input.side,
        quantity: input.qty,
        order_type: "LIMIT",
        product: "CNC",
        price: limitPrice,
      },
    ],
  };
}

/**
 * Transitions a triggered BUY GTT order and its linked Opportunity into a new
 * non-FIFO OpenTrade line item, preserving strategy/universe/tier/target metadata.
 */
export function transitionTriggeredBuyGttToOpenTrade(
  repo: IndianJournalRepository,
  input: TransitionTriggeredBuyGttInput,
): TransitionTriggeredBuyGttResult {
  if (!Number.isInteger(input.gttOrderId) || input.gttOrderId <= 0) {
    throw new Error("gttOrderId must be a positive integer.");
  }
  if (!Number.isFinite(input.executionPrice) || input.executionPrice <= 0) {
    throw new Error("executionPrice must be a positive finite number.");
  }

  const gttOrder = repo
    .listGttOrders()
    .find((order) => order.id === input.gttOrderId);
  if (!gttOrder) {
    throw new Error(`GTT order #${input.gttOrderId} not found.`);
  }
  if (gttOrder.side !== "BUY") {
    throw new Error(
      `GTT order #${input.gttOrderId} has side ${gttOrder.side}; expected BUY.`,
    );
  }

  const linkedOpportunity = gttOrder.tradeUuid
    ? repo
        .listOpportunities({ includeDeleted: true })
        .find((opp) => opp.tradeUuid === gttOrder.tradeUuid) ?? null
    : null;

  const updatedGttOrder = repo.upsertGttOrder({
    ...gttOrder,
    status: "TRIGGERED",
  });

  const updatedOpportunity = linkedOpportunity
    ? repo.upsertOpportunity({
        ...linkedOpportunity,
        gttStatus: "TRIGGERED",
      })
    : null;

  const executionDate = normalizeTradeDate(input.executionDate);
  const ticker = normalizeBrokerSymbol(
    linkedOpportunity?.ticker ?? gttOrder.ticker,
  );
  const tradeUuid =
    linkedOpportunity?.tradeUuid ?? gttOrder.tradeUuid ?? crypto.randomUUID();

  const openTrade = repo.upsertOpenTrade({
    tradeUuid,
    accountId: linkedOpportunity?.accountId ?? gttOrder.accountId,
    ticker,
    companyName: linkedOpportunity?.companyName ?? ticker,
    listUniverse: linkedOpportunity?.listUniverse ?? "OTHER",
    marketCapTier: linkedOpportunity?.marketCapTier ?? null,
    abcdStage: linkedOpportunity?.abcdStage ?? "NONE",
    strategy: linkedOpportunity?.strategy ?? "MANUAL",
    buyDate: executionDate,
    buyPrice: input.executionPrice,
    qty: gttOrder.qty,
    remainingQty: gttOrder.qty,
    targetPrice: linkedOpportunity?.targetPrice ?? null,
    cmp: linkedOpportunity?.cmp ?? input.executionPrice,
    todayPct: linkedOpportunity?.todayPct ?? null,
    athPrice: linkedOpportunity?.athPrice ?? null,
    gttSellStatus: "NONE",
    gttSellPrice: null,
    actionFilter: "Hold",
    lastReviewDate: executionDate,
    source: linkedOpportunity?.source ?? "MANUAL",
    createdAt: "",
    updatedAt: "",
    deletedAt: null,
  });

  return {
    gttOrder: updatedGttOrder,
    opportunity: updatedOpportunity,
    openTrade,
  };
}

/**
 * Reconciles broker holdings rows (`qty`, `avgPrice`) against the DB
 * `buildTickerConsolidatedView` for a specific `accountId`.
 */
export function reconcileBrokerHoldings(
  repo: IndianJournalRepository,
  accountId: AccountId,
  holdingsRows: Pick<BrokerHoldingsRow, "ticker" | "qty" | "avgPrice">[],
): BrokerHoldingsReconciliationRow[] {
  const openTrades = repo.listOpenTrades({ accountId });
  const accounts = repo.getAccounts();
  const config = repo.getAdminConfig();
  const consolidated = buildTickerConsolidatedView(
    openTrades,
    accounts,
    config,
    accountId,
  );

  const dbByTicker = new Map<string, { qty: number; avgPrice: number }>();
  for (const row of consolidated) {
    const ticker = normalizeBrokerSymbol(row.ticker);
    dbByTicker.set(ticker, {
      qty: row.totalQty,
      avgPrice: row.weightedAvgBuyPrice,
    });
  }

  const brokerByTicker = new Map<
    string,
    { qty: number; totalValue: number }
  >();
  for (const row of holdingsRows) {
    const ticker = normalizeBrokerSymbol(row.ticker);
    if (!ticker || !Number.isFinite(row.qty) || row.qty <= 0) continue;
    const prev = brokerByTicker.get(ticker) ?? { qty: 0, totalValue: 0 };
    brokerByTicker.set(ticker, {
      qty: prev.qty + row.qty,
      totalValue: prev.totalValue + row.qty * row.avgPrice,
    });
  }

  const allTickers = new Set<string>([
    ...dbByTicker.keys(),
    ...brokerByTicker.keys(),
  ]);

  const results: BrokerHoldingsReconciliationRow[] = [];
  for (const ticker of Array.from(allTickers).sort()) {
    const brokerEntry = brokerByTicker.get(ticker);
    const dbEntry = dbByTicker.get(ticker);

    const brokerQty = brokerEntry ? brokerEntry.qty : 0;
    const dbQty = dbEntry ? dbEntry.qty : 0;
    const qtyDelta = brokerQty - dbQty;

    const brokerAvgPrice =
      brokerEntry && brokerEntry.qty > 0
        ? brokerEntry.totalValue / brokerEntry.qty
        : 0;
    const dbAvgPrice = dbEntry ? dbEntry.avgPrice : 0;

    const priceDiff = Math.abs(brokerAvgPrice - dbAvgPrice);
    const status: "MATCH" | "DELTA" =
      qtyDelta === 0 && priceDiff <= 0.05 ? "MATCH" : "DELTA";

    results.push({
      ticker,
      brokerQty,
      dbQty,
      qtyDelta,
      brokerAvgPrice: Number(brokerAvgPrice.toFixed(2)),
      dbAvgPrice: Number(dbAvgPrice.toFixed(2)),
      status,
    });
  }

  return results;
}
