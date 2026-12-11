import { NextRequest, NextResponse } from "next/server";
import { computeGainAfterBookingPct } from "@/lib/journal-engine";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import { AccountId } from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>([
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);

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
    const trades = repo.listClosedTrades(
      accountIdParam && accountIdParam !== "ALL"
        ? { accountId: accountIdParam as AccountId }
        : undefined,
    );

    const closedTrades = trades.map((trade) => ({
      ...trade,
      gainAfterBookingPct: computeGainAfterBookingPct(
        trade.cmpAtView,
        trade.sellPrice,
      ),
    }));

    return NextResponse.json({ ok: true, closedTrades });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to list closed trades." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
