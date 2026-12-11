import fs from "node:fs";
import * as XLSX from "xlsx";
import {
  computeAnnualizedReturnPct,
  daysBetween,
  formatIndianFyMonth,
} from "./journal-engine";
import { IndianJournalRepository } from "./sqlite-repository";
import {
  AbcdStage,
  AccountId,
  ClosedTrade,
  ClosedTradeStatus,
  GttStatus,
  ListUniverse,
  MarketCapTier,
  OpenTrade,
  Opportunity,
} from "./types";

export interface ParityRow {
  metric: string;
  sourceValue: number;
  dbValue: number;
  delta: number;
  status: "MATCH" | "DELTA";
}

export interface SanSpfImportSummary {
  opportunitiesImported: number;
  openTradesImported: number;
  closedTradesImported: number;
  closedTradesSkipped: number;
  strategiesImported: number;
  sheetsProcessed: string[];
}

export interface SanSpfImportResult {
  summary: SanSpfImportSummary;
  parity: ParityRow[];
}

type SheetRow = unknown[];

const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function asTrimmedString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

export function normalizeNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[₹,%\s]/g, "").trim();
    if (!cleaned || cleaned.startsWith("#")) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeExcelDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const utcMs = EXCEL_EPOCH_UTC_MS + Math.round(value) * MS_PER_DAY;
    const date = new Date(utcMs);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw || raw.startsWith("#")) return null;

    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, "0");
      const d = isoMatch[3].padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, "0");
      const m = dmyMatch[2].padStart(2, "0");
      const y = dmyMatch[3];
      return `${y}-${m}-${d}`;
    }

    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }

  return null;
}

export function normalizeAccountId(value: unknown): AccountId {
  const raw = asTrimmedString(value).toLowerCase();
  if (!raw) return "KITE_SELF";
  if (raw.includes("dhan")) return "DHAN_FATHER";
  if (raw.includes("father") && raw.includes("kite")) return "KITE_FATHER";
  if (raw === "father kite" || raw === "kite - father") return "KITE_FATHER";
  if (raw.includes("self") || raw.includes("sathya") || raw.includes("kite")) {
    return "KITE_SELF";
  }
  return "KITE_SELF";
}

export function normalizeMarketCapTier(value: unknown): MarketCapTier | null {
  const raw = asTrimmedString(value).toLowerCase();
  if (!raw || raw.startsWith("#")) return null;
  if (raw.includes("large")) return "LARGE";
  if (raw.includes("mid")) return "MID";
  if (raw.includes("small")) return "SMALL";
  if (raw.includes("micro")) return "MICRO";
  return null;
}

export function normalizeListUniverse(value: unknown): ListUniverse {
  const raw = asTrimmedString(value).toUpperCase();
  if (raw === "F40" || raw.includes("FLAGSHIP")) return "F40";
  if (raw === "E40" || raw.includes("EMERGING")) return "E40";
  if (raw === "S200" || raw.includes("SMARTPICK")) return "S200";
  return "OTHER";
}

function normalizeTicker(value: unknown): string | null {
  const raw = asTrimmedString(value).toUpperCase();
  if (!raw || raw.startsWith("#")) return null;
  if (raw === "SCRIPT" || raw === "STOCK" || raw === "TICKER") return null;
  return raw;
}

function inferAbcdStage(strategy: string): AbcdStage {
  return strategy.trim().toUpperCase() === "ABCD" ? "A" : "NONE";
}

function inferGttStatus(actionFilter: string): GttStatus {
  const lower = actionFilter.toLowerCase();
  if (lower.includes("placed")) return "PLACED";
  if (lower.includes("gtt")) return "PLANNED";
  return "NONE";
}

function buildHeaderIndexMap(headerRow: SheetRow): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    const key = asTrimmedString(cell).replace(/\s+/g, " ").toLowerCase();
    if (key && !map.has(key)) {
      map.set(key, idx);
    }
  });
  return map;
}

function getCell(
  row: SheetRow,
  headers: Map<string, number>,
  ...candidates: string[]
): unknown {
  for (const name of candidates) {
    const idx = headers.get(name.toLowerCase());
    if (idx !== undefined && idx < row.length) {
      return row[idx];
    }
  }
  return undefined;
}

function readSheetRows(wb: XLSX.WorkBook, sheetName: string): SheetRow[] {
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json<SheetRow>(ws, {
    header: 1,
    defval: null,
  });
}

function buildParityRow(
  metric: string,
  sourceValue: number,
  dbValue: number,
  isCurrency = false,
): ParityRow {
  const src = isCurrency ? round2(sourceValue) : sourceValue;
  const db = isCurrency ? round2(dbValue) : dbValue;
  const delta = round2(db - src);
  const status = Math.abs(delta) < 0.01 ? "MATCH" : "DELTA";
  return { metric, sourceValue: src, dbValue: db, delta, status };
}

function extractStrategyMatrix(
  rows: SheetRow[],
): Record<string, ListUniverse[]> {
  if (rows.length === 0) return {};

  const headerRow = rows[0] ?? [];
  const headers = buildHeaderIndexMap(headerRow);
  const strategyCol = headers.get("stategy") ?? headers.get("strategy");
  const f40Col = headers.get("flagship 40 (f40)");
  const e40Col = headers.get("emerging 40 (e40)");
  const s200Col = headers.get("smartpick 200 (s200)");
  const allListedCol = headers.get("all listed");

  if (strategyCol === undefined) return {};

  const matrix: Record<string, ListUniverse[]> = {};
  const isMarked = (val: unknown): boolean => {
    const s = asTrimmedString(val).toUpperCase();
    return s === "X" || s.startsWith("ONLY");
  };

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    const strategyName = asTrimmedString(row[strategyCol]);
    if (!strategyName) continue;

    const universes: ListUniverse[] = [];
    if (f40Col !== undefined && isMarked(row[f40Col])) universes.push("F40");
    if (e40Col !== undefined && isMarked(row[e40Col])) universes.push("E40");
    if (s200Col !== undefined && isMarked(row[s200Col])) universes.push("S200");
    if (
      allListedCol !== undefined &&
      asTrimmedString(row[allListedCol]).toUpperCase() === "X"
    ) {
      universes.push("OTHER");
    }

    if (universes.length > 0) {
      matrix[strategyName] = universes;
    }
  }

  return matrix;
}

export function importSanSpfWorkbook(
  repo: IndianJournalRepository,
  bufferOrPath: Buffer | string,
): SanSpfImportResult {
  const workbookBuffer =
    typeof bufferOrPath === "string"
      ? fs.readFileSync(bufferOrPath)
      : bufferOrPath;
  const workbook = XLSX.read(workbookBuffer, { type: "buffer" });

  const sheetsProcessed: string[] = [];
  const now = new Date().toISOString();

  // 1. Strategy Matrix
  let strategiesImported = 0;
  if (workbook.Sheets["Strategy"]) {
    sheetsProcessed.push("Strategy");
    const strategyRows = readSheetRows(workbook, "Strategy");
    const strategyListMatrix = extractStrategyMatrix(strategyRows);
    strategiesImported = Object.keys(strategyListMatrix).length;
    if (strategiesImported > 0) {
      repo.updateAdminConfig({ strategyListMatrix });
    }
  }

  // 2. Opportunities (Ops_0509 & Ops_0510)
  let opportunitiesImported = 0;
  for (const sheetName of ["Ops_0509", "Ops_0510"]) {
    if (!workbook.Sheets[sheetName]) continue;
    sheetsProcessed.push(sheetName);
    const rows = readSheetRows(workbook, sheetName);
    if (rows.length < 2) continue;

    const headers = buildHeaderIndexMap(rows[1]);
    for (let rowIdx = 2; rowIdx < rows.length; rowIdx += 1) {
      const row = rows[rowIdx];
      if (!row) continue;

      const ticker = normalizeTicker(getCell(row, headers, "Script", "Stock"));
      if (!ticker) continue;

      const strategy = asTrimmedString(
        getCell(row, headers, "Strategy Name", "Strategy"),
      );
      const actionFilter =
        asTrimmedString(getCell(row, headers, "Action Filter")) || "Hold";
      const cmp =
        normalizeNumber(getCell(row, headers, "CMP")) ??
        normalizeNumber(getCell(row, headers, "Buy Price"));

      const opportunity: Opportunity = {
        tradeUuid: `sanspf:${sheetName}:${rowIdx}:${ticker}`,
        accountId: normalizeAccountId(
          getCell(row, headers, "Account", "Acc"),
        ),
        ticker,
        companyName: ticker,
        listUniverse: normalizeListUniverse(getCell(row, headers, "List")),
        marketCapTier: normalizeMarketCapTier(
          getCell(row, headers, "Cap Type", "Cap"),
        ),
        marketCapRank: null,
        abcdStage: inferAbcdStage(strategy),
        strategy,
        limitPrice: normalizeNumber(getCell(row, headers, "Limit Price")),
        targetPrice: normalizeNumber(getCell(row, headers, "Target")),
        cmp,
        todayPct: null,
        athPrice: normalizeNumber(getCell(row, headers, "ATH")),
        athDate: null,
        userConviction: 5,
        actionFilter,
        lastReviewDate: normalizeExcelDate(getCell(row, headers, "LRD")),
        source: "EXCEL",
        gttStatus: inferGttStatus(actionFilter),
        analysisNotes: asTrimmedString(getCell(row, headers, "Analysis Notes")),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      repo.upsertOpportunity(opportunity);
      opportunitiesImported += 1;
    }
  }

  // 3. Open Trades
  let openTradesImported = 0;
  let sourceOpenBuyValue = 0;
  if (workbook.Sheets["Open Trades"]) {
    sheetsProcessed.push("Open Trades");
    const rows = readSheetRows(workbook, "Open Trades");
    if (rows.length >= 2) {
      const headers = buildHeaderIndexMap(rows[1]);
      for (let rowIdx = 2; rowIdx < rows.length; rowIdx += 1) {
        const row = rows[rowIdx];
        if (!row) continue;

        const ticker = normalizeTicker(getCell(row, headers, "Stock", "Script"));
        const buyPrice = normalizeNumber(getCell(row, headers, "Buy Price"));
        const qty = normalizeNumber(getCell(row, headers, "Qty"));
        if (
          !ticker ||
          buyPrice === null ||
          buyPrice <= 0 ||
          qty === null ||
          qty <= 0
        ) {
          continue;
        }

        const strategy = asTrimmedString(
          getCell(row, headers, "Strategy Name", "Strategy"),
        );
        const gttOrInstant = asTrimmedString(
          getCell(row, headers, "GTT/Instant"),
        ).toLowerCase();
        const buyDate =
          normalizeExcelDate(getCell(row, headers, "Buy Date")) ?? "1970-01-01";

        const openTrade: OpenTrade = {
          tradeUuid: `sanspf:Open Trades:${rowIdx}:${ticker}`,
          accountId: normalizeAccountId(
            getCell(row, headers, "Acc", "Account"),
          ),
          ticker,
          companyName: ticker,
          listUniverse: normalizeListUniverse(getCell(row, headers, "List")),
          marketCapTier: normalizeMarketCapTier(
            getCell(row, headers, "Cap", "Cap Type"),
          ),
          abcdStage: inferAbcdStage(strategy),
          strategy,
          buyDate,
          buyPrice,
          qty,
          remainingQty: qty,
          targetPrice: normalizeNumber(
            getCell(row, headers, "Target Price", "Target"),
          ),
          cmp: normalizeNumber(getCell(row, headers, "CMP")),
          todayPct: null,
          athPrice: null,
          gttSellStatus: gttOrInstant === "gtt" ? "PLACED" : "NONE",
          gttSellPrice: null,
          actionFilter: "Hold",
          lastReviewDate: null,
          source: "EXCEL",
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };

        repo.upsertOpenTrade(openTrade);
        openTradesImported += 1;
        sourceOpenBuyValue += buyPrice * qty;
      }
    }
  }

  // 4. Closed Trades (Idempotent insert-if-absent by tradeUuid)
  let closedTradesValid = 0;
  let closedTradesImported = 0;
  let closedTradesSkipped = 0;
  let sourceClosedGain = 0;

  if (workbook.Sheets["ClosedTrades"]) {
    sheetsProcessed.push("ClosedTrades");
    const rows = readSheetRows(workbook, "ClosedTrades");
    if (rows.length >= 2) {
      const headers = buildHeaderIndexMap(rows[1]);
      const existingClosedUuids = new Set(
        repo.listClosedTrades({ includeDeleted: true }).map((t) => t.tradeUuid),
      );

      for (let rowIdx = 2; rowIdx < rows.length; rowIdx += 1) {
        const row = rows[rowIdx];
        if (!row) continue;

        const ticker = normalizeTicker(getCell(row, headers, "Stock", "Script"));
        const buyPrice = normalizeNumber(
          getCell(row, headers, "Buy Rate", "Buy Price"),
        );
        const qty = normalizeNumber(getCell(row, headers, "Qty"));
        const sellPrice = normalizeNumber(getCell(row, headers, "Sell Price"));

        if (
          !ticker ||
          buyPrice === null ||
          buyPrice <= 0 ||
          qty === null ||
          qty <= 0 ||
          sellPrice === null ||
          sellPrice <= 0
        ) {
          continue;
        }

        closedTradesValid += 1;
        const realizedPnlInr = (sellPrice - buyPrice) * qty;
        sourceClosedGain += realizedPnlInr;

        const tradeUuid = `sanspf:ClosedTrades:${rowIdx}:${ticker}`;
        if (existingClosedUuids.has(tradeUuid)) {
          closedTradesSkipped += 1;
          continue;
        }

        const buyDate =
          normalizeExcelDate(getCell(row, headers, "Buy Date")) ?? "1970-01-01";
        const sellDate =
          normalizeExcelDate(getCell(row, headers, "Sell Date")) ?? buyDate;
        const statusRaw = asTrimmedString(
          getCell(row, headers, "Status"),
        ).toLowerCase();
        const status: ClosedTradeStatus = statusRaw.includes("partial")
          ? "PARTIAL_BOOKED"
          : "FULLY_BOOKED";
        const realizedPct = ((sellPrice - buyPrice) / buyPrice) * 100;
        const daysOpen = daysBetween(buyDate, sellDate);
        const annualizedPct =
          computeAnnualizedReturnPct(realizedPct, daysOpen) ?? 0;

        const closedTrade: ClosedTrade = {
          tradeUuid,
          parentTradeUuid: tradeUuid,
          accountId: normalizeAccountId(
            getCell(row, headers, "Account", "Acc"),
          ),
          ticker,
          strategy: asTrimmedString(
            getCell(row, headers, "Strategy", "Strategy Name"),
          ),
          listUniverse: "OTHER",
          buyDate,
          buyPrice,
          sellDate,
          sellPrice,
          qty,
          status,
          realizedPnlInr,
          realizedPct,
          annualizedPct,
          fyMonth: formatIndianFyMonth(sellDate),
          cmpAtView: normalizeNumber(getCell(row, headers, "CMP")),
          createdAt: now,
          deletedAt: null,
        };

        repo.insertClosedTrade(closedTrade);
        existingClosedUuids.add(tradeUuid);
        closedTradesImported += 1;
      }
    }
  }

  // 5. Parity Audit against SQLite DB
  const dbOpportunities = repo.listOpportunities();
  const dbOpenTrades = repo.listOpenTrades();
  const dbClosedTrades = repo.listClosedTrades();
  const dbStrategiesCount = Object.keys(
    repo.getAdminConfig().strategyListMatrix,
  ).length;

  const dbOpenBuyValue = dbOpenTrades.reduce(
    (sum, t) => sum + t.buyPrice * t.remainingQty,
    0,
  );
  const dbClosedGain = dbClosedTrades.reduce(
    (sum, t) => sum + t.realizedPnlInr,
    0,
  );

  const parity: ParityRow[] = [
    buildParityRow(
      "Opportunities (Ops_0509 + Ops_0510) Row Count",
      opportunitiesImported,
      dbOpportunities.length,
    ),
    buildParityRow(
      "Open Trades Row Count",
      openTradesImported,
      dbOpenTrades.length,
    ),
    buildParityRow(
      "Open Trades Buy Value (INR)",
      sourceOpenBuyValue,
      dbOpenBuyValue,
      true,
    ),
    buildParityRow(
      "Closed Trades Row Count",
      closedTradesValid,
      dbClosedTrades.length,
    ),
    buildParityRow(
      "Closed Trades Realized Gain (INR)",
      sourceClosedGain,
      dbClosedGain,
      true,
    ),
    buildParityRow(
      "Strategy Matrix Count",
      strategiesImported,
      dbStrategiesCount,
    ),
  ];

  return {
    summary: {
      opportunitiesImported,
      openTradesImported,
      closedTradesImported,
      closedTradesSkipped,
      strategiesImported,
      sheetsProcessed,
    },
    parity,
  };
}
