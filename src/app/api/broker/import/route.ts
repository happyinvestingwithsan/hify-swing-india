import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  parseDhanCsv,
  parseKiteCsv,
  reconcileBrokerHoldings,
} from "@/lib/broker-bridge";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import { AccountId, BrokerType, OpenTrade } from "@/lib/types";

export const runtime = "nodejs";

type ImportKind = "TRADEBOOK" | "HOLDINGS";

const VALID_ACCOUNT_IDS = new Set<AccountId>([
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);
const VALID_BROKERS = new Set<BrokerType>(["KITE", "DHAN"]);
const VALID_KINDS = new Set<ImportKind>(["TRADEBOOK", "HOLDINGS"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildDeterministicTradeUuid(
  broker: BrokerType,
  accountId: AccountId,
  tradeId: string,
): string {
  const hex = crypto
    .createHash("sha256")
    .update(`${broker}:${accountId}:${tradeId}`)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  let csvText = "";
  let accountIdRaw: unknown;
  let brokerRaw: unknown;
  let kindRaw: unknown;

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const maxCsvBytes = 5 * 1024 * 1024;
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
          { ok: false, error: "Missing or empty CSV file in form field 'file'." },
          { status: 400 },
        );
      }
      if (file.size > maxCsvBytes) {
        return NextResponse.json(
          { ok: false, error: "CSV file exceeds maximum 5 MB size limit." },
          { status: 400 },
        );
      }
      const fileNameLower = file.name.toLowerCase();
      if (
        fileNameLower &&
        !fileNameLower.endsWith(".csv") &&
        file.type !== "text/csv" &&
        file.type !== "text/plain" &&
        file.type !== "application/vnd.ms-excel"
      ) {
        return NextResponse.json(
          { ok: false, error: "Only .csv files are supported." },
          { status: 400 },
        );
      }
      csvText = await file.text();
      accountIdRaw = formData.get("accountId");
      brokerRaw = formData.get("broker");
      kindRaw = formData.get("kind");
    } else if (contentType.includes("application/json")) {
      const parsed = (await request.json()) as unknown;
      if (!isPlainObject(parsed)) {
        return NextResponse.json(
          { ok: false, error: "Request body must be a JSON object." },
          { status: 400 },
        );
      }
      csvText = typeof parsed.csvText === "string" ? parsed.csvText : "";
      if (csvText.length > 5 * 1024 * 1024) {
        return NextResponse.json(
          { ok: false, error: "csvText exceeds maximum 5 MB size limit." },
          { status: 400 },
        );
      }
      accountIdRaw = parsed.accountId;
      brokerRaw = parsed.broker;
      kindRaw = parsed.kind;
    } else {
      return NextResponse.json(
        {
          ok: false,
          error: "Unsupported Content-Type. Use multipart/form-data or application/json.",
        },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to parse request payload." },
      { status: 400 },
    );
  }

  if (csvText.trim() === "") {
    return NextResponse.json(
      { ok: false, error: "csvText / CSV file content must not be empty." },
      { status: 400 },
    );
  }

  if (
    typeof accountIdRaw !== "string" ||
    !VALID_ACCOUNT_IDS.has(accountIdRaw as AccountId)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "Invalid accountId. Must be KITE_SELF, KITE_FATHER, or DHAN_FATHER.",
      },
      { status: 400 },
    );
  }

  if (
    typeof brokerRaw !== "string" ||
    !VALID_BROKERS.has(brokerRaw as BrokerType)
  ) {
    return NextResponse.json(
      { ok: false, error: "Invalid broker. Must be KITE or DHAN." },
      { status: 400 },
    );
  }

  if (typeof kindRaw !== "string" || !VALID_KINDS.has(kindRaw as ImportKind)) {
    return NextResponse.json(
      { ok: false, error: "Invalid kind. Must be TRADEBOOK or HOLDINGS." },
      { status: 400 },
    );
  }

  const accountId = accountIdRaw as AccountId;
  const broker = brokerRaw as BrokerType;
  const kind = kindRaw as ImportKind;

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();

    if (kind === "HOLDINGS") {
      const holdingsRows =
        broker === "KITE"
          ? parseKiteCsv(csvText, "HOLDINGS")
          : parseDhanCsv(csvText, "HOLDINGS");

      const reconciliation = reconcileBrokerHoldings(
        repo,
        accountId,
        holdingsRows,
      );

      return NextResponse.json({
        ok: true,
        kind,
        broker,
        accountId,
        parsedCount: holdingsRows.length,
        reconciliation,
      });
    }

    const tradeRows =
      broker === "KITE"
        ? parseKiteCsv(csvText, "TRADEBOOK")
        : parseDhanCsv(csvText, "TRADEBOOK");

    const buyRows = tradeRows.filter((row) => row.side === "BUY");
    const sellRowsCount = tradeRows.length - buyRows.length;

    const existingUuids = new Set(
      repo
        .listOpenTrades({ includeDeleted: true, accountId })
        .map((trade) => trade.tradeUuid),
    );

    const importedTrades: OpenTrade[] = [];
    let skippedExistingCount = 0;

    for (const row of buyRows) {
      const tradeUuid = buildDeterministicTradeUuid(
        broker,
        accountId,
        row.tradeId,
      );

      if (existingUuids.has(tradeUuid)) {
        skippedExistingCount++;
        continue;
      }

      const saved = repo.upsertOpenTrade({
        tradeUuid,
        accountId,
        ticker: row.ticker,
        companyName: row.ticker,
        listUniverse: "OTHER",
        marketCapTier: null,
        abcdStage: "NONE",
        strategy: "MANUAL",
        buyDate: row.tradeDate,
        buyPrice: row.price,
        qty: row.qty,
        remainingQty: row.qty,
        targetPrice: null,
        cmp: null,
        todayPct: null,
        athPrice: null,
        gttSellStatus: "NONE",
        gttSellPrice: null,
        actionFilter: "Hold",
        lastReviewDate: row.tradeDate,
        source: "MANUAL",
        createdAt: "",
        updatedAt: "",
        deletedAt: null,
      });

      existingUuids.add(tradeUuid);
      importedTrades.push(saved);
    }

    return NextResponse.json({
      ok: true,
      kind,
      broker,
      accountId,
      parsedCount: tradeRows.length,
      buyRowsCount: buyRows.length,
      sellRowsCount,
      importedCount: importedTrades.length,
      skippedExistingCount,
      importedTrades,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to process broker CSV." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
