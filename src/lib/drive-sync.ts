import {
  CrdtRecordMetadata,
  MASTER_APP_IDENTIFIER,
  MASTER_SCHEMA_VERSION,
  MasterAccountRecord,
  MasterJournalV1,
  MasterOpportunityRecord,
  MasterStockNoteRecord,
  MasterTradeRecord,
  TimestampValue,
} from "./drive-master-schema";

export const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/spreadsheets",
] as const;

export const DRIVE_MASTER_FILENAME = "hify_trading_journal_master_v1.json" as const;
export const DRIVE_FOLDER_NAME = "HIFY Nexus" as const;
export const SYNC_DEBOUNCE_MS = 2500 as const;

export const TRADES_LOG_SHEET_NAME = "Trades Log" as const;
export const SYSTEM_METADATA_SHEET_NAME = "_HIFY_SYSTEM_METADATA" as const;

export type SheetCellValue = string | number | boolean | null;

export interface SheetValueRange {
  range: string;
  majorDimension: "ROWS";
  values: SheetCellValue[][];
}

export interface BoundedSheetBatchUpdatePayload {
  spreadsheetId: string;
  valueInputOption: "USER_ENTERED";
  includeValuesInResponse: false;
  data: SheetValueRange[];
}

export interface RemoteModifiedCheckResult {
  modified: boolean;
  modifiedTime: string | null;
  modifiedTimeMs: number | null;
  version: string | null;
  md5Checksum: string | null;
}

export interface PushSheetBatchResult {
  updatedRanges: number;
  totalUpdatedRows: number;
  totalUpdatedCells: number;
}

export interface DriveSyncClientOptions {
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  baseBackoffMs?: number;
}

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);

function toEpochMs(ts: TimestampValue | null | undefined): number {
  if (ts === null || ts === undefined) {
    return 0;
  }
  if (typeof ts === "number") {
    return Number.isFinite(ts) ? ts : 0;
  }
  const trimmed = ts.trim();
  if (!trimmed) {
    return 0;
  }
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : 0;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getEffectiveTimestampMs(record: CrdtRecordMetadata): number {
  return Math.max(toEpochMs(record.updated_at), toEpochMs(record.deleted_at));
}

function resolveLwwRecord<T extends CrdtRecordMetadata>(
  local: T | undefined,
  remote: T | undefined
): T | undefined {
  if (!local) return remote;
  if (!remote) return local;

  const localTs = getEffectiveTimestampMs(local);
  const remoteTs = getEffectiveTimestampMs(remote);

  if (remoteTs > localTs) {
    return remote;
  }
  if (localTs > remoteTs) {
    return local;
  }

  // Tie-breaker: higher version_clock wins.
  if (remote.version_clock > local.version_clock) {
    return remote;
  }
  if (local.version_clock > remote.version_clock) {
    return local;
  }

  // If timestamps and version_clock are identical, preserve tombstone if either is deleted.
  if (remote.deleted_at !== null && local.deleted_at === null) {
    return remote;
  }
  return local;
}

function mergeRecordMap<T extends CrdtRecordMetadata>(
  localMap: Record<string, T>,
  remoteMap: Record<string, T>
): Record<string, T> {
  const merged: Record<string, T> = {};
  const keys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)]);

  for (const key of keys) {
    const winner = resolveLwwRecord(localMap[key], remoteMap[key]);
    if (winner) {
      merged[key] = winner;
    }
  }

  return merged;
}

function mergeStockNotesMap(
  localNotes: Record<string, MasterStockNoteRecord[]>,
  remoteNotes: Record<string, MasterStockNoteRecord[]>
): Record<string, MasterStockNoteRecord[]> {
  const merged: Record<string, MasterStockNoteRecord[]> = {};
  const tickerKeys = new Set([
    ...Object.keys(localNotes),
    ...Object.keys(remoteNotes),
  ]);

  for (const tickerKey of tickerKeys) {
    const byId = new Map<string, MasterStockNoteRecord>();
    for (const note of localNotes[tickerKey] ?? []) {
      const existing = byId.get(note.id);
      const winner = resolveLwwRecord(existing, note);
      if (winner) byId.set(note.id, winner);
    }
    for (const note of remoteNotes[tickerKey] ?? []) {
      const existing = byId.get(note.id);
      const winner = resolveLwwRecord(existing, note);
      if (winner) byId.set(note.id, winner);
    }

    merged[tickerKey] = Array.from(byId.values()).sort((a, b) => {
      const timeCmp = a.created_at.localeCompare(b.created_at);
      return timeCmp !== 0 ? timeCmp : a.id.localeCompare(b.id);
    });
  }

  return merged;
}

/**
 * Merges local and remote MasterJournalV1 snapshots using Last-Write-Wins (LWW).
 * Compares effective timestamps (`max(updated_at, deleted_at)`) with `version_clock`
 * as tie-breaker, preserving newer `deleted_at` tombstones.
 */
export function reconcileMasterJsonLww(
  local: MasterJournalV1,
  remote: MasterJournalV1
): MasterJournalV1 {
  const localModMs = toEpochMs(local.last_modified);
  const remoteModMs = toEpochMs(remote.last_modified);
  const remoteIsNewer = remoteModMs > localModMs;

  const localSyncMs = toEpochMs(local.sync_state.sheet_last_sync_timestamp);
  const remoteSyncMs = toEpochMs(remote.sync_state.sheet_last_sync_timestamp);

  return {
    schema_version: MASTER_SCHEMA_VERSION,
    app_identifier: MASTER_APP_IDENTIFIER,
    last_modified: Math.max(localModMs, remoteModMs),
    client_device_id: local.client_device_id,
    linked_sheet_id: local.linked_sheet_id ?? remote.linked_sheet_id,
    user_settings: remoteIsNewer ? remote.user_settings : local.user_settings,
    accounts: mergeRecordMap<MasterAccountRecord>(local.accounts, remote.accounts),
    trades: mergeRecordMap<MasterTradeRecord>(local.trades, remote.trades),
    opportunities: mergeRecordMap<MasterOpportunityRecord>(
      local.opportunities,
      remote.opportunities
    ),
    stock_notes: mergeStockNotesMap(local.stock_notes, remote.stock_notes),
    sync_state: remoteSyncMs > localSyncMs ? remote.sync_state : local.sync_state,
  };
}

/**
 * Deterministic 64-bit FNV-1a hex hash usable in both Browser and Node without node:crypto.
 */
function computeRowContentHash(cells: SheetCellValue[]): string {
  const input = JSON.stringify(cells);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${part1}${part2}`;
}

function projectTradeTo16Columns(trade: MasterTradeRecord): SheetCellValue[] {
  const open = trade.open_trade;
  const closed = trade.closed_trade;

  const entryDate = open?.buyDate ?? closed?.buyDate ?? trade.created_at.slice(0, 10);
  const exitDate = closed?.sellDate ?? "";
  const avgEntryPrice = open?.buyPrice ?? closed?.buyPrice ?? 0;
  const avgExitPrice: SheetCellValue = closed?.sellPrice ?? "";
  const qty = open ? open.remainingQty : closed?.qty ?? 0;
  const initialSl: SheetCellValue = "";
  const plannedTarget: SheetCellValue = open?.targetPrice ?? "";

  let netPnl: SheetCellValue = "";
  let returnPct: SheetCellValue = "";
  if (closed) {
    netPnl = Number(closed.realizedPnlInr.toFixed(2));
    returnPct = Number(closed.realizedPct.toFixed(2));
  } else if (open && open.cmp !== null) {
    netPnl = Number(((open.cmp - open.buyPrice) * open.remainingQty).toFixed(2));
    returnPct =
      open.buyPrice > 0
        ? Number((((open.cmp - open.buyPrice) / open.buyPrice) * 100).toFixed(2))
        : "";
  }

  const realizedR: SheetCellValue = "";
  const setupTags = open?.strategy ?? closed?.strategy ?? "";
  const mistakeTags = open?.actionFilter ?? "";

  // Strictly 16 columns (A through P). Columns Q:Z are never touched.
  return [
    trade.trade_uuid, // A: Trade UUID
    entryDate, // B: Date (Entry)
    exitDate, // C: Date (Exit)
    trade.symbol, // D: Symbol
    trade.direction, // E: Direction
    trade.status, // F: Status
    avgEntryPrice, // G: Avg Entry Price
    avgExitPrice, // H: Avg Exit Price
    qty, // I: Quantity
    initialSl, // J: Initial SL
    plannedTarget, // K: Planned Target
    netPnl, // L: Net P&L (INR)
    returnPct, // M: Return %
    realizedR, // N: R:R Realized
    setupTags, // O: Setup Tags
    mistakeTags, // P: Mistake Tags
  ];
}

/**
 * Builds a bounded `spreadsheets.values.batchUpdate` payload.
 * Strictly targets `Trades Log!A2:P{n+1}` (16 columns A:P, leaving Q:Z untouched)
 * and `_HIFY_SYSTEM_METADATA!A2:D{n+1}`.
 */
export function buildBoundedSheetBatchUpdate(
  spreadsheetId: string,
  master: MasterJournalV1
): BoundedSheetBatchUpdatePayload {
  const activeTrades = Object.values(master.trades)
    .filter((trade) => trade.deleted_at === null)
    .sort((a, b) => {
      const cmp = a.created_at.localeCompare(b.created_at);
      return cmp !== 0 ? cmp : a.trade_uuid.localeCompare(b.trade_uuid);
    });

  if (activeTrades.length === 0) {
    return {
      spreadsheetId,
      valueInputOption: "USER_ENTERED",
      includeValuesInResponse: false,
      data: [],
    };
  }

  const projectedAt = Date.now();
  const tradeRows: SheetCellValue[][] = [];
  const metadataRows: SheetCellValue[][] = [];

  for (let i = 0; i < activeTrades.length; i++) {
    const trade = activeTrades[i];
    const rowIndex = i + 2;
    const rowValues = projectTradeTo16Columns(trade);
    const rowHash = computeRowContentHash(rowValues);

    tradeRows.push(rowValues);
    metadataRows.push([rowIndex, trade.trade_uuid, rowHash, projectedAt]);
  }

  const endRow = activeTrades.length + 1;

  return {
    spreadsheetId,
    valueInputOption: "USER_ENTERED",
    includeValuesInResponse: false,
    data: [
      {
        range: `${TRADES_LOG_SHEET_NAME}!A2:P${endRow}`,
        majorDimension: "ROWS",
        values: tradeRows,
      },
      {
        range: `${SYSTEM_METADATA_SHEET_NAME}!A2:D${endRow}`,
        majorDimension: "ROWS",
        values: metadataRows,
      },
    ],
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class DriveSyncClient {
  private readonly accessTokenProvider: () => Promise<string>;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingResolve: (() => void) | null = null;

  constructor(
    accessTokenProvider: () => Promise<string>,
    options?: DriveSyncClientOptions
  ) {
    this.accessTokenProvider = accessTokenProvider;
    this.fetchImpl = options?.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.maxRetries = options?.maxRetries ?? 3;
    this.baseBackoffMs = options?.baseBackoffMs ?? 300;
  }

  private async fetchWithBackoff(
    url: string,
    init: RequestInit
  ): Promise<Response> {
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const token = await this.accessTokenProvider();
        const headers = new Headers(init.headers);
        headers.set("Authorization", `Bearer ${token}`);

        const response = await this.fetchImpl(url, { ...init, headers });
        if (response.ok) {
          return response;
        }

        if (
          !RETRYABLE_HTTP_STATUS.has(response.status) ||
          attempt === this.maxRetries
        ) {
          const text = await response.text().catch(() => "");
          throw new Error(
            `Google API request failed (${response.status}): ${text || response.statusText}`
          );
        }
      } catch (err) {
        lastError = err;
        if (attempt === this.maxRetries) {
          throw err;
        }
      }

      const backoffMs = this.baseBackoffMs * Math.pow(2, attempt);
      await sleep(backoffMs);
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Google API request failed after retries");
  }

  /**
   * Checks remote Google Drive file metadata and short-circuits if `modifiedTime`
   * has not advanced beyond `lastSyncTimestamp`.
   */
  async checkRemoteModified(
    fileId: string,
    lastSyncTimestamp: number | null
  ): Promise<RemoteModifiedCheckResult> {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,modifiedTime,version,md5Checksum`;

    const response = await this.fetchWithBackoff(url, { method: "GET" });
    const meta = (await response.json()) as {
      modifiedTime?: string;
      version?: string;
      md5Checksum?: string;
    };

    const modifiedTime = meta.modifiedTime ?? null;
    const modifiedTimeMs = modifiedTime ? toEpochMs(modifiedTime) : null;

    const unchanged =
      lastSyncTimestamp !== null &&
      modifiedTimeMs !== null &&
      modifiedTimeMs <= lastSyncTimestamp;

    return {
      modified: !unchanged,
      modifiedTime,
      modifiedTimeMs,
      version: meta.version ?? null,
      md5Checksum: meta.md5Checksum ?? null,
    };
  }

  /**
   * Pushes bounded A:P trade projections + _HIFY_SYSTEM_METADATA via
   * `spreadsheets.values.batchUpdate` with exponential backoff.
   */
  async pushSheetBatchUpdate(
    spreadsheetId: string,
    master: MasterJournalV1
  ): Promise<PushSheetBatchResult> {
    const payload = buildBoundedSheetBatchUpdate(spreadsheetId, master);
    if (payload.data.length === 0) {
      return {
        updatedRanges: 0,
        totalUpdatedRows: 0,
        totalUpdatedCells: 0,
      };
    }

    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`;

    const response = await this.fetchWithBackoff(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        valueInputOption: payload.valueInputOption,
        includeValuesInResponse: payload.includeValuesInResponse,
        data: payload.data,
      }),
    });

    const body = (await response.json()) as {
      responses?: unknown[];
      totalUpdatedRows?: number;
      totalUpdatedCells?: number;
    };

    return {
      updatedRanges: body.responses?.length ?? payload.data.length,
      totalUpdatedRows: body.totalUpdatedRows ?? 0,
      totalUpdatedCells: body.totalUpdatedCells ?? 0,
    };
  }

  /**
   * Schedules a debounced sync operation (default 2500ms idle debounce).
   * Rapid consecutive calls cancel the previous timer and coalesce into the latest call.
   */
  scheduleDebouncedSync(
    fn: () => Promise<void>,
    delayMs: number = SYNC_DEBOUNCE_MS
  ): Promise<void> {
    this.cancelPendingSync();

    return new Promise<void>((resolve, reject) => {
      this.pendingResolve = resolve;
      this.debounceTimer = setTimeout(async () => {
        this.debounceTimer = null;
        this.pendingResolve = null;
        try {
          await fn();
          resolve();
        } catch (err) {
          reject(err);
        }
      }, delayMs);
    });
  }

  cancelPendingSync(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pendingResolve !== null) {
      this.pendingResolve();
      this.pendingResolve = null;
    }
  }
}

/**
 * Canonical field aliases for Row-1 header-based Google Sheet template adaptation.
 * Allows users to rename, reorder, or add custom formula/note columns without breaking export/sync.
 */
export const DEFAULT_SHEET_HEADER_ALIASES: Record<string, string> = {
  trade_uuid: "trade_uuid",
  uuid: "trade_uuid",
  account: "account_id",
  account_id: "account_id",
  ticker: "ticker",
  symbol: "ticker",
  stock: "ticker",
  strategy: "strategy",
  list: "list_universe",
  list_universe: "list_universe",
  abcd: "abcd_stage",
  abcd_stage: "abcd_stage",
  stage: "abcd_stage",
  buy_date: "buy_date",
  date: "buy_date",
  buy_price: "buy_price",
  entry_price: "buy_price",
  limit_price: "limit_price",
  qty: "qty",
  quantity: "qty",
  planned_qty: "planned_qty",
  remaining_qty: "remaining_qty",
  target: "target_price",
  target_price: "target_price",
  target_alloc: "target_alloc_pct",
  target_alloc_pct: "target_alloc_pct",
  alloc: "target_alloc_pct",
  cmp: "cmp",
  ltp: "cmp",
  ath: "ath_price",
  ath_price: "ath_price",
  sell_date: "sell_date",
  sell_price: "sell_price",
  realized_pnl: "realized_pnl_inr",
  realized_pnl_inr: "realized_pnl_inr",
  notes: "notes",
  remarks: "notes",
  analysis_notes: "notes",
  status: "status",
  updated_at: "updated_at",
};

function normalizeSheetHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/%/g, "pct")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Maps canonical journal records onto an arbitrary Row-1 Google Sheet template header order.
 * Unrecognized columns (e.g., user formulas or custom columns) are left as `null` / untouched.
 */
export function buildHeaderMappedSheetRows(
  templateHeaders: string[],
  records: Array<Record<string, SheetCellValue>>,
  customAliases?: Record<string, string>,
): {
  mappedHeaders: Array<string | null>;
  rows: SheetCellValue[][];
} {
  const aliases = { ...DEFAULT_SHEET_HEADER_ALIASES, ...(customAliases ?? {}) };
  const mappedHeaders = templateHeaders.map((h) => {
    const norm = normalizeSheetHeader(h);
    return aliases[norm] ?? (norm || null);
  });

  const rows = records.map((record) =>
    mappedHeaders.map((canonicalKey) => {
      if (!canonicalKey) return null;
      return Object.prototype.hasOwnProperty.call(record, canonicalKey)
        ? (record[canonicalKey] ?? null)
        : null;
    }),
  );

  return { mappedHeaders, rows };
}

/**
 * Reads back edited Google Sheet rows using Row-1 header names for 2-way sync.
 */
export function parseHeaderMappedSheetEdits(
  templateHeaders: string[],
  rows: SheetCellValue[][],
  customAliases?: Record<string, string>,
): Array<Record<string, SheetCellValue>> {
  const aliases = { ...DEFAULT_SHEET_HEADER_ALIASES, ...(customAliases ?? {}) };
  const mappedHeaders = templateHeaders.map((h) => {
    const norm = normalizeSheetHeader(h);
    return aliases[norm] ?? (norm || null);
  });

  return rows
    .filter((row) => row.some((cell) => cell !== null && String(cell).trim() !== ""))
    .map((row) => {
      const obj: Record<string, SheetCellValue> = {};
      mappedHeaders.forEach((key, idx) => {
        if (key && idx < row.length) {
          obj[key] = row[idx] ?? null;
        }
      });
      return obj;
    });
}
