import { NextRequest, NextResponse } from "next/server";
import { scoreOpportunity } from "@/lib/action-engine";
import { normalizeBrokerSymbol } from "@/lib/broker-bridge";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  AccountId,
  JournalNote,
  ListUniverse,
  MarketCapTier,
  Opportunity,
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
const VALID_PROMOTE_SOURCES = new Set<
  Extract<SignalSource, "HIFY_SIGNALS" | "TV_EXTENSION" | "MANUAL">
>(["HIFY_SIGNALS", "TV_EXTENSION", "MANUAL"]);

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

  if (typeof body.ticker !== "string" || body.ticker.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "ticker must be a non-empty string." },
      { status: 400 },
    );
  }
  const ticker = normalizeBrokerSymbol(body.ticker);
  if (!ticker) {
    return NextResponse.json(
      { ok: false, error: "ticker normalized to an empty value." },
      { status: 400 },
    );
  }

  if (typeof body.strategy !== "string" || body.strategy.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "strategy must be a non-empty string." },
      { status: 400 },
    );
  }
  const strategy = body.strategy.trim();

  if (
    body.suggestedEntry !== undefined &&
    !isPositiveFiniteOrNull(body.suggestedEntry)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "suggestedEntry must be a positive finite number or null.",
      },
      { status: 400 },
    );
  }
  const suggestedEntry =
    body.suggestedEntry === undefined ? null : body.suggestedEntry;

  if (
    body.suggestedTarget !== undefined &&
    !isPositiveFiniteOrNull(body.suggestedTarget)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "suggestedTarget must be a positive finite number or null.",
      },
      { status: 400 },
    );
  }
  const suggestedTarget =
    body.suggestedTarget === undefined ? null : body.suggestedTarget;

  let timeframe: string | null = null;
  if (body.timeframe !== undefined && body.timeframe !== null) {
    if (typeof body.timeframe !== "string" || body.timeframe.trim() === "") {
      return NextResponse.json(
        {
          ok: false,
          error: "timeframe must be a non-empty string or null.",
        },
        { status: 400 },
      );
    }
    timeframe = body.timeframe.trim();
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

  let listUniverse: ListUniverse | undefined;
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

  let marketCapTier: MarketCapTier | null | undefined;
  if (body.marketCapTier !== undefined) {
    if (
      body.marketCapTier !== null &&
      (typeof body.marketCapTier !== "string" ||
        !VALID_TIERS.has(body.marketCapTier as MarketCapTier))
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "marketCapTier must be LARGE, MID, SMALL, MICRO, or null.",
        },
        { status: 400 },
      );
    }
    marketCapTier = body.marketCapTier as MarketCapTier | null;
  }

  let source: Extract<
    SignalSource,
    "HIFY_SIGNALS" | "TV_EXTENSION" | "MANUAL"
  > = "HIFY_SIGNALS";
  if (body.source !== undefined) {
    if (
      typeof body.source !== "string" ||
      !VALID_PROMOTE_SOURCES.has(
        body.source as Extract<
          SignalSource,
          "HIFY_SIGNALS" | "TV_EXTENSION" | "MANUAL"
        >,
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "source must be HIFY_SIGNALS, TV_EXTENSION, or MANUAL.",
        },
        { status: 400 },
      );
    }
    source = body.source as Extract<
      SignalSource,
      "HIFY_SIGNALS" | "TV_EXTENSION" | "MANUAL"
    >;
  }

  let note = "";
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== "string") {
      return NextResponse.json(
        { ok: false, error: "note must be a string or null." },
        { status: 400 },
      );
    }
    note = body.note.trim();
  }

  let requestedTradeUuid: string | null = null;
  if (body.tradeUuid !== undefined && body.tradeUuid !== null) {
    if (
      typeof body.tradeUuid !== "string" ||
      body.tradeUuid.trim() === ""
    ) {
      return NextResponse.json(
        { ok: false, error: "tradeUuid must be a non-empty string or null." },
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
    const tradeUuid = requestedTradeUuid ?? `sig:${ticker}:${Date.now()}`;

    const analysisParts: string[] = [];
    if (timeframe) {
      analysisParts.push(`TF: ${timeframe}`);
    }
    if (note) {
      analysisParts.push(note);
    }
    const analysisNotes =
      analysisParts.length > 0
        ? analysisParts.join(" | ")
        : existing?.analysisNotes ?? "";

    const opportunity: Opportunity = {
      tradeUuid,
      accountId,
      ticker,
      companyName: existing?.companyName ?? ticker,
      listUniverse: listUniverse ?? existing?.listUniverse ?? "OTHER",
      marketCapTier:
        marketCapTier !== undefined
          ? marketCapTier
          : existing?.marketCapTier ?? null,
      marketCapRank: existing?.marketCapRank ?? null,
      abcdStage: existing?.abcdStage ?? "NONE",
      strategy,
      limitPrice: suggestedEntry ?? existing?.limitPrice ?? null,
      targetPrice: suggestedTarget ?? existing?.targetPrice ?? null,
      cmp: existing?.cmp ?? null,
      todayPct: existing?.todayPct ?? null,
      athPrice: existing?.athPrice ?? null,
      athDate: existing?.athDate ?? null,
      userConviction: existing?.userConviction ?? 5,
      actionFilter: existing?.actionFilter ?? "Hold",
      lastReviewDate: now.slice(0, 10),
      source,
      gttStatus: existing?.gttStatus ?? "NONE",
      analysisNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };

    const savedOpportunity = repo.upsertOpportunity(opportunity);

    let savedNote: JournalNote | null = null;
    if (note.length > 0) {
      savedNote = repo.addJournalNote({
        ticker,
        tradeUuid: savedOpportunity.tradeUuid,
        accountId: savedOpportunity.accountId,
        noteType: "SIGNAL_PROMOTE",
        content: timeframe ? `[${timeframe}] ${note}` : note,
        author: source,
      });
    }

    const accounts = repo.getAccounts(true);
    const config = repo.getAdminConfig();
    const activeOpenTrades = repo
      .listOpenTrades()
      .filter((t) => t.remainingQty > 0 && t.deletedAt === null);

    const scored = scoreOpportunity(
      savedOpportunity,
      activeOpenTrades,
      accounts,
      config,
    );

    return NextResponse.json(
      {
        ok: true,
        opportunity: savedOpportunity,
        scored,
        note: savedNote,
      },
      { status: existing ? 200 : 201 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to promote signal." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
