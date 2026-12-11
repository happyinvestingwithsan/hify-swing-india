import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AbcdStage,
  Account,
  AccountId,
  AdminConfig,
  BrokerExecution,
  BrokerExecutionMode,
  BrokerType,
  CapitalAllocationMode,
  ClosedTrade,
  ClosedTradeStatus,
  CreateBrokerExecutionInput,
  CreateJournalNoteInput,
  ExecutionSide,
  DEFAULT_MARKET_CAP_LIMITS,
  DEFAULT_MARKET_CAP_RANK_CUTOFFS,
  GttOrder,
  GttOrderStatus,
  GttStatus,
  JournalNote,
  ListUniverse,
  MarketCapRankCutoffs,
  MarketCapTier,
  OpenTrade,
  Opportunity,
  SignalSource,
  UpsertGttOrderInput,
} from "./types";

const DEFAULT_DB_PATH = path.join(
  process.cwd(),
  "data",
  "indian_stocks_journal.db",
);

type SqlRow = Record<string, unknown>;

function nowIso(): string {
  return new Date().toISOString();
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return fallback;
}

function parseJsonObject<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || raw.trim() === "") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapAccountRow(row: SqlRow): Account {
  return {
    id: asString(row.id) as AccountId,
    name: asString(row.name),
    broker: asString(row.broker) as BrokerType,
    capitalBaseInr: asNumber(row.capital_base_inr),
    availableCashInr: asNumber(row.available_cash_inr),
    isActive: asBoolean(row.is_active, true),
    isArchived: asBoolean(row.is_archived, false),
  };
}

function mapAdminConfigRow(row: SqlRow): AdminConfig {
  return {
    marketCapLimits: parseJsonObject<Record<MarketCapTier, number>>(
      row.market_cap_limits_json,
      { ...DEFAULT_MARKET_CAP_LIMITS },
    ),
    marketCapRankCutoffs: parseJsonObject<MarketCapRankCutoffs>(
      row.market_cap_rank_cutoffs_json,
      { ...DEFAULT_MARKET_CAP_RANK_CUTOFFS },
    ),
    capitalAllocationMode: asString(
      row.capital_allocation_mode,
      "CONSOLIDATED",
    ) as CapitalAllocationMode,
    brokerExecutionMode: asString(
      row.broker_execution_mode,
      "PAYLOAD_CSV",
    ) as BrokerExecutionMode,
    riskManagementEnabled: asBoolean(row.risk_management_enabled, true),
    customActionFilters: parseJsonObject<string[]>(
      row.custom_action_filters_json,
      [],
    ),
    cScrMinTriggerPct: asNumber(row.c_scr_min_trigger_pct, 0.1),
    strategyListMatrix: parseJsonObject<Record<string, ListUniverse[]>>(
      row.strategy_list_matrix_json,
      {},
    ),
    updatedAt: asString(row.updated_at),
  };
}

function mapOpportunityRow(row: SqlRow): Opportunity {
  return {
    tradeUuid: asString(row.trade_uuid),
    accountId: asString(row.account_id) as AccountId,
    ticker: asString(row.ticker),
    companyName: asString(row.company_name),
    listUniverse: asString(row.list_universe, "OTHER") as ListUniverse,
    marketCapTier: asNullableString(row.market_cap_tier) as MarketCapTier | null,
    marketCapRank: asNullableNumber(row.market_cap_rank),
    abcdStage: asString(row.abcd_stage, "NONE") as AbcdStage,
    strategy: asString(row.strategy),
    limitPrice: asNullableNumber(row.limit_price),
    targetPrice: asNullableNumber(row.target_price),
    targetAllocPct: asNullableNumber(row.target_alloc_pct),
    cmp: asNullableNumber(row.cmp),
    todayPct: asNullableNumber(row.today_pct),
    athPrice: asNullableNumber(row.ath_price),
    athDate: asNullableString(row.ath_date),
    userConviction: asNumber(row.user_conviction, 5),
    actionFilter: asString(row.action_filter, "Hold"),
    lastReviewDate: asNullableString(row.last_review_date),
    source: asString(row.source, "MANUAL") as SignalSource,
    gttStatus: asString(row.gtt_status, "NONE") as GttStatus,
    analysisNotes: asString(row.analysis_notes),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    deletedAt: asNullableString(row.deleted_at),
  };
}

function mapOpenTradeRow(row: SqlRow): OpenTrade {
  return {
    tradeUuid: asString(row.trade_uuid),
    accountId: asString(row.account_id) as AccountId,
    ticker: asString(row.ticker),
    companyName: asString(row.company_name),
    listUniverse: asString(row.list_universe, "OTHER") as ListUniverse,
    marketCapTier: asNullableString(row.market_cap_tier) as MarketCapTier | null,
    abcdStage: asString(row.abcd_stage, "NONE") as AbcdStage,
    strategy: asString(row.strategy),
    buyDate: asString(row.buy_date),
    buyPrice: asNumber(row.buy_price),
    qty: asNumber(row.qty),
    remainingQty: asNumber(row.remaining_qty),
    targetPrice: asNullableNumber(row.target_price),
    cmp: asNullableNumber(row.cmp),
    todayPct: asNullableNumber(row.today_pct),
    athPrice: asNullableNumber(row.ath_price),
    gttSellStatus: asString(row.gtt_sell_status, "NONE") as GttStatus,
    gttSellPrice: asNullableNumber(row.gtt_sell_price),
    actionFilter: asString(row.action_filter, "Hold"),
    lastReviewDate: asNullableString(row.last_review_date),
    source: asString(row.source, "MANUAL") as SignalSource,
    isTransfer: asBoolean(row.is_transfer, false),
    isDiscrepant: asBoolean(row.is_discrepant, false),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    deletedAt: asNullableString(row.deleted_at),
  };
}

function mapClosedTradeRow(row: SqlRow): ClosedTrade {
  return {
    tradeUuid: asString(row.trade_uuid),
    parentTradeUuid: asString(row.parent_trade_uuid),
    accountId: asString(row.account_id) as AccountId,
    ticker: asString(row.ticker),
    strategy: asString(row.strategy),
    listUniverse: asString(row.list_universe, "OTHER") as ListUniverse,
    buyDate: asString(row.buy_date),
    buyPrice: asNumber(row.buy_price),
    sellDate: asString(row.sell_date),
    sellPrice: asNumber(row.sell_price),
    qty: asNumber(row.qty),
    status: asString(row.status, "FULLY_BOOKED") as ClosedTradeStatus,
    realizedPnlInr: asNumber(row.realized_pnl_inr),
    realizedPct: asNumber(row.realized_pct),
    annualizedPct: asNumber(row.annualized_pct),
    fyMonth: asString(row.fy_month),
    cmpAtView: asNullableNumber(row.cmp_at_view),
    isTransfer: asBoolean(row.is_transfer, false),
    isDiscrepant: asBoolean(row.is_discrepant, false),
    createdAt: asString(row.created_at),
    deletedAt: asNullableString(row.deleted_at),
  };
}

function mapBrokerExecutionRow(row: SqlRow): BrokerExecution {
  return {
    id: asNumber(row.id),
    accountId: asString(row.account_id) as AccountId,
    broker: asString(row.broker) as BrokerType,
    tradeId: asString(row.trade_id),
    orderId: asNullableString(row.order_id),
    ticker: asString(row.ticker),
    rawSymbol: asString(row.raw_symbol),
    side: asString(row.side, "BUY") as ExecutionSide,
    qty: asNumber(row.qty),
    price: asNumber(row.price),
    tradeDate: asString(row.trade_date),
    exchange: asString(row.exchange, "NSE"),
    isTransfer: asBoolean(row.is_transfer, false),
    isDiscrepant: asBoolean(row.is_discrepant, false),
    linkedTradeUuid: asNullableString(row.linked_trade_uuid),
    createdAt: asString(row.created_at),
  };
}

function mapJournalNoteRow(row: SqlRow): JournalNote {
  return {
    id: asNumber(row.id),
    ticker: asString(row.ticker),
    tradeUuid: asNullableString(row.trade_uuid),
    accountId: asNullableString(row.account_id) as AccountId | null,
    noteType: asString(row.note_type),
    content: asString(row.content),
    author: asString(row.author),
    createdAt: asString(row.created_at),
  };
}

function mapGttOrderRow(row: SqlRow): GttOrder {
  return {
    id: asNumber(row.id),
    tradeUuid: asNullableString(row.trade_uuid),
    accountId: asString(row.account_id) as AccountId,
    ticker: asString(row.ticker),
    side: asString(row.side, "BUY") as "BUY" | "SELL",
    triggerPrice: asNumber(row.trigger_price),
    limitPrice: asNumber(row.limit_price),
    qty: asNumber(row.qty),
    status: asString(row.status, "PLANNED") as GttOrderStatus,
    payloadJson: asString(row.payload_json, "{}"),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

export class IndianJournalRepository {
  private db: DatabaseSync;

  constructor(dbPath: string = DEFAULT_DB_PATH) {
    if (dbPath !== ":memory:") {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  close(): void {
    this.db.close();
  }

  private ensureColumn(tableName: string, columnName: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as SqlRow[];
    const exists = cols.some((col) => asString(col.name) === columnName);
    if (!exists) {
      this.db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    }
  }

  private initSchema(): void {
    const defaultLimitsJson = JSON.stringify(DEFAULT_MARKET_CAP_LIMITS);
    const defaultCutoffsJson = JSON.stringify(DEFAULT_MARKET_CAP_RANK_CUTOFFS);
    const initialTimestamp = nowIso();

    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        broker TEXT NOT NULL,
        capital_base_inr REAL NOT NULL DEFAULT 0,
        available_cash_inr REAL NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_archived INTEGER NOT NULL DEFAULT 0
      );

      INSERT OR IGNORE INTO accounts (id, name, broker, capital_base_inr, available_cash_inr, is_active)
      VALUES
        ('KITE_SELF', 'Self Kite', 'KITE', 0, 0, 1),
        ('KITE_FATHER', 'Father Kite', 'KITE', 0, 0, 1),
        ('DHAN_FATHER', 'Father Dhan', 'DHAN', 0, 0, 1);

      CREATE TABLE IF NOT EXISTS admin_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        market_cap_limits_json TEXT NOT NULL,
        market_cap_rank_cutoffs_json TEXT NOT NULL,
        capital_allocation_mode TEXT NOT NULL DEFAULT 'CONSOLIDATED'
          CHECK (capital_allocation_mode IN ('CONSOLIDATED', 'PER_ACCOUNT')),
        broker_execution_mode TEXT NOT NULL DEFAULT 'PAYLOAD_CSV'
          CHECK (broker_execution_mode IN ('PAYLOAD_CSV', 'KITE_OAUTH')),
        risk_management_enabled INTEGER NOT NULL DEFAULT 1,
        custom_action_filters_json TEXT NOT NULL DEFAULT '[]',
        c_scr_min_trigger_pct REAL NOT NULL DEFAULT 0.1,
        strategy_list_matrix_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      INSERT OR IGNORE INTO admin_config (
        id,
        market_cap_limits_json,
        market_cap_rank_cutoffs_json,
        capital_allocation_mode,
        broker_execution_mode,
        risk_management_enabled,
        custom_action_filters_json,
        c_scr_min_trigger_pct,
        strategy_list_matrix_json,
        updated_at
      ) VALUES (
        1,
        '${defaultLimitsJson}',
        '${defaultCutoffsJson}',
        'CONSOLIDATED',
        'PAYLOAD_CSV',
        1,
        '[]',
        0.1,
        '{}',
        '${initialTimestamp}'
      );

      CREATE TABLE IF NOT EXISTS opportunities (
        trade_uuid TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        ticker TEXT NOT NULL,
        company_name TEXT NOT NULL DEFAULT '',
        list_universe TEXT NOT NULL DEFAULT 'OTHER',
        market_cap_tier TEXT,
        market_cap_rank INTEGER,
        abcd_stage TEXT NOT NULL DEFAULT 'NONE',
        strategy TEXT NOT NULL DEFAULT '',
        limit_price REAL,
        target_price REAL,
        cmp REAL,
        today_pct REAL,
        ath_price REAL,
        ath_date TEXT,
        user_conviction INTEGER NOT NULL DEFAULT 5,
        action_filter TEXT NOT NULL DEFAULT 'Hold',
        last_review_date TEXT,
        source TEXT NOT NULL DEFAULT 'MANUAL',
        gtt_status TEXT NOT NULL DEFAULT 'NONE',
        analysis_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_opportunities_ticker ON opportunities(ticker);
      CREATE INDEX IF NOT EXISTS idx_opportunities_account ON opportunities(account_id);

      CREATE TABLE IF NOT EXISTS open_trades (
        trade_uuid TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        ticker TEXT NOT NULL,
        company_name TEXT NOT NULL DEFAULT '',
        list_universe TEXT NOT NULL DEFAULT 'OTHER',
        market_cap_tier TEXT,
        abcd_stage TEXT NOT NULL DEFAULT 'NONE',
        strategy TEXT NOT NULL DEFAULT '',
        buy_date TEXT NOT NULL,
        buy_price REAL NOT NULL,
        qty REAL NOT NULL,
        remaining_qty REAL NOT NULL,
        target_price REAL,
        cmp REAL,
        today_pct REAL,
        ath_price REAL,
        gtt_sell_status TEXT NOT NULL DEFAULT 'NONE',
        gtt_sell_price REAL,
        action_filter TEXT NOT NULL DEFAULT 'Hold',
        last_review_date TEXT,
        source TEXT NOT NULL DEFAULT 'MANUAL',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_open_trades_ticker ON open_trades(ticker);
      CREATE INDEX IF NOT EXISTS idx_open_trades_account ON open_trades(account_id);

      CREATE TABLE IF NOT EXISTS closed_trades (
        trade_uuid TEXT PRIMARY KEY,
        parent_trade_uuid TEXT NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        ticker TEXT NOT NULL,
        strategy TEXT NOT NULL DEFAULT '',
        list_universe TEXT NOT NULL DEFAULT 'OTHER',
        buy_date TEXT NOT NULL,
        buy_price REAL NOT NULL,
        sell_date TEXT NOT NULL,
        sell_price REAL NOT NULL,
        qty REAL NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('PARTIAL_BOOKED', 'FULLY_BOOKED')),
        realized_pnl_inr REAL NOT NULL,
        realized_pct REAL NOT NULL,
        annualized_pct REAL NOT NULL,
        fy_month TEXT NOT NULL,
        cmp_at_view REAL,
        created_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_closed_trades_parent ON closed_trades(parent_trade_uuid);
      CREATE INDEX IF NOT EXISTS idx_closed_trades_account ON closed_trades(account_id);
      CREATE INDEX IF NOT EXISTS idx_closed_trades_fy ON closed_trades(fy_month);

      CREATE TABLE IF NOT EXISTS journal_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticker TEXT NOT NULL,
        trade_uuid TEXT,
        account_id TEXT REFERENCES accounts(id),
        note_type TEXT NOT NULL DEFAULT 'GENERAL',
        content TEXT NOT NULL,
        author TEXT NOT NULL DEFAULT 'USER',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_journal_notes_ticker ON journal_notes(ticker);
      CREATE INDEX IF NOT EXISTS idx_journal_notes_trade_uuid ON journal_notes(trade_uuid);

      CREATE TABLE IF NOT EXISTS gtt_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trade_uuid TEXT,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        ticker TEXT NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
        trigger_price REAL NOT NULL,
        limit_price REAL NOT NULL,
        qty REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'PLANNED'
          CHECK (status IN ('PLANNED', 'PLACED', 'TRIGGERED', 'CANCELLED')),
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_gtt_orders_account ON gtt_orders(account_id);
      CREATE INDEX IF NOT EXISTS idx_gtt_orders_ticker ON gtt_orders(ticker);

      CREATE TABLE IF NOT EXISTS broker_executions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        broker TEXT NOT NULL,
        trade_id TEXT NOT NULL,
        order_id TEXT,
        ticker TEXT NOT NULL,
        raw_symbol TEXT NOT NULL,
        side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
        qty REAL NOT NULL,
        price REAL NOT NULL,
        trade_date TEXT NOT NULL,
        exchange TEXT NOT NULL DEFAULT 'NSE',
        is_transfer INTEGER NOT NULL DEFAULT 0,
        is_discrepant INTEGER NOT NULL DEFAULT 0,
        linked_trade_uuid TEXT,
        created_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_broker_exec_dedup
        ON broker_executions(account_id, broker, trade_id, side, ticker, trade_date);
      CREATE INDEX IF NOT EXISTS idx_broker_exec_ticker
        ON broker_executions(account_id, ticker, trade_date);
    `);

    // Safe forward-compatible column migrations for existing DBs
    this.ensureColumn("accounts", "is_archived", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("opportunities", "target_alloc_pct", "REAL");
    this.ensureColumn("open_trades", "is_transfer", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("open_trades", "is_discrepant", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("closed_trades", "is_transfer", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("closed_trades", "is_discrepant", "INTEGER NOT NULL DEFAULT 0");

    // Ensure KITE_MOTHER exists and DHAN_FATHER defaults to archived/historical
    this.db.exec(`
      INSERT OR IGNORE INTO accounts (id, name, broker, capital_base_inr, available_cash_inr, is_active, is_archived)
      VALUES
        ('KITE_MOTHER', 'Mother Kite', 'KITE', 0, 0, 1, 0);
      UPDATE accounts SET is_active = 0, is_archived = 1 WHERE id = 'DHAN_FATHER' AND is_archived = 0;
    `);
  }

  // --- Accounts ---

  getAccounts(includeInactive = true): Account[] {
    const sql = includeInactive
      ? `SELECT * FROM accounts ORDER BY id ASC`
      : `SELECT * FROM accounts WHERE is_active = 1 ORDER BY id ASC`;
    const rows = this.db.prepare(sql).all() as SqlRow[];
    return rows.map(mapAccountRow);
  }

  upsertAccount(account: Account): Account {
    this.db
      .prepare(
        `
        INSERT INTO accounts (id, name, broker, capital_base_inr, available_cash_inr, is_active, is_archived)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          broker = excluded.broker,
          capital_base_inr = excluded.capital_base_inr,
          available_cash_inr = excluded.available_cash_inr,
          is_active = excluded.is_active,
          is_archived = excluded.is_archived
        `,
      )
      .run(
        account.id,
        account.name,
        account.broker,
        account.capitalBaseInr,
        account.availableCashInr,
        account.isActive ? 1 : 0,
        account.isArchived ? 1 : 0,
      );

    const row = this.db
      .prepare(`SELECT * FROM accounts WHERE id = ?`)
      .get(account.id) as SqlRow;
    return mapAccountRow(row);
  }

  // --- Admin Config ---

  getAdminConfig(): AdminConfig {
    const row = this.db
      .prepare(`SELECT * FROM admin_config WHERE id = 1`)
      .get() as SqlRow;
    return mapAdminConfigRow(row);
  }

  updateAdminConfig(patch: Partial<AdminConfig>): AdminConfig {
    const current = this.getAdminConfig();
    const next: AdminConfig = {
      marketCapLimits: patch.marketCapLimits ?? current.marketCapLimits,
      marketCapRankCutoffs:
        patch.marketCapRankCutoffs ?? current.marketCapRankCutoffs,
      capitalAllocationMode:
        patch.capitalAllocationMode ?? current.capitalAllocationMode,
      brokerExecutionMode:
        patch.brokerExecutionMode ?? current.brokerExecutionMode,
      riskManagementEnabled:
        patch.riskManagementEnabled ?? current.riskManagementEnabled,
      customActionFilters:
        patch.customActionFilters ?? current.customActionFilters,
      cScrMinTriggerPct: patch.cScrMinTriggerPct ?? current.cScrMinTriggerPct,
      strategyListMatrix:
        patch.strategyListMatrix ?? current.strategyListMatrix,
      updatedAt: patch.updatedAt ?? nowIso(),
    };

    this.db
      .prepare(
        `
        UPDATE admin_config
        SET
          market_cap_limits_json = ?,
          market_cap_rank_cutoffs_json = ?,
          capital_allocation_mode = ?,
          broker_execution_mode = ?,
          risk_management_enabled = ?,
          custom_action_filters_json = ?,
          c_scr_min_trigger_pct = ?,
          strategy_list_matrix_json = ?,
          updated_at = ?
        WHERE id = 1
        `,
      )
      .run(
        JSON.stringify(next.marketCapLimits),
        JSON.stringify(next.marketCapRankCutoffs),
        next.capitalAllocationMode,
        next.brokerExecutionMode,
        next.riskManagementEnabled ? 1 : 0,
        JSON.stringify(next.customActionFilters),
        next.cScrMinTriggerPct,
        JSON.stringify(next.strategyListMatrix),
        next.updatedAt,
      );

    return this.getAdminConfig();
  }

  // --- Opportunities ---

  listOpportunities(options?: {
    includeDeleted?: boolean;
    accountId?: AccountId;
  }): Opportunity[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (!options?.includeDeleted) {
      conditions.push("deleted_at IS NULL");
    }
    if (options?.accountId) {
      conditions.push("account_id = ?");
      params.push(options.accountId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM opportunities ${whereClause} ORDER BY updated_at DESC, created_at DESC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapOpportunityRow);
  }

  upsertOpportunity(opportunity: Opportunity): Opportunity {
    const timestamp = nowIso();
    const createdAt = opportunity.createdAt || timestamp;
    const updatedAt = opportunity.updatedAt || timestamp;

    this.db
      .prepare(
        `
        INSERT INTO opportunities (
          trade_uuid, account_id, ticker, company_name, list_universe,
          market_cap_tier, market_cap_rank, abcd_stage, strategy,
          limit_price, target_price, target_alloc_pct, cmp, today_pct, ath_price, ath_date,
          user_conviction, action_filter, last_review_date, source,
          gtt_status, analysis_notes, created_at, updated_at, deleted_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(trade_uuid) DO UPDATE SET
          account_id = excluded.account_id,
          ticker = excluded.ticker,
          company_name = excluded.company_name,
          list_universe = excluded.list_universe,
          market_cap_tier = excluded.market_cap_tier,
          market_cap_rank = excluded.market_cap_rank,
          abcd_stage = excluded.abcd_stage,
          strategy = excluded.strategy,
          limit_price = excluded.limit_price,
          target_price = excluded.target_price,
          target_alloc_pct = excluded.target_alloc_pct,
          cmp = excluded.cmp,
          today_pct = excluded.today_pct,
          ath_price = excluded.ath_price,
          ath_date = excluded.ath_date,
          user_conviction = excluded.user_conviction,
          action_filter = excluded.action_filter,
          last_review_date = excluded.last_review_date,
          source = excluded.source,
          gtt_status = excluded.gtt_status,
          analysis_notes = excluded.analysis_notes,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        `,
      )
      .run(
        opportunity.tradeUuid,
        opportunity.accountId,
        opportunity.ticker,
        opportunity.companyName,
        opportunity.listUniverse,
        opportunity.marketCapTier,
        opportunity.marketCapRank,
        opportunity.abcdStage,
        opportunity.strategy,
        opportunity.limitPrice,
        opportunity.targetPrice,
        opportunity.targetAllocPct ?? null,
        opportunity.cmp,
        opportunity.todayPct,
        opportunity.athPrice,
        opportunity.athDate,
        opportunity.userConviction,
        opportunity.actionFilter,
        opportunity.lastReviewDate,
        opportunity.source,
        opportunity.gttStatus,
        opportunity.analysisNotes,
        createdAt,
        updatedAt,
        opportunity.deletedAt,
      );

    const row = this.db
      .prepare(`SELECT * FROM opportunities WHERE trade_uuid = ?`)
      .get(opportunity.tradeUuid) as SqlRow;
    return mapOpportunityRow(row);
  }

  // --- Open Trades (Non-FIFO Line Items) ---

  listOpenTrades(options?: {
    includeDeleted?: boolean;
    accountId?: AccountId;
  }): OpenTrade[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (!options?.includeDeleted) {
      conditions.push("deleted_at IS NULL");
    }
    if (options?.accountId) {
      conditions.push("account_id = ?");
      params.push(options.accountId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM open_trades ${whereClause} ORDER BY buy_date DESC, created_at DESC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapOpenTradeRow);
  }

  upsertOpenTrade(trade: OpenTrade): OpenTrade {
    const timestamp = nowIso();
    const createdAt = trade.createdAt || timestamp;
    const updatedAt = trade.updatedAt || timestamp;

    this.db
      .prepare(
        `
        INSERT INTO open_trades (
          trade_uuid, account_id, ticker, company_name, list_universe,
          market_cap_tier, abcd_stage, strategy, buy_date, buy_price,
          qty, remaining_qty, target_price, cmp, today_pct, ath_price,
          gtt_sell_status, gtt_sell_price, action_filter, last_review_date,
          source, is_transfer, is_discrepant, created_at, updated_at, deleted_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(trade_uuid) DO UPDATE SET
          account_id = excluded.account_id,
          ticker = excluded.ticker,
          company_name = excluded.company_name,
          list_universe = excluded.list_universe,
          market_cap_tier = excluded.market_cap_tier,
          abcd_stage = excluded.abcd_stage,
          strategy = excluded.strategy,
          buy_date = excluded.buy_date,
          buy_price = excluded.buy_price,
          qty = excluded.qty,
          remaining_qty = excluded.remaining_qty,
          target_price = excluded.target_price,
          cmp = excluded.cmp,
          today_pct = excluded.today_pct,
          ath_price = excluded.ath_price,
          gtt_sell_status = excluded.gtt_sell_status,
          gtt_sell_price = excluded.gtt_sell_price,
          action_filter = excluded.action_filter,
          last_review_date = excluded.last_review_date,
          source = excluded.source,
          is_transfer = excluded.is_transfer,
          is_discrepant = excluded.is_discrepant,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at
        `,
      )
      .run(
        trade.tradeUuid,
        trade.accountId,
        trade.ticker,
        trade.companyName,
        trade.listUniverse,
        trade.marketCapTier,
        trade.abcdStage,
        trade.strategy,
        trade.buyDate,
        trade.buyPrice,
        trade.qty,
        trade.remainingQty,
        trade.targetPrice,
        trade.cmp,
        trade.todayPct,
        trade.athPrice,
        trade.gttSellStatus,
        trade.gttSellPrice,
        trade.actionFilter,
        trade.lastReviewDate,
        trade.source,
        trade.isTransfer ? 1 : 0,
        trade.isDiscrepant ? 1 : 0,
        createdAt,
        updatedAt,
        trade.deletedAt,
      );

    const row = this.db
      .prepare(`SELECT * FROM open_trades WHERE trade_uuid = ?`)
      .get(trade.tradeUuid) as SqlRow;
    return mapOpenTradeRow(row);
  }

  // --- Closed Trades ---

  listClosedTrades(options?: {
    includeDeleted?: boolean;
    accountId?: AccountId;
  }): ClosedTrade[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (!options?.includeDeleted) {
      conditions.push("deleted_at IS NULL");
    }
    if (options?.accountId) {
      conditions.push("account_id = ?");
      params.push(options.accountId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM closed_trades ${whereClause} ORDER BY sell_date DESC, created_at DESC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapClosedTradeRow);
  }

  insertClosedTrade(trade: ClosedTrade): ClosedTrade {
    const createdAt = trade.createdAt || nowIso();

    this.db
      .prepare(
        `
        INSERT INTO closed_trades (
          trade_uuid, parent_trade_uuid, account_id, ticker, strategy,
          list_universe, buy_date, buy_price, sell_date, sell_price,
          qty, status, realized_pnl_inr, realized_pct, annualized_pct,
          fy_month, cmp_at_view, is_transfer, is_discrepant, created_at, deleted_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        trade.tradeUuid,
        trade.parentTradeUuid,
        trade.accountId,
        trade.ticker,
        trade.strategy,
        trade.listUniverse,
        trade.buyDate,
        trade.buyPrice,
        trade.sellDate,
        trade.sellPrice,
        trade.qty,
        trade.status,
        trade.realizedPnlInr,
        trade.realizedPct,
        trade.annualizedPct,
        trade.fyMonth,
        trade.cmpAtView,
        trade.isTransfer ? 1 : 0,
        trade.isDiscrepant ? 1 : 0,
        createdAt,
        trade.deletedAt,
      );

    const row = this.db
      .prepare(`SELECT * FROM closed_trades WHERE trade_uuid = ?`)
      .get(trade.tradeUuid) as SqlRow;
    return mapClosedTradeRow(row);
  }

  // --- Journal Notes (Append-Only) ---

  listJournalNotes(filter?: {
    ticker?: string;
    tradeUuid?: string;
    accountId?: AccountId;
  }): JournalNote[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter?.ticker) {
      conditions.push("ticker = ?");
      params.push(filter.ticker);
    }
    if (filter?.tradeUuid) {
      conditions.push("trade_uuid = ?");
      params.push(filter.tradeUuid);
    }
    if (filter?.accountId) {
      conditions.push("account_id = ?");
      params.push(filter.accountId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM journal_notes ${whereClause} ORDER BY created_at DESC, id DESC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapJournalNoteRow);
  }

  addJournalNote(note: CreateJournalNoteInput): JournalNote {
    const createdAt = note.createdAt || nowIso();
    const result = this.db
      .prepare(
        `
        INSERT INTO journal_notes (
          ticker, trade_uuid, account_id, note_type, content, author, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        note.ticker,
        note.tradeUuid,
        note.accountId,
        note.noteType,
        note.content,
        note.author,
        createdAt,
      );

    const insertedId = Number(result.lastInsertRowid);
    const row = this.db
      .prepare(`SELECT * FROM journal_notes WHERE id = ?`)
      .get(insertedId) as SqlRow;
    return mapJournalNoteRow(row);
  }

  // --- GTT Orders ---

  listGttOrders(filter?: {
    accountId?: AccountId;
    status?: GttOrderStatus;
    ticker?: string;
  }): GttOrder[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter?.accountId) {
      conditions.push("account_id = ?");
      params.push(filter.accountId);
    }
    if (filter?.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }
    if (filter?.ticker) {
      conditions.push("ticker = ?");
      params.push(filter.ticker);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM gtt_orders ${whereClause} ORDER BY updated_at DESC, id DESC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapGttOrderRow);
  }

  upsertGttOrder(order: UpsertGttOrderInput): GttOrder {
    const timestamp = nowIso();
    const createdAt = order.createdAt || timestamp;
    const updatedAt = order.updatedAt || timestamp;

    if (typeof order.id === "number") {
      this.db
        .prepare(
          `
          INSERT INTO gtt_orders (
            id, trade_uuid, account_id, ticker, side,
            trigger_price, limit_price, qty, status, payload_json,
            created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            trade_uuid = excluded.trade_uuid,
            account_id = excluded.account_id,
            ticker = excluded.ticker,
            side = excluded.side,
            trigger_price = excluded.trigger_price,
            limit_price = excluded.limit_price,
            qty = excluded.qty,
            status = excluded.status,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
          `,
        )
        .run(
          order.id,
          order.tradeUuid,
          order.accountId,
          order.ticker,
          order.side,
          order.triggerPrice,
          order.limitPrice,
          order.qty,
          order.status,
          order.payloadJson,
          createdAt,
          updatedAt,
        );

      const row = this.db
        .prepare(`SELECT * FROM gtt_orders WHERE id = ?`)
        .get(order.id) as SqlRow;
      return mapGttOrderRow(row);
    }

    const result = this.db
      .prepare(
        `
        INSERT INTO gtt_orders (
          trade_uuid, account_id, ticker, side,
          trigger_price, limit_price, qty, status, payload_json,
          created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        order.tradeUuid,
        order.accountId,
        order.ticker,
        order.side,
        order.triggerPrice,
        order.limitPrice,
        order.qty,
        order.status,
        order.payloadJson,
        createdAt,
        updatedAt,
      );

    const insertedId = Number(result.lastInsertRowid);
    const row = this.db
      .prepare(`SELECT * FROM gtt_orders WHERE id = ?`)
      .get(insertedId) as SqlRow;
    return mapGttOrderRow(row);
  }

  // --- Immutable Broker Executions Ledger ---

  insertBrokerExecutions(
    executions: CreateBrokerExecutionInput[],
  ): { inserted: number; skippedDuplicates: number } {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO broker_executions (
        account_id, broker, trade_id, order_id, ticker, raw_symbol,
        side, qty, price, trade_date, exchange, is_transfer,
        is_discrepant, linked_trade_uuid, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let inserted = 0;
    let skippedDuplicates = 0;
    const timestamp = nowIso();

    for (const exec of executions) {
      const result = stmt.run(
        exec.accountId,
        exec.broker,
        exec.tradeId,
        exec.orderId,
        exec.ticker,
        exec.rawSymbol,
        exec.side,
        exec.qty,
        exec.price,
        exec.tradeDate,
        exec.exchange || "NSE",
        exec.isTransfer ? 1 : 0,
        exec.isDiscrepant ? 1 : 0,
        exec.linkedTradeUuid,
        exec.createdAt || timestamp,
      );
      if (Number(result.changes) > 0) {
        inserted += 1;
      } else {
        skippedDuplicates += 1;
      }
    }

    return { inserted, skippedDuplicates };
  }

  listBrokerExecutions(filter?: {
    accountId?: AccountId;
    ticker?: string;
    includeTransfers?: boolean;
  }): BrokerExecution[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter?.accountId) {
      conditions.push("account_id = ?");
      params.push(filter.accountId);
    }
    if (filter?.ticker) {
      conditions.push("ticker = ?");
      params.push(filter.ticker);
    }
    if (filter?.includeTransfers === false) {
      conditions.push("is_transfer = 0");
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(
        `SELECT * FROM broker_executions ${whereClause} ORDER BY trade_date ASC, id ASC`,
      )
      .all(...params) as SqlRow[];

    return rows.map(mapBrokerExecutionRow);
  }
}
