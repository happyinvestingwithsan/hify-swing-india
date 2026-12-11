import { NextRequest, NextResponse } from "next/server";
import { normalizeBrokerSymbol } from "@/lib/broker-bridge";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import { AccountId, isValidAccountId } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const rawSymbol = typeof body.symbol === "string" ? body.symbol : "";
  const ticker = normalizeBrokerSymbol(rawSymbol);
  const content = typeof body.content === "string" ? body.content.trim() : "";

  if (!ticker || !content) {
    return NextResponse.json(
      { ok: false, error: "symbol and content are required." },
      { status: 400 },
    );
  }

  let accountId: AccountId | null = null;
  if (body.accountId !== undefined && body.accountId !== null && body.accountId !== "ALL") {
    if (!isValidAccountId(body.accountId)) {
      return NextResponse.json(
        { ok: false, error: "Invalid accountId." },
        { status: 400 },
      );
    }
    accountId = body.accountId;
  }

  const noteDate =
    typeof body.noteDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.noteDate)
      ? body.noteDate
      : new Date().toISOString().slice(0, 10);

  const repo = new IndianJournalRepository();
  try {
    const note = repo.addJournalNote({
      ticker,
      tradeUuid: typeof body.tradeUuid === "string" ? body.tradeUuid : null,
      accountId,
      noteType: "TV_EXTENSION_REMARK",
      content,
      author: "TV_EXTENSION",
      createdAt: `${noteDate}T${new Date().toISOString().slice(11)}`,
    });

    // Stamp last_review_date on active open trades & opportunities for this ticker
    const openTrades = repo.listOpenTrades({ includeDeleted: false });
    for (const trade of openTrades) {
      if (
        normalizeBrokerSymbol(trade.ticker) === ticker &&
        (!accountId || trade.accountId === accountId)
      ) {
        repo.upsertOpenTrade({ ...trade, lastReviewDate: noteDate });
      }
    }

    const opps = repo.listOpportunities({ includeDeleted: false });
    for (const opp of opps) {
      if (
        normalizeBrokerSymbol(opp.ticker) === ticker &&
        (!accountId || opp.accountId === accountId)
      ) {
        repo.upsertOpportunity({ ...opp, lastReviewDate: noteDate });
      }
    }

    return NextResponse.json({ ok: true, note, noteDate }, { status: 201 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to save date-wise extension note." },
      { status: 500 },
    );
  } finally {
    repo.close();
  }
}
