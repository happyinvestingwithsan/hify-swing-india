import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  ACCOUNT_IDS,
  AbcdStage,
  AccountId,
  GttStatus,
  ListUniverse,
  MarketCapTier,
  Opportunity,
  SignalSource,
} from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>(ACCOUNT_IDS);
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

function isPositiveFiniteOrNull(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0)
  );
}

function isFiniteOrNull(value: unknown): value is number | null {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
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
    const opportunities = repo.listOpportunities(
      accountIdParam && accountIdParam !== "ALL"
        ? { accountId: accountIdParam as AccountId }
        : undefined,
    );
    return NextResponse.json({ ok: true, opportunities });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to list opportunities." },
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

  const listUniverse = (body.listUniverse ?? "OTHER") as ListUniverse;
  if (
    typeof listUniverse !== "string" ||
    !VALID_UNIVERSES.has(listUniverse)
  ) {
    return NextResponse.json(
      { ok: false, error: "listUniverse must be F40, E40, S200, or OTHER." },
      { status: 400 },
    );
  }

  const marketCapTier =
    body.marketCapTier === undefined ? null : (body.marketCapTier as MarketCapTier | null);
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

  const marketCapRank =
    body.marketCapRank === undefined ? null : body.marketCapRank;
  if (!isPositiveFiniteOrNull(marketCapRank)) {
    return NextResponse.json(
      { ok: false, error: "marketCapRank must be a positive number or null." },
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

  const gttStatus = (body.gttStatus ?? "NONE") as GttStatus;
  if (typeof gttStatus !== "string" || !VALID_GTT_STATUSES.has(gttStatus)) {
    return NextResponse.json(
      {
        ok: false,
        error: "gttStatus must be NONE, PLANNED, PLACED, TRIGGERED, or CANCELLED.",
      },
      { status: 400 },
    );
  }

  const limitPrice = body.limitPrice === undefined ? null : body.limitPrice;
  const targetPrice = body.targetPrice === undefined ? null : body.targetPrice;
  const targetAllocPct =
    body.targetAllocPct === undefined ? null : body.targetAllocPct;
  const cmp = body.cmp === undefined ? null : body.cmp;
  const todayPct = body.todayPct === undefined ? null : body.todayPct;
  const athPrice = body.athPrice === undefined ? null : body.athPrice;

  if (
    !isPositiveFiniteOrNull(limitPrice) ||
    !isPositiveFiniteOrNull(targetPrice) ||
    !isPositiveFiniteOrNull(targetAllocPct) ||
    !isPositiveFiniteOrNull(cmp) ||
    !isPositiveFiniteOrNull(athPrice)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "limitPrice, targetPrice, cmp, and athPrice must be positive numbers or null.",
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

  const userConviction = body.userConviction ?? 5;
  if (
    typeof userConviction !== "number" ||
    !Number.isFinite(userConviction) ||
    userConviction < 1 ||
    userConviction > 10
  ) {
    return NextResponse.json(
      { ok: false, error: "userConviction must be a number between 1 and 10." },
      { status: 400 },
    );
  }

  if (
    body.tradeUuid !== undefined &&
    (typeof body.tradeUuid !== "string" || body.tradeUuid.trim() === "")
  ) {
    return NextResponse.json(
      { ok: false, error: "tradeUuid must be a non-empty string if provided." },
      { status: 400 },
    );
  }

  const nowIso = new Date().toISOString();
  const tradeUuid =
    typeof body.tradeUuid === "string"
      ? body.tradeUuid.trim()
      : crypto.randomUUID();

  const opportunityInput: Opportunity = {
    tradeUuid,
    accountId: body.accountId as AccountId,
    ticker: body.ticker.trim().toUpperCase(),
    companyName:
      typeof body.companyName === "string" ? body.companyName.trim() : "",
    listUniverse,
    marketCapTier,
    marketCapRank,
    abcdStage,
    strategy: typeof body.strategy === "string" ? body.strategy.trim() : "",
    limitPrice,
    targetPrice,
    targetAllocPct,
    cmp,
    todayPct,
    athPrice,
    athDate: typeof body.athDate === "string" ? body.athDate : null,
    userConviction,
    actionFilter:
      typeof body.actionFilter === "string" && body.actionFilter.trim() !== ""
        ? body.actionFilter.trim()
        : "Hold",
    lastReviewDate:
      typeof body.lastReviewDate === "string"
        ? body.lastReviewDate
        : nowIso.slice(0, 10),
    source,
    gttStatus,
    analysisNotes:
      typeof body.analysisNotes === "string" ? body.analysisNotes : "",
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const opportunity = repo.upsertOpportunity(opportunityInput);
    return NextResponse.json({ ok: true, opportunity }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to save opportunity." },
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
    body.limitPrice !== undefined &&
    !isPositiveFiniteOrNull(body.limitPrice)
  ) {
    return NextResponse.json(
      { ok: false, error: "limitPrice must be a positive number or null." },
      { status: 400 },
    );
  }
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
  if (body.athPrice !== undefined && !isPositiveFiniteOrNull(body.athPrice)) {
    return NextResponse.json(
      { ok: false, error: "athPrice must be a positive number or null." },
      { status: 400 },
    );
  }
  if (body.todayPct !== undefined && !isFiniteOrNull(body.todayPct)) {
    return NextResponse.json(
      { ok: false, error: "todayPct must be a finite number or null." },
      { status: 400 },
    );
  }
  if (
    body.userConviction !== undefined &&
    (typeof body.userConviction !== "number" ||
      !Number.isFinite(body.userConviction) ||
      body.userConviction < 1 ||
      body.userConviction > 10)
  ) {
    return NextResponse.json(
      { ok: false, error: "userConviction must be a number between 1 and 10." },
      { status: 400 },
    );
  }
  if (
    body.listUniverse !== undefined &&
    (typeof body.listUniverse !== "string" ||
      !VALID_UNIVERSES.has(body.listUniverse as ListUniverse))
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid listUniverse." },
      { status: 400 },
    );
  }
  if (
    body.marketCapTier !== undefined &&
    body.marketCapTier !== null &&
    (typeof body.marketCapTier !== "string" ||
      !VALID_TIERS.has(body.marketCapTier as MarketCapTier))
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid marketCapTier." },
      { status: 400 },
    );
  }
  if (
    body.marketCapRank !== undefined &&
    !isPositiveFiniteOrNull(body.marketCapRank)
  ) {
    return NextResponse.json(
      { ok: false, error: "marketCapRank must be a positive number or null." },
      { status: 400 },
    );
  }
  if (
    body.abcdStage !== undefined &&
    (typeof body.abcdStage !== "string" ||
      !VALID_STAGES.has(body.abcdStage as AbcdStage))
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid abcdStage." },
      { status: 400 },
    );
  }
  if (
    body.gttStatus !== undefined &&
    (typeof body.gttStatus !== "string" ||
      !VALID_GTT_STATUSES.has(body.gttStatus as GttStatus))
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid gttStatus." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const existing = repo
      .listOpportunities()
      .find((item) => item.tradeUuid === tradeUuid);

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: `Opportunity '${tradeUuid}' not found.` },
        { status: 404 },
      );
    }

    const nowIso = new Date().toISOString();
    const updated: Opportunity = {
      ...existing,
      ticker:
        typeof body.ticker === "string" && body.ticker.trim() !== ""
          ? body.ticker.trim().toUpperCase()
          : existing.ticker,
      companyName:
        typeof body.companyName === "string"
          ? body.companyName.trim()
          : existing.companyName,
      listUniverse:
        (body.listUniverse as ListUniverse | undefined) ??
        existing.listUniverse,
      marketCapTier:
        body.marketCapTier !== undefined
          ? (body.marketCapTier as MarketCapTier | null)
          : existing.marketCapTier,
      marketCapRank:
        body.marketCapRank !== undefined
          ? (body.marketCapRank as number | null)
          : existing.marketCapRank,
      abcdStage:
        (body.abcdStage as AbcdStage | undefined) ?? existing.abcdStage,
      strategy:
        typeof body.strategy === "string"
          ? body.strategy.trim()
          : existing.strategy,
      limitPrice:
        body.limitPrice !== undefined
          ? (body.limitPrice as number | null)
          : existing.limitPrice,
      targetPrice:
        body.targetPrice !== undefined
          ? (body.targetPrice as number | null)
          : existing.targetPrice,
      targetAllocPct:
        body.targetAllocPct !== undefined &&
        isPositiveFiniteOrNull(body.targetAllocPct)
          ? (body.targetAllocPct as number | null)
          : (existing.targetAllocPct ?? null),
      cmp:
        body.cmp !== undefined ? (body.cmp as number | null) : existing.cmp,
      todayPct:
        body.todayPct !== undefined
          ? (body.todayPct as number | null)
          : existing.todayPct,
      athPrice:
        body.athPrice !== undefined
          ? (body.athPrice as number | null)
          : existing.athPrice,
      athDate:
        body.athDate !== undefined
          ? (typeof body.athDate === "string" ? body.athDate : null)
          : existing.athDate,
      userConviction:
        (body.userConviction as number | undefined) ?? existing.userConviction,
      actionFilter:
        typeof body.actionFilter === "string" && body.actionFilter.trim() !== ""
          ? body.actionFilter.trim()
          : existing.actionFilter,
      lastReviewDate:
        typeof body.lastReviewDate === "string"
          ? body.lastReviewDate
          : nowIso.slice(0, 10),
      gttStatus:
        (body.gttStatus as GttStatus | undefined) ?? existing.gttStatus,
      analysisNotes:
        typeof body.analysisNotes === "string"
          ? body.analysisNotes
          : existing.analysisNotes,
      updatedAt: nowIso,
    };

    const opportunity = repo.upsertOpportunity(updated);
    return NextResponse.json({ ok: true, opportunity });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to update opportunity." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}

export async function DELETE(request: NextRequest) {
  let tradeUuid = request.nextUrl.searchParams.get("tradeUuid")?.trim() ?? "";

  if (!tradeUuid) {
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        const parsed = JSON.parse(text) as unknown;
        if (isPlainObject(parsed) && typeof parsed.tradeUuid === "string") {
          tradeUuid = parsed.tradeUuid.trim();
        }
      }
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request body." },
        { status: 400 },
      );
    }
  }

  if (!tradeUuid) {
    return NextResponse.json(
      { ok: false, error: "tradeUuid is required." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const existing = repo
      .listOpportunities()
      .find((item) => item.tradeUuid === tradeUuid);

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: `Opportunity '${tradeUuid}' not found.` },
        { status: 404 },
      );
    }

    const nowIso = new Date().toISOString();
    repo.upsertOpportunity({
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
    });

    return NextResponse.json({ ok: true, tradeUuid });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to delete opportunity." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
