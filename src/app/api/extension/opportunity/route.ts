import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { normalizeBrokerSymbol } from "@/lib/broker-bridge";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  AbcdStage,
  AccountId,
  JournalNote,
  ListUniverse,
  MarketCapTier,
  Opportunity,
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveFiniteOrNull(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0)
  );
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

  if (typeof body.symbol !== "string" || body.symbol.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "symbol must be a non-empty string." },
      { status: 400 },
    );
  }
  const symbol = normalizeBrokerSymbol(body.symbol);
  if (!symbol) {
    return NextResponse.json(
      { ok: false, error: "symbol normalized to an empty value." },
      { status: 400 },
    );
  }

  let accountId: AccountId = "KITE_SELF";
  if (body.accountId !== undefined) {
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
    accountId = body.accountId as AccountId;
  }

  let allocPct: number | null = null;
  if (body.allocPct !== undefined && body.allocPct !== null) {
    if (
      typeof body.allocPct !== "number" ||
      !Number.isFinite(body.allocPct) ||
      body.allocPct <= 0 ||
      body.allocPct > 100
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "allocPct must be a finite number in (0, 100] or null.",
        },
        { status: 400 },
      );
    }
    allocPct = body.allocPct;
  }

  let strategy = "ABCD";
  if (body.strategy !== undefined) {
    if (typeof body.strategy !== "string" || body.strategy.trim() === "") {
      return NextResponse.json(
        { ok: false, error: "strategy must be a non-empty string." },
        { status: 400 },
      );
    }
    strategy = body.strategy.trim();
  }

  if (
    body.limitPrice !== undefined &&
    !isPositiveFiniteOrNull(body.limitPrice)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "limitPrice must be a positive finite number or null.",
      },
      { status: 400 },
    );
  }
  const limitPrice = body.limitPrice === undefined ? null : body.limitPrice;

  if (
    body.targetPrice !== undefined &&
    !isPositiveFiniteOrNull(body.targetPrice)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "targetPrice must be a positive finite number or null.",
      },
      { status: 400 },
    );
  }
  const targetPrice = body.targetPrice === undefined ? null : body.targetPrice;

  let abcdStage: AbcdStage = "NONE";
  if (body.abcdStage !== undefined) {
    if (
      typeof body.abcdStage !== "string" ||
      !VALID_STAGES.has(body.abcdStage as AbcdStage)
    ) {
      return NextResponse.json(
        { ok: false, error: "abcdStage must be A, B, C, D, or NONE." },
        { status: 400 },
      );
    }
    abcdStage = body.abcdStage as AbcdStage;
  }

  let listUniverse: ListUniverse = "OTHER";
  if (body.listUniverse !== undefined) {
    if (
      typeof body.listUniverse !== "string" ||
      !VALID_UNIVERSES.has(body.listUniverse as ListUniverse)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "listUniverse must be F40, E40, S200, or OTHER.",
        },
        { status: 400 },
      );
    }
    listUniverse = body.listUniverse as ListUniverse;
  }

  let marketCapTier: MarketCapTier | null = null;
  if (body.marketCapTier !== undefined && body.marketCapTier !== null) {
    if (
      typeof body.marketCapTier !== "string" ||
      !VALID_TIERS.has(body.marketCapTier as MarketCapTier)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "marketCapTier must be LARGE, MID, SMALL, MICRO, or null.",
        },
        { status: 400 },
      );
    }
    marketCapTier = body.marketCapTier as MarketCapTier;
  }

  let remark = "";
  if (body.remark !== undefined && body.remark !== null) {
    if (typeof body.remark !== "string") {
      return NextResponse.json(
        { ok: false, error: "remark must be a string." },
        { status: 400 },
      );
    }
    remark = body.remark.trim();
  }

  let requestedTradeUuid: string | null = null;
  if (body.tradeUuid !== undefined && body.tradeUuid !== null) {
    if (
      typeof body.tradeUuid !== "string" ||
      body.tradeUuid.trim() === ""
    ) {
      return NextResponse.json(
        { ok: false, error: "tradeUuid must be a non-empty string." },
        { status: 400 },
      );
    }
    requestedTradeUuid = body.tradeUuid.trim();
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const existing = requestedTradeUuid
      ? repo
          .listOpportunities({ includeDeleted: true })
          .find((o) => o.tradeUuid === requestedTradeUuid) ?? null
      : null;

    const now = new Date().toISOString();
    const tradeUuid = requestedTradeUuid ?? crypto.randomUUID();

    const analysisNoteParts: string[] = [];
    if (allocPct !== null) {
      analysisNoteParts.push(`Alloc: ${allocPct}%`);
    }
    if (remark) {
      analysisNoteParts.push(remark);
    }
    const analysisNotes =
      analysisNoteParts.length > 0
        ? analysisNoteParts.join(" | ")
        : existing?.analysisNotes ?? "";

    const opportunity: Opportunity = {
      tradeUuid,
      accountId,
      ticker: symbol,
      companyName: existing?.companyName ?? symbol,
      listUniverse,
      marketCapTier,
      marketCapRank: existing?.marketCapRank ?? null,
      abcdStage,
      strategy,
      limitPrice,
      targetPrice,
      cmp: existing?.cmp ?? null,
      todayPct: existing?.todayPct ?? null,
      athPrice: existing?.athPrice ?? null,
      athDate: existing?.athDate ?? null,
      userConviction: existing?.userConviction ?? 5,
      actionFilter: existing?.actionFilter ?? "Hold",
      lastReviewDate: now.slice(0, 10),
      source: "TV_EXTENSION",
      gttStatus: existing?.gttStatus ?? "NONE",
      analysisNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };

    const savedOpportunity = repo.upsertOpportunity(opportunity);

    let savedNote: JournalNote | null = null;
    if (remark.length > 0) {
      savedNote = repo.addJournalNote({
        ticker: symbol,
        tradeUuid: savedOpportunity.tradeUuid,
        accountId: savedOpportunity.accountId,
        noteType: "TV_EXTENSION_REMARK",
        content: remark,
        author: "TV_EXTENSION",
      });
    }

    return NextResponse.json(
      {
        ok: true,
        opportunity: savedOpportunity,
        note: savedNote,
        allocPct,
      },
      { status: existing ? 200 : 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to persist extension opportunity." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
