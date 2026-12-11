export type BrokerType = "KITE" | "DHAN" | "GROWW" | "ANGEL";

export const ACCOUNT_IDS = [
  "KITE_SELF",
  "KITE_FATHER",
  "KITE_MOTHER",
  "DHAN_FATHER",
] as const;

export type AccountId = (typeof ACCOUNT_IDS)[number];

export function isValidAccountId(value: unknown): value is AccountId {
  return typeof value === "string" && (ACCOUNT_IDS as readonly string[]).includes(value);
}

export const ACCOUNT_LABELS: Record<AccountId, string> = {
  KITE_SELF: "Kite - Self",
  KITE_FATHER: "Kite - Father",
  KITE_MOTHER: "Kite - Mother",
  DHAN_FATHER: "Dhan - Father (Archived)",
};

export interface Account {
  id: AccountId;
  name: string;
  broker: BrokerType;
  capitalBaseInr: number;
  availableCashInr: number;
  isActive: boolean;
  isArchived?: boolean;
}

export type MarketCapTier = "LARGE" | "MID" | "SMALL" | "MICRO";

export const DEFAULT_MARKET_CAP_LIMITS: Record<MarketCapTier, number> = {
  LARGE: 5.0,
  MID: 3.0,
  SMALL: 1.5,
  MICRO: 1.0,
};

export interface MarketCapRankCutoffs {
  LARGE: number;
  MID: number;
  SMALL: number;
}

export const DEFAULT_MARKET_CAP_RANK_CUTOFFS: MarketCapRankCutoffs = {
  LARGE: 100,
  MID: 250,
  SMALL: 500,
};

export type ListUniverse = "F40" | "E40" | "S200" | "OTHER";

export const LIST_UNIVERSE_PRIORITY: Record<ListUniverse, number> = {
  F40: 1,
  E40: 2,
  S200: 3,
  OTHER: 4,
};

export type AbcdStage = "A" | "B" | "C" | "D" | "NONE";

export type SignalSource = "HIFY_SIGNALS" | "TV_EXTENSION" | "MANUAL" | "EXCEL";

export type BrokerExecutionMode = "PAYLOAD_CSV" | "KITE_OAUTH";

export type CapitalAllocationMode = "CONSOLIDATED" | "PER_ACCOUNT";

export const DEFAULT_ACTION_FILTERS = [
  "GTT Ready",
  "Sell @ Target",
  "Missing CMP",
  "Review Due",
  "Hold",
] as const;

export type ActionFilterStatus = string;

export type GttStatus = "NONE" | "PLANNED" | "PLACED" | "TRIGGERED" | "CANCELLED";

export type GttOrderStatus = "PLANNED" | "PLACED" | "TRIGGERED" | "CANCELLED";

export interface AdminConfig {
  marketCapLimits: Record<MarketCapTier, number>;
  marketCapRankCutoffs: MarketCapRankCutoffs;
  capitalAllocationMode: CapitalAllocationMode;
  brokerExecutionMode: BrokerExecutionMode;
  riskManagementEnabled: boolean;
  customActionFilters: string[];
  cScrMinTriggerPct: number;
  strategyListMatrix: Record<string, ListUniverse[]>;
  updatedAt: string;
}

export interface Opportunity {
  tradeUuid: string;
  accountId: AccountId;
  ticker: string;
  companyName: string;
  listUniverse: ListUniverse;
  marketCapTier: MarketCapTier | null;
  marketCapRank: number | null;
  abcdStage: AbcdStage;
  strategy: string;
  limitPrice: number | null;
  targetPrice: number | null;
  targetAllocPct?: number | null;
  cmp: number | null;
  todayPct: number | null;
  athPrice: number | null;
  athDate: string | null;
  userConviction: number;
  actionFilter: ActionFilterStatus;
  lastReviewDate: string | null;
  source: SignalSource;
  gttStatus: GttStatus;
  analysisNotes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface OpenTrade {
  tradeUuid: string;
  accountId: AccountId;
  ticker: string;
  companyName: string;
  listUniverse: ListUniverse;
  marketCapTier: MarketCapTier | null;
  abcdStage: AbcdStage;
  strategy: string;
  buyDate: string;
  buyPrice: number;
  qty: number;
  remainingQty: number;
  targetPrice: number | null;
  targetAllocPct?: number | null;
  cmp: number | null;
  todayPct: number | null;
  athPrice: number | null;
  gttSellStatus: GttStatus;
  gttSellPrice: number | null;
  actionFilter: ActionFilterStatus;
  lastReviewDate: string | null;
  source: SignalSource;
  isTransfer?: boolean;
  isDiscrepant?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type ClosedTradeStatus = "PARTIAL_BOOKED" | "FULLY_BOOKED";

export interface ClosedTrade {
  tradeUuid: string;
  parentTradeUuid: string;
  accountId: AccountId;
  ticker: string;
  strategy: string;
  listUniverse: ListUniverse;
  buyDate: string;
  buyPrice: number;
  sellDate: string;
  sellPrice: number;
  qty: number;
  status: ClosedTradeStatus;
  realizedPnlInr: number;
  realizedPct: number;
  annualizedPct: number;
  fyMonth: string;
  cmpAtView: number | null;
  isTransfer?: boolean;
  isDiscrepant?: boolean;
  createdAt: string;
  deletedAt: string | null;
}

export type ExecutionSide = "BUY" | "SELL";

export interface BrokerExecution {
  id: number;
  accountId: AccountId;
  broker: BrokerType;
  tradeId: string;
  orderId: string | null;
  ticker: string;
  rawSymbol: string;
  side: ExecutionSide;
  qty: number;
  price: number;
  tradeDate: string;
  exchange: string;
  isTransfer: boolean;
  isDiscrepant: boolean;
  linkedTradeUuid: string | null;
  createdAt: string;
}

export type CreateBrokerExecutionInput = Omit<BrokerExecution, "id" | "createdAt"> & {
  createdAt?: string;
};

export interface JournalNote {
  id: number;
  ticker: string;
  tradeUuid: string | null;
  accountId: AccountId | null;
  noteType: string;
  content: string;
  author: string;
  createdAt: string;
}

export type CreateJournalNoteInput = Omit<JournalNote, "id" | "createdAt"> & {
  createdAt?: string;
};

export interface GttOrder {
  id: number;
  tradeUuid: string | null;
  accountId: AccountId;
  ticker: string;
  side: "BUY" | "SELL";
  triggerPrice: number;
  limitPrice: number;
  qty: number;
  status: GttOrderStatus;
  payloadJson: string;
  createdAt: string;
  updatedAt: string;
}

export type UpsertGttOrderInput = Omit<GttOrder, "id" | "createdAt" | "updatedAt"> & {
  id?: number;
  createdAt?: string;
  updatedAt?: string;
};
