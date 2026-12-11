import { NextRequest, NextResponse } from "next/server";
import {
  fetchNseQuotesBatch,
  NseQuoteSuccess,
  normalizeNseTicker,
} from "@/lib/nse-quotes";
import { IndianJournalRepository } from "@/lib/sqlite-repository";

export const runtime = "nodejs";

interface RefreshQuotesBody {
  tickers?: unknown;
  updateDb?: unknown;
}

export async function POST(request: NextRequest) {
  let parsedBody: RefreshQuotesBody = {};

  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const json = JSON.parse(rawText) as unknown;
      if (typeof json !== "object" || json === null || Array.isArray(json)) {
        return NextResponse.json(
          { ok: false, error: "Request body must be a JSON object." },
          { status: 400 },
        );
      }
      parsedBody = json as RefreshQuotesBody;
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (
    parsedBody.tickers !== undefined &&
    (!Array.isArray(parsedBody.tickers) ||
      parsedBody.tickers.some((t) => typeof t !== "string"))
  ) {
    return NextResponse.json(
      { ok: false, error: "Field 'tickers' must be an array of strings." },
      { status: 400 },
    );
  }

  if (
    parsedBody.updateDb !== undefined &&
    typeof parsedBody.updateDb !== "boolean"
  ) {
    return NextResponse.json(
      { ok: false, error: "Field 'updateDb' must be a boolean." },
      { status: 400 },
    );
  }

  const updateDb = parsedBody.updateDb !== false;
  const requestedTickersInput = (parsedBody.tickers as string[] | undefined) ?? [];

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();

    const opportunities = repo.listOpportunities();
    const openTrades = repo.listOpenTrades();

    let targetTickers: string[] = requestedTickersInput
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    if (targetTickers.length === 0) {
      const closedTrades = repo.listClosedTrades();
      const uniqueSymbols = new Set<string>();
      for (const item of opportunities) {
        if (item.ticker.trim()) uniqueSymbols.add(item.ticker.trim());
      }
      for (const item of openTrades) {
        if (item.ticker.trim()) uniqueSymbols.add(item.ticker.trim());
      }
      for (const item of closedTrades) {
        if (item.ticker.trim()) uniqueSymbols.add(item.ticker.trim());
      }
      targetTickers = Array.from(uniqueSymbols);
    }

    const { succeeded, failed } = await fetchNseQuotesBatch(targetTickers);

    if (updateDb && succeeded.length > 0) {
      const quoteBySymbol = new Map<string, NseQuoteSuccess>();
      for (const quote of succeeded) {
        quoteBySymbol.set(quote.yahooSymbol, quote);
      }

      const timestamp = new Date().toISOString();

      for (const opp of opportunities) {
        const quote = quoteBySymbol.get(normalizeNseTicker(opp.ticker));
        if (quote) {
          repo.upsertOpportunity({
            ...opp,
            cmp: quote.cmp,
            todayPct: quote.todayChangePct,
            athPrice: quote.athPrice,
            updatedAt: timestamp,
          });
        }
      }

      for (const trade of openTrades) {
        const quote = quoteBySymbol.get(normalizeNseTicker(trade.ticker));
        if (quote) {
          repo.upsertOpenTrade({
            ...trade,
            cmp: quote.cmp,
            todayPct: quote.todayChangePct,
            athPrice: quote.athPrice,
            updatedAt: timestamp,
          });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      requestedCount: succeeded.length + failed.length,
      refreshedCount: succeeded.length,
      failedCount: failed.length,
      succeeded,
      failed,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected quote refresh error.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
