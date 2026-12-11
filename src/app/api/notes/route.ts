import { NextRequest, NextResponse } from "next/server";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import { AccountId } from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>([
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  const tickerParam = request.nextUrl.searchParams.get("ticker");
  const tradeUuidParam = request.nextUrl.searchParams.get("tradeUuid");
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
    const notes = repo.listJournalNotes({
      ticker:
        tickerParam && tickerParam.trim() !== ""
          ? tickerParam.trim().toUpperCase()
          : undefined,
      tradeUuid:
        tradeUuidParam && tradeUuidParam.trim() !== ""
          ? tradeUuidParam.trim()
          : undefined,
      accountId:
        accountIdParam && accountIdParam !== "ALL"
          ? (accountIdParam as AccountId)
          : undefined,
    });

    return NextResponse.json({ ok: true, notes });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to list journal notes." },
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

  if (typeof body.content !== "string" || body.content.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "content must be a non-empty string." },
      { status: 400 },
    );
  }

  if (
    body.tradeUuid !== undefined &&
    body.tradeUuid !== null &&
    (typeof body.tradeUuid !== "string" || body.tradeUuid.trim() === "")
  ) {
    return NextResponse.json(
      { ok: false, error: "tradeUuid must be a non-empty string or null." },
      { status: 400 },
    );
  }

  if (
    body.accountId !== undefined &&
    body.accountId !== null &&
    (typeof body.accountId !== "string" ||
      !VALID_ACCOUNT_IDS.has(body.accountId as AccountId))
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "accountId must be KITE_SELF, KITE_FATHER, DHAN_FATHER, or null.",
      },
      { status: 400 },
    );
  }

  const tradeUuid =
    typeof body.tradeUuid === "string" ? body.tradeUuid.trim() : null;
  let ticker =
    typeof body.ticker === "string" ? body.ticker.trim().toUpperCase() : "";
  let accountId =
    typeof body.accountId === "string" ? (body.accountId as AccountId) : null;

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();

    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);

    if (tradeUuid) {
      const matchingOpp = repo
        .listOpportunities()
        .find((opp) => opp.tradeUuid === tradeUuid);
      if (matchingOpp) {
        if (!ticker) ticker = matchingOpp.ticker;
        if (!accountId) accountId = matchingOpp.accountId;
        repo.upsertOpportunity({
          ...matchingOpp,
          lastReviewDate: todayIso,
          updatedAt: nowIso,
        });
      }

      const matchingOpen = repo
        .listOpenTrades()
        .find((trade) => trade.tradeUuid === tradeUuid);
      if (matchingOpen) {
        if (!ticker) ticker = matchingOpen.ticker;
        if (!accountId) accountId = matchingOpen.accountId;
        repo.upsertOpenTrade({
          ...matchingOpen,
          lastReviewDate: todayIso,
          updatedAt: nowIso,
        });
      }
    }

    if (!ticker) {
      return NextResponse.json(
        { ok: false, error: "ticker must be a non-empty string." },
        { status: 400 },
      );
    }

    const note = repo.addJournalNote({
      ticker,
      tradeUuid,
      accountId,
      noteType:
        typeof body.noteType === "string" && body.noteType.trim() !== ""
          ? body.noteType.trim()
          : "GENERAL",
      content: body.content.trim(),
      author:
        typeof body.author === "string" && body.author.trim() !== ""
          ? body.author.trim()
          : "USER",
      createdAt: nowIso,
    });

    return NextResponse.json({ ok: true, note }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to create journal note." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
