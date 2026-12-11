export interface NseQuoteSuccess {
  ok: true;
  ticker: string;
  yahooSymbol: string;
  cmp: number;
  prevClose: number | null;
  todayChangePct: number | null;
  athPrice: number;
}

export interface NseQuoteFailure {
  ok: false;
  ticker: string;
  yahooSymbol: string;
  error: string;
}

export type NseQuoteOutcome = NseQuoteSuccess | NseQuoteFailure;

export interface NseQuotesBatchResult {
  succeeded: NseQuoteSuccess[];
  failed: NseQuoteFailure[];
}

const YAHOO_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

interface YahooChartMeta {
  regularMarketPrice?: unknown;
  chartPreviousClose?: unknown;
  previousClose?: unknown;
  fiftyTwoWeekHigh?: unknown;
}

interface YahooChartQuoteIndicator {
  high?: unknown[];
  close?: unknown[];
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: YahooChartMeta;
      indicators?: {
        quote?: YahooChartQuoteIndicator[];
      };
    }> | null;
    error?: {
      code?: string;
      description?: string;
    } | null;
  };
}

function isValidPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function cleanTickerInput(ticker: string): string {
  return ticker.trim().replace(/,+$/, "").trim().toUpperCase();
}

export function normalizeNseTicker(ticker: string): string {
  const cleaned = cleanTickerInput(ticker);
  if (!cleaned) {
    return "";
  }
  if (cleaned.endsWith(".NS") || cleaned.endsWith(".BO")) {
    return cleaned;
  }
  return `${cleaned}.NS`;
}

function extractAllTimeHigh(
  highs: unknown[] | undefined,
  fiftyTwoWeekHigh: unknown,
  cmp: number,
): number {
  const validHighs = Array.isArray(highs)
    ? highs.filter(isValidPositiveNumber)
    : [];

  if (validHighs.length > 0) {
    return Math.max(...validHighs, cmp);
  }

  if (isValidPositiveNumber(fiftyTwoWeekHigh)) {
    return Math.max(fiftyTwoWeekHigh, cmp);
  }

  return cmp;
}

export async function fetchNseQuote(ticker: string): Promise<NseQuoteOutcome> {
  const cleanedTicker = cleanTickerInput(ticker);
  const yahooSymbol = normalizeNseTicker(cleanedTicker);

  if (!yahooSymbol) {
    return {
      ok: false,
      ticker: cleanedTicker,
      yahooSymbol: "",
      error: "Empty ticker",
    };
  }

  const maxUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSymbol,
  )}?interval=1mo&range=max`;
  const dailyUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSymbol,
  )}?interval=1d&range=5d`;

  try {
    const [res, dailyRes] = await Promise.all([
      fetch(maxUrl, {
        headers: {
          "User-Agent": YAHOO_USER_AGENT,
        },
        cache: "no-store",
      }),
      fetch(dailyUrl, {
        headers: {
          "User-Agent": YAHOO_USER_AGENT,
        },
        cache: "no-store",
      }).catch(() => null),
    ]);

    if (!res.ok) {
      return {
        ok: false,
        ticker: cleanedTicker,
        yahooSymbol,
        error: `HTTP ${res.status} ${res.statusText}`,
      };
    }

    const payload = (await res.json()) as YahooChartResponse;
    const chartError = payload?.chart?.error;
    if (chartError) {
      return {
        ok: false,
        ticker: cleanedTicker,
        yahooSymbol,
        error: chartError.description || chartError.code || "Yahoo chart error",
      };
    }

    const result = payload?.chart?.result?.[0];
    const meta = result?.meta;
    if (!meta) {
      return {
        ok: false,
        ticker: cleanedTicker,
        yahooSymbol,
        error: "Missing chart.result[0].meta",
      };
    }

    if (!isValidPositiveNumber(meta.regularMarketPrice)) {
      return {
        ok: false,
        ticker: cleanedTicker,
        yahooSymbol,
        error: "Missing or invalid regularMarketPrice",
      };
    }

    const cmp = meta.regularMarketPrice;

    let prevClose: number | null = isValidPositiveNumber(meta.previousClose)
      ? meta.previousClose
      : null;

    if (dailyRes && dailyRes.ok) {
      try {
        const dailyPayload = (await dailyRes.json()) as YahooChartResponse;
        const dailyResult = dailyPayload?.chart?.result?.[0];
        const dailyCloses = Array.isArray(dailyResult?.indicators?.quote?.[0]?.close)
          ? dailyResult.indicators.quote[0].close.filter(isValidPositiveNumber)
          : [];
        if (dailyCloses.length >= 2) {
          prevClose = dailyCloses[dailyCloses.length - 2];
        } else if (isValidPositiveNumber(dailyResult?.meta?.previousClose)) {
          prevClose = dailyResult.meta.previousClose;
        }
      } catch {
        // Keep fallback prevClose if daily series parsing fails
      }
    }

    const todayChangePct =
      prevClose !== null
        ? Number((((cmp - prevClose) / prevClose) * 100).toFixed(2))
        : null;

    const athPrice = extractAllTimeHigh(
      result?.indicators?.quote?.[0]?.high,
      meta.fiftyTwoWeekHigh,
      cmp,
    );

    return {
      ok: true,
      ticker: cleanedTicker,
      yahooSymbol,
      cmp,
      prevClose,
      todayChangePct,
      athPrice,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      ticker: cleanedTicker,
      yahooSymbol,
      error: message,
    };
  }
}

export async function fetchNseQuotesBatch(
  tickers: string[],
  concurrency = 5,
): Promise<NseQuotesBatchResult> {
  const uniqueBySymbol = new Map<string, string>();
  for (const raw of tickers) {
    const cleaned = cleanTickerInput(raw);
    const yahooSymbol = normalizeNseTicker(cleaned);
    if (yahooSymbol && !uniqueBySymbol.has(yahooSymbol)) {
      uniqueBySymbol.set(yahooSymbol, cleaned);
    }
  }

  const dedupedTickers = Array.from(uniqueBySymbol.values());
  const succeeded: NseQuoteSuccess[] = [];
  const failed: NseQuoteFailure[] = [];

  if (dedupedTickers.length === 0) {
    return { succeeded, failed };
  }

  const workerCount = Math.max(1, Math.min(concurrency, dedupedTickers.length));
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < dedupedTickers.length) {
      const idx = nextIndex++;
      const ticker = dedupedTickers[idx];
      const outcome = await fetchNseQuote(ticker);
      if (outcome.ok) {
        succeeded.push(outcome);
      } else {
        failed.push(outcome);
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { succeeded, failed };
}
