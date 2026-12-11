import { NextRequest, NextResponse } from "next/server";
import {
  buildKiteGttPayload,
  computeGttLimitPrice,
  normalizeBrokerSymbol,
  transitionTriggeredBuyGttToOpenTrade,
} from "@/lib/broker-bridge";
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

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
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
    const gttOrders = repo.listGttOrders(
      accountIdParam && accountIdParam !== "ALL"
        ? { accountId: accountIdParam as AccountId }
        : undefined,
    );
    return NextResponse.json({ ok: true, gttOrders });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to list GTT orders." },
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

  const action = body.action;
  if (action !== "CREATE_PAYLOAD" && action !== "MARK_TRIGGERED") {
    return NextResponse.json(
      {
        ok: false,
        error: "action must be CREATE_PAYLOAD or MARK_TRIGGERED.",
      },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();

    if (action === "CREATE_PAYLOAD") {
      const accountIdRaw = body.accountId;
      const tickerRaw = body.ticker;
      const sideRaw = body.side;
      const triggerPriceRaw = body.triggerPrice;
      const qtyRaw = body.qty;
      const lastPriceRaw = body.lastPrice;
      const tradeUuidRaw = body.tradeUuid;

      if (
        typeof accountIdRaw !== "string" ||
        !VALID_ACCOUNT_IDS.has(accountIdRaw as AccountId)
      ) {
        return NextResponse.json(
          { ok: false, error: "Invalid accountId." },
          { status: 400 },
        );
      }

      if (typeof tickerRaw !== "string" || tickerRaw.trim() === "") {
        return NextResponse.json(
          { ok: false, error: "ticker must be a non-empty string." },
          { status: 400 },
        );
      }

      if (sideRaw !== "BUY" && sideRaw !== "SELL") {
        return NextResponse.json(
          { ok: false, error: "side must be BUY or SELL." },
          { status: 400 },
        );
      }

      if (!isPositiveFinite(triggerPriceRaw)) {
        return NextResponse.json(
          { ok: false, error: "triggerPrice must be a positive finite number." },
          { status: 400 },
        );
      }

      if (!isPositiveFinite(qtyRaw)) {
        return NextResponse.json(
          { ok: false, error: "qty must be a positive finite number." },
          { status: 400 },
        );
      }

      if (
        lastPriceRaw !== undefined &&
        lastPriceRaw !== null &&
        !isPositiveFinite(lastPriceRaw)
      ) {
        return NextResponse.json(
          { ok: false, error: "lastPrice must be a positive finite number when provided." },
          { status: 400 },
        );
      }

      if (
        tradeUuidRaw !== undefined &&
        tradeUuidRaw !== null &&
        typeof tradeUuidRaw !== "string"
      ) {
        return NextResponse.json(
          { ok: false, error: "tradeUuid must be a string or null." },
          { status: 400 },
        );
      }

      const accountId = accountIdRaw as AccountId;
      const ticker = normalizeBrokerSymbol(tickerRaw);
      const side = sideRaw;
      const triggerPrice = triggerPriceRaw;
      const qty = qtyRaw;
      const lastPrice = isPositiveFinite(lastPriceRaw)
        ? lastPriceRaw
        : triggerPrice;
      const tradeUuid =
        typeof tradeUuidRaw === "string" && tradeUuidRaw.trim() !== ""
          ? tradeUuidRaw.trim()
          : null;

      const config = repo.getAdminConfig();
      const mode = config.brokerExecutionMode;

      const payload = buildKiteGttPayload({
        tradeUuid,
        accountId,
        ticker,
        side,
        triggerPrice,
        qty,
        lastPrice,
        mode,
      });

      const limitPrice = computeGttLimitPrice(triggerPrice);
      const gttOrder = repo.upsertGttOrder({
        tradeUuid,
        accountId,
        ticker,
        side,
        triggerPrice,
        limitPrice,
        qty,
        status: "PLANNED",
        payloadJson: JSON.stringify(payload),
      });

      const hasKiteEnv = Boolean(
        process.env.KITE_API_KEY?.trim() &&
          process.env.KITE_ACCESS_TOKEN?.trim(),
      );

      let oauthReady = false;
      let note: string | null = null;

      if (mode === "KITE_OAUTH") {
        if (hasKiteEnv) {
          oauthReady = true;
        } else {
          oauthReady = false;
          note =
            "KITE_API_KEY / KITE_ACCESS_TOKEN environment variables are not configured. Use the Payload/API Launcher (PAYLOAD_CSV) or configure env vars on the server.";
        }
      }

      return NextResponse.json(
        {
          ok: true,
          action,
          mode,
          oauthReady,
          note,
          gttOrder,
          payload,
        },
        { status: 201 },
      );
    }

    // action === "MARK_TRIGGERED"
    const gttOrderIdRaw = body.gttOrderId;
    const executionPriceRaw = body.executionPrice;
    const executionDateRaw = body.executionDate;

    if (
      typeof gttOrderIdRaw !== "number" ||
      !Number.isInteger(gttOrderIdRaw) ||
      gttOrderIdRaw <= 0
    ) {
      return NextResponse.json(
        { ok: false, error: "gttOrderId must be a positive integer." },
        { status: 400 },
      );
    }

    if (!isPositiveFinite(executionPriceRaw)) {
      return NextResponse.json(
        { ok: false, error: "executionPrice must be a positive finite number." },
        { status: 400 },
      );
    }

    if (!isValidIsoDate(executionDateRaw)) {
      return NextResponse.json(
        { ok: false, error: "executionDate must be a valid ISO date string." },
        { status: 400 },
      );
    }

    const result = transitionTriggeredBuyGttToOpenTrade(repo, {
      gttOrderId: gttOrderIdRaw,
      executionPrice: executionPriceRaw,
      executionDate: executionDateRaw,
    });

    return NextResponse.json({
      ok: true,
      action,
      ...result,
    });
  } catch (error) {
    const isNotFound =
      error instanceof Error && error.message.includes("not found");
    if (isNotFound) {
      return NextResponse.json(
        { ok: false, error: "GTT order not found." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { ok: false, error: "Failed to process GTT request." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
