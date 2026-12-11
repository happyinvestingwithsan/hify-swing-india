import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  closeOpenTradeLot,
  computeOpenTradeMetrics,
} from "@/lib/journal-engine";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  AbcdStage,
  AccountId,
  GttStatus,
  ListUniverse,
  MarketCapTier,
  OpenTrade,
  SignalSource,
} from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>([
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);
const VALID_UNIVERSES = new Set<ListUniverse>(["F40", "E40", "S200", "OTHER"]);
const VALID_TIERS = new Set<MarketCapTier>(["LARGE", "MID", "SMALL", "MICRO"]);
const VALID_STAGES = new Set<AbcdStage>(["A", "B", "C", "D", "NONE"]);
const VALID_SOURCES = new Set<SignalSource>([
  "HIFY_SIGNALS",
  "TV_EXTENSION",
  "MANUAL",
  "EXCEL",
]);
const VALID_GTT_STATUSES = new Set<GttStatus>([
  "NONE",
  "PLANNED",
  "PLACED",
  "TRIGGERED",
  "CANCELLED",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isPositiveFiniteOrNull(value: unknown): value is number | null {
  return value === null || isPositiveFinite(value);
}

function isFiniteOrNull(value: unknown): value is number | null {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "") return false;
  return !Number.isNaN(Date.parse(value.trim()));
}

export async function GET(request: NextRequest) {
  const accountIdParam = request.nextUrl.searchParams.get("accountId");
  if (
    accountIdParam !== null &&
    accountIdParam !== "ALL" &&
    !VALID_ACCOUNT_IDS.has(accountIdParam as AccountId)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid accountId query parameter." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const trades = repo
      .listOpenTrades(
        accountIdParam && accountIdParam !== "ALL"
          ? { accountId: accountIdParam as AccountId }
          : undefined,
      )
      .filter((t) => t.remainingQty > 0 && t.deletedAt === null);

    const openTrades = trades.map((trade) => ({
      ...trade,
      metrics: computeOpenTradeMetrics(trade),
    }));

    return NextResponse.json({ ok: true, openTrades });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to list open trades." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!isPlainObject(parsed)) {
      return NextResponse.json(
        { ok: false, error: "Request body must be a JSON object." },
        { status: 400 },
      );
    }
    body = parsed;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (body.action === "CLOSE") {
    if (typeof body.tradeUuid !== "string" || body.tradeUuid.trim() === "") {
      return NextResponse.json(
        { ok: false, error: "tradeUuid is required for CLOSE action." },
        { status: 400 },
      );
    }
    if (!isPositiveFinite(body.sellQty)) {
      return NextResponse.json(
        { ok: false, error: "sellQty must be a positive number." },
        { status: 400 },
      );
    }
    if (!isPositiveFinite(body.sellPrice)) {
      return NextResponse.json(
        { ok: false, error: "sellPrice must be a positive number." },
        { status: 400 },
      );
    }
    if (!isValidIsoDate(body.sellDate)) {
      return NextResponse.json(
        { ok: false, error: "sellDate must be a valid ISO date string." },
        { status: 400 },
      );
    }

    const tradeUuid = body.tradeUuid.trim();
    const sellQty = body.sellQty;
    const sellPrice = body.sellPrice;
    const sellDate = body.sellDate.trim();

    let repo: IndianJournalRepository | null = null;
    try {
      repo = new IndianJournalRepository();
      const existing = repo
        .listOpenTrades()
        .find((t) => t.tradeUuid === tradeUuid);

      if (!existing) {
        return NextResponse.json(
          { ok: false, error: `Open trade '${tradeUuid}' not found.` },
          { status: 404 },
        );
      }

      if (existing.remainingQty <= 0) {
        return NextResponse.json(
          { ok: false, error: `Open trade '${tradeUuid}' has 0 remainingQty.` },
          { status: 400 },
        );
      }

      if (sellQty > existing.remainingQty) {
        return NextResponse.json(
          {
            ok: false,
            error: `sellQty (${sellQty}) exceeds remainingQty (${existing.remainingQty}).`,
          },
          { status: 400 },
        );
      }

      const closeTradeUuid = crypto.randomUUID();
      const { updatedOpenTrade, closedTrade } = closeOpenTradeLot(
        existing,
        sellQty,
        sellPrice,
        sellDate,
        closeTradeUuid,
      );

      const savedOpen = repo.upsertOpenTrade(updatedOpenTrade);
      const savedClosed = repo.insertClosedTrade(closedTrade);

      return NextResponse.json({
        ok: true,
        updatedOpenTrade: savedOpen,
        closedTrade: savedClosed,
      });
    } catch {
      return NextResponse.json(
        { ok: false, error: "Failed to close open trade lot." },
        { status: 500 },
      );
    } finally {
      if (repo) {
        repo.close();
      }
    }
  }

  // Create new open trade line item
  if (
    typeof body.accountId !== "string" ||
    !VALID_ACCOUNT_IDS.has(body.accountId as AccountId)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "accountId must be KITE_SELF, KITE_FATHER, or DHAN_FATHER.",
      },
      { status: 400 },
    );
  }
  if (typeof body.ticker !== "string" || body.ticker.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "ticker must be a non-empty string." },
      { status: 400 },
    );
  }
  if (!isValidIsoDate(body.buyDate)) {
    return NextResponse.json(
      { ok: false, error: "buyDate must be a valid ISO date string." },
      { status: 400 },
    );
  }
  if (!isPositiveFinite(body.buyPrice)) {
    return NextResponse.json(
      { ok: false, error: "buyPrice must be a positive number." },
      { status: 400 },
    );
  }
  if (!isPositiveFinite(body.qty)) {
    return NextResponse.json(
      { ok: false, error: "qty must be a positive number." },
      { status: 400 },
    );
  }

  const remainingQty = body.remainingQty ?? body.qty;
  if (!isPositiveFinite(remainingQty) || remainingQty > body.qty) {
    return NextResponse.json(
      {
        ok: false,
        error: "remainingQty must be a positive number <= qty.",
      },
      { status: 400 },
    );
  }

  const listUniverse = (body.listUniverse ?? "OTHER") as ListUniverse;
  if (typeof listUniverse !== "string" || !VALID_UNIVERSES.has(listUniverse)) {
    return NextResponse.json(
      { ok: false, error: "listUniverse must be F40, E40, S200, or OTHER." },
      { status: 400 },
    );
  }

  const marketCapTier =
    body.marketCapTier === undefined
      ? null
      : (body.marketCapTier as MarketCapTier | null);
  if (
    marketCapTier !== null &&
    (typeof marketCapTier !== "string" || !VALID_TIERS.has(marketCapTier))
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "marketCapTier must be LARGE, MID, SMALL, MICRO, or null.",
      },
      { status: 400 },
    );
  }

  const abcdStage = (body.abcdStage ?? "NONE") as AbcdStage;
  if (typeof abcdStage !== "string" || !VALID_STAGES.has(abcdStage)) {
    return NextResponse.json(
      { ok: false, error: "abcdStage must be A, B, C, D, or NONE." },
      { status: 400 },
    );
  }

  const source = (body.source ?? "MANUAL") as SignalSource;
  if (typeof source !== "string" || !VALID_SOURCES.has(source)) {
    return NextResponse.json(
      {
        ok: false,
        error: "source must be HIFY_SIGNALS, TV_EXTENSION, MANUAL, or EXCEL.",
      },
      { status: 400 },
    );
  }

  const gttSellStatus = (body.gttSellStatus ?? "NONE") as GttStatus;
  if (
    typeof gttSellStatus !== "string" ||
    !VALID_GTT_STATUSES.has(gttSellStatus)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "gttSellStatus must be NONE, PLANNED, PLACED, TRIGGERED, or CANCELLED.",
      },
      { status: 400 },
    );
  }

  const targetPrice = body.targetPrice === undefined ? null : body.targetPrice;
  const cmp = body.cmp === undefined ? null : body.cmp;
  const athPrice = body.athPrice === undefined ? null : body.athPrice;
  const gttSellPrice =
    body.gttSellPrice === undefined ? null : body.gttSellPrice;
  const todayPct = body.todayPct === undefined ? null : body.todayPct;

  if (
    !isPositiveFiniteOrNull(targetPrice) ||
    !isPositiveFiniteOrNull(cmp) ||
    !isPositiveFiniteOrNull(athPrice) ||
    !isPositiveFiniteOrNull(gttSellPrice)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "targetPrice, cmp, athPrice, and gttSellPrice must be positive numbers or null.",
      },
      { status: 400 },
    );
  }

  if (!isFiniteOrNull(todayPct)) {
    return NextResponse.json(
      { ok: false, error: "todayPct must be a finite number or null." },
      { status: 400 },
    );
  }

  const nowIso = new Date().toISOString();
  const tradeUuid =
    typeof body.tradeUuid === "string" && body.tradeUuid.trim() !== ""
      ? body.tradeUuid.trim()
      : crypto.randomUUID();

  const newTrade: OpenTrade = {
    tradeUuid,
    accountId: body.accountId as AccountId,
    ticker: body.ticker.trim().toUpperCase(),
    companyName:
      typeof body.companyName === "string" ? body.companyName.trim() : "",
    listUniverse,
    marketCapTier,
    abcdStage,
    strategy: typeof body.strategy === "string" ? body.strategy.trim() : "",
    buyDate: body.buyDate.trim(),
    buyPrice: body.buyPrice,
    qty: body.qty,
    remainingQty,
    targetPrice,
    cmp,
    todayPct,
    athPrice,
    gttSellStatus,
    gttSellPrice,
    actionFilter:
      typeof body.actionFilter === "string" && body.actionFilter.trim() !== ""
        ? body.actionFilter.trim()
        : "Hold",
    lastReviewDate:
      typeof body.lastReviewDate === "string"
        ? body.lastReviewDate
        : nowIso.slice(0, 10),
    source,
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const openTrade = repo.upsertOpenTrade(newTrade);
    return NextResponse.json({ ok: true, openTrade }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to create open trade." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}

export async function PATCH(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!isPlainObject(parsed)) {
      return NextResponse.json(
        { ok: false, error: "Request body must be a JSON object." },
        { status: 400 },
      );
    }
    body = parsed;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (typeof body.tradeUuid !== "string" || body.tradeUuid.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "tradeUuid is required." },
      { status: 400 },
    );
  }
  const tradeUuid = body.tradeUuid.trim();

  if (
    body.targetPrice !== undefined &&
    !isPositiveFiniteOrNull(body.targetPrice)
  ) {
    return NextResponse.json(
      { ok: false, error: "targetPrice must be a positive number or null." },
      { status: 400 },
    );
  }
  if (body.cmp !== undefined && !isPositiveFiniteOrNull(body.cmp)) {
    return NextResponse.json(
      { ok: false, error: "cmp must be a positive number or null." },
      { status: 400 },
    );
  }
  if (
    body.gttSellPrice !== undefined &&
    !isPositiveFiniteOrNull(body.gttSellPrice)
  ) {
    return NextResponse.json(
      { ok: false, error: "gttSellPrice must be a positive number or null." },
      { status: 400 },
    );
  }
  if (
    body.gttSellStatus !== undefined &&
    (typeof body.gttSellStatus !== "string" ||
      !VALID_GTT_STATUSES.has(body.gttSellStatus as GttStatus))
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid gttSellStatus." },
      { status: 400 },
    );
  }
  if (body.strategy !== undefined && typeof body.strategy !== "string") {
    return NextResponse.json(
      { ok: false, error: "strategy must be a string." },
      { status: 400 },
    );
  }
  if (
    body.actionFilter !== undefined &&
    (typeof body.actionFilter !== "string" || body.actionFilter.trim() === "")
  ) {
    return NextResponse.json(
      { ok: false, error: "actionFilter must be a non-empty string." },
      { status: 400 },
    );
  }
  if (
    body.lastReviewDate !== undefined &&
    body.lastReviewDate !== null &&
    !isValidIsoDate(body.lastReviewDate)
  ) {
    return NextResponse.json(
      { ok: false, error: "lastReviewDate must be a valid ISO date or null." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const existing = repo
      .listOpenTrades()
      .find((t) => t.tradeUuid === tradeUuid);

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: `Open trade '${tradeUuid}' not found.` },
        { status: 404 },
      );
    }

    const nowIso = new Date().toISOString();
    const updated: OpenTrade = {
      ...existing,
      targetPrice:
        body.targetPrice !== undefined
          ? (body.targetPrice as number | null)
          : existing.targetPrice,
      cmp:
        body.cmp !== undefined ? (body.cmp as number | null) : existing.cmp,
      strategy:
        typeof body.strategy === "string"
          ? body.strategy.trim()
          : existing.strategy,
      gttSellStatus:
        (body.gttSellStatus as GttStatus | undefined) ?? existing.gttSellStatus,
      gttSellPrice:
        body.gttSellPrice !== undefined
          ? (body.gttSellPrice as number | null)
          : existing.gttSellPrice,
      actionFilter:
        typeof body.actionFilter === "string"
          ? body.actionFilter.trim()
          : existing.actionFilter,
      lastReviewDate:
        body.lastReviewDate !== undefined
          ? (body.lastReviewDate as string | null)
          : nowIso.slice(0, 10),
      updatedAt: nowIso,
    };

    const openTrade = repo.upsertOpenTrade(updated);
    return NextResponse.json({ ok: true, openTrade });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to update open trade." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
