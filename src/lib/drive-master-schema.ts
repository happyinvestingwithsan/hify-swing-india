import { IndianJournalRepository } from "./sqlite-repository";
import {
  Account,
  AccountId,
  AdminConfig,
  BrokerType,
  ClosedTrade,
  ClosedTradeStatus,
  OpenTrade,
  Opportunity,
} from "./types";

export const MASTER_SCHEMA_VERSION = "1.0.0" as const;
export const MASTER_APP_IDENTIFIER = "hify_indian_stocks_journal" as const;

export type TimestampValue = number | string;

export interface CrdtRecordMetadata {
  updated_at: TimestampValue;
  deleted_at: string | null;
  version_clock: number;
}

export interface MasterSyncState {
  sheet_head_revision: string | null;
  sheet_last_sync_timestamp: TimestampValue | null;
  last_synced_hash: string | null;
}

export interface MasterUserSettings {
  default_account_id: AccountId;
  base_currency: "INR";
  sync_frequency_seconds: number;
  admin_config: AdminConfig;
}

export interface MasterAccountRecord extends CrdtRecordMetadata {
  id: AccountId;
  name: string;
  broker: BrokerType;
  capital_base_inr: number;
  available_cash_inr: number;
  is_active: boolean;
}

export interface MasterTradeRecord extends CrdtRecordMetadata {
  id: string;
  trade_uuid: string;
  account_id: AccountId;
  symbol: string;
  exchange: "NSE";
  asset_class: "EQUITY";
  direction: "LONG";
  lot_kind: "OPEN" | "CLOSED";
  status: "OPEN" | ClosedTradeStatus;
  created_at: string;
  open_trade?: OpenTrade;
  closed_trade?: ClosedTrade;
}

export interface MasterOpportunityRecord extends CrdtRecordMetadata {
  id: string;
  trade_uuid: string;
  account_id: AccountId;
  symbol: string;
  exchange: "NSE";
  created_at: string;
  opportunity: Opportunity;
}

export interface MasterStockNoteRecord extends CrdtRecordMetadata {
  id: string;
  ticker: string;
  trade_uuid: string | null;
  account_id: AccountId | null;
  note_type: string;
  content: string;
  author: string;
  created_at: string;
}

export interface MasterJournalV1 {
  schema_version: typeof MASTER_SCHEMA_VERSION;
  app_identifier: typeof MASTER_APP_IDENTIFIER;
  last_modified: TimestampValue;
  client_device_id: string;
  linked_sheet_id: string | null;
  user_settings: MasterUserSettings;
  accounts: Record<string, MasterAccountRecord>;
  trades: Record<string, MasterTradeRecord>;
  opportunities: Record<string, MasterOpportunityRecord>;
  stock_notes: Record<string, MasterStockNoteRecord[]>;
  sync_state: MasterSyncState;
}

export interface SerializeMasterOptions {
  clientDeviceId?: string;
  linkedSheetId?: string | null;
  syncState?: MasterSyncState;
}

export interface ApplyMasterJsonResult {
  accountsApplied: number;
  opportunitiesApplied: number;
  openTradesApplied: number;
  closedTradesApplied: number;
  notesApplied: number;
  tombstonesPreserved: number;
}

function normalizeNseKey(ticker: string): string {
  const clean = ticker.trim().toUpperCase();
  return clean.startsWith("NSE:") ? clean : `NSE:${clean}`;
}

function noteSignature(input: {
  ticker: string;
  tradeUuid: string | null;
  accountId: AccountId | null;
  noteType: string;
  author: string;
  createdAt: string;
  content: string;
}): string {
  return [
    input.ticker,
    input.tradeUuid ?? "",
    input.accountId ?? "",
    input.noteType,
    input.author,
    input.createdAt,
    input.content,
  ].join("|");
}

export function serializeJournalToMasterJson(
  repo: IndianJournalRepository,
  options?: SerializeMasterOptions,
): MasterJournalV1 {
  const nowMs = Date.now();
  const accountsList = repo.getAccounts(true);
  const adminConfig = repo.getAdminConfig();
  const opportunitiesList = repo.listOpportunities({ includeDeleted: true });
  const openTradesList = repo.listOpenTrades({ includeDeleted: true });
  const closedTradesList = repo.listClosedTrades({ includeDeleted: true });
  const notesList = repo.listJournalNotes();

  const accounts: Record<string, MasterAccountRecord> = {};
  for (const acc of accountsList) {
    accounts[acc.id] = {
      id: acc.id,
      name: acc.name,
      broker: acc.broker,
      capital_base_inr: acc.capitalBaseInr,
      available_cash_inr: acc.availableCashInr,
      is_active: acc.isActive,
      updated_at: adminConfig.updatedAt || nowMs,
      deleted_at: null,
      version_clock: 1,
    };
  }

  const opportunities: Record<string, MasterOpportunityRecord> = {};
  for (const opp of opportunitiesList) {
    opportunities[opp.tradeUuid] = {
      id: opp.tradeUuid,
      trade_uuid: opp.tradeUuid,
      account_id: opp.accountId,
      symbol: opp.ticker,
      exchange: "NSE",
      created_at: opp.createdAt,
      updated_at: opp.updatedAt,
      deleted_at: opp.deletedAt,
      version_clock: 1,
      opportunity: { ...opp },
    };
  }

  // Non-FIFO preservation: every open and closed lot is keyed by its own tradeUuid.
  const trades: Record<string, MasterTradeRecord> = {};
  for (const openTrade of openTradesList) {
    trades[openTrade.tradeUuid] = {
      id: openTrade.tradeUuid,
      trade_uuid: openTrade.tradeUuid,
      account_id: openTrade.accountId,
      symbol: openTrade.ticker,
      exchange: "NSE",
      asset_class: "EQUITY",
      direction: "LONG",
      lot_kind: "OPEN",
      status: "OPEN",
      created_at: openTrade.createdAt,
      updated_at: openTrade.updatedAt,
      deleted_at: openTrade.deletedAt,
      version_clock: 1,
      open_trade: { ...openTrade },
    };
  }

  for (const closedTrade of closedTradesList) {
    trades[closedTrade.tradeUuid] = {
      id: closedTrade.tradeUuid,
      trade_uuid: closedTrade.tradeUuid,
      account_id: closedTrade.accountId,
      symbol: closedTrade.ticker,
      exchange: "NSE",
      asset_class: "EQUITY",
      direction: "LONG",
      lot_kind: "CLOSED",
      status: closedTrade.status,
      created_at: closedTrade.createdAt,
      updated_at: closedTrade.deletedAt ?? closedTrade.createdAt,
      deleted_at: closedTrade.deletedAt,
      version_clock: 1,
      closed_trade: { ...closedTrade },
    };
  }

  const stockNotes: Record<string, MasterStockNoteRecord[]> = {};
  for (const note of notesList) {
    const key = normalizeNseKey(note.ticker);
    if (!stockNotes[key]) {
      stockNotes[key] = [];
    }
    stockNotes[key].push({
      id: `sn_${note.id}`,
      ticker: note.ticker,
      trade_uuid: note.tradeUuid,
      account_id: note.accountId,
      note_type: note.noteType,
      content: note.content,
      author: note.author,
      created_at: note.createdAt,
      updated_at: note.createdAt,
      deleted_at: null,
      version_clock: 1,
    });
  }

  const defaultAccount =
    accountsList.find((acc) => acc.isActive)?.id ??
    accountsList[0]?.id ??
    "KITE_SELF";

  return {
    schema_version: MASTER_SCHEMA_VERSION,
    app_identifier: MASTER_APP_IDENTIFIER,
    last_modified: nowMs,
    client_device_id: options?.clientDeviceId ?? "hify_indian_stocks_local",
    linked_sheet_id: options?.linkedSheetId ?? null,
    user_settings: {
      default_account_id: defaultAccount,
      base_currency: "INR",
      sync_frequency_seconds: 60,
      admin_config: {
        ...adminConfig,
        marketCapLimits: { ...adminConfig.marketCapLimits },
        marketCapRankCutoffs: { ...adminConfig.marketCapRankCutoffs },
        customActionFilters: [...adminConfig.customActionFilters],
        strategyListMatrix: { ...adminConfig.strategyListMatrix },
      },
    },
    accounts,
    trades,
    opportunities,
    stock_notes: stockNotes,
    sync_state: options?.syncState ?? {
      sheet_head_revision: null,
      sheet_last_sync_timestamp: null,
      last_synced_hash: null,
    },
  };
}

export function applyMasterJsonToRepository(
  repo: IndianJournalRepository,
  master: MasterJournalV1,
): ApplyMasterJsonResult {
  if (master.schema_version !== MASTER_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported Master JSON schema_version: ${String(master.schema_version)}`,
    );
  }
  if (master.app_identifier !== MASTER_APP_IDENTIFIER) {
    throw new Error(
      `Unexpected Master JSON app_identifier: ${String(master.app_identifier)}`,
    );
  }

  let accountsApplied = 0;
  let opportunitiesApplied = 0;
  let openTradesApplied = 0;
  let closedTradesApplied = 0;
  let notesApplied = 0;
  let tombstonesPreserved = 0;

  if (master.user_settings?.admin_config) {
    repo.updateAdminConfig(master.user_settings.admin_config);
  }

  for (const accRecord of Object.values(master.accounts ?? {})) {
    const isDeleted = accRecord.deleted_at !== null;
    if (isDeleted) {
      tombstonesPreserved += 1;
    }
    const account: Account = {
      id: accRecord.id,
      name: accRecord.name,
      broker: accRecord.broker,
      capitalBaseInr: accRecord.capital_base_inr,
      availableCashInr: accRecord.available_cash_inr,
      isActive: isDeleted ? false : accRecord.is_active,
    };
    repo.upsertAccount(account);
    accountsApplied += 1;
  }

  for (const oppRecord of Object.values(master.opportunities ?? {})) {
    const deletedAt = oppRecord.deleted_at ?? oppRecord.opportunity.deletedAt ?? null;
    const opportunity: Opportunity = {
      ...oppRecord.opportunity,
      tradeUuid: oppRecord.trade_uuid || oppRecord.opportunity.tradeUuid,
      deletedAt,
    };
    repo.upsertOpportunity(opportunity);
    opportunitiesApplied += 1;
    if (deletedAt !== null) {
      tombstonesPreserved += 1;
    }
  }

  const existingClosedUuids = new Set(
    repo.listClosedTrades({ includeDeleted: true }).map((t) => t.tradeUuid),
  );

  for (const tradeRecord of Object.values(master.trades ?? {})) {
    if (tradeRecord.lot_kind === "OPEN" && tradeRecord.open_trade) {
      const deletedAt =
        tradeRecord.deleted_at ?? tradeRecord.open_trade.deletedAt ?? null;
      const openTrade: OpenTrade = {
        ...tradeRecord.open_trade,
        tradeUuid: tradeRecord.trade_uuid || tradeRecord.open_trade.tradeUuid,
        deletedAt,
      };
      repo.upsertOpenTrade(openTrade);
      openTradesApplied += 1;
      if (deletedAt !== null) {
        tombstonesPreserved += 1;
      }
    } else if (tradeRecord.lot_kind === "CLOSED" && tradeRecord.closed_trade) {
      const deletedAt =
        tradeRecord.deleted_at ?? tradeRecord.closed_trade.deletedAt ?? null;
      const closedTrade: ClosedTrade = {
        ...tradeRecord.closed_trade,
        tradeUuid: tradeRecord.trade_uuid || tradeRecord.closed_trade.tradeUuid,
        deletedAt,
      };
      if (!existingClosedUuids.has(closedTrade.tradeUuid)) {
        repo.insertClosedTrade(closedTrade);
        existingClosedUuids.add(closedTrade.tradeUuid);
      }
      closedTradesApplied += 1;
      if (deletedAt !== null) {
        tombstonesPreserved += 1;
      }
    }
  }

  const existingNoteKeys = new Set(
    repo.listJournalNotes().map((n) => noteSignature(n)),
  );

  for (const noteList of Object.values(master.stock_notes ?? {})) {
    for (const note of noteList) {
      if (note.deleted_at !== null) {
        tombstonesPreserved += 1;
        continue;
      }
      const sig = noteSignature({
        ticker: note.ticker,
        tradeUuid: note.trade_uuid,
        accountId: note.account_id,
        noteType: note.note_type,
        author: note.author,
        createdAt: note.created_at,
        content: note.content,
      });
      if (!existingNoteKeys.has(sig)) {
        repo.addJournalNote({
          ticker: note.ticker,
          tradeUuid: note.trade_uuid,
          accountId: note.account_id,
          noteType: note.note_type,
          content: note.content,
          author: note.author,
          createdAt: note.created_at,
        });
        existingNoteKeys.add(sig);
        notesApplied += 1;
      }
    }
  }

  return {
    accountsApplied,
    opportunitiesApplied,
    openTradesApplied,
    closedTradesApplied,
    notesApplied,
    tombstonesPreserved,
  };
}
