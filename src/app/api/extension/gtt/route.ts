import { NextRequest, NextResponse } from "next/server";
import { buildKiteGttPayload, normalizeBrokerSymbol } from "@/lib/broker-bridge";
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

  const ticker = normalizeBrokerSymbol(
    typeof body.symbol === "string" ? body.symbol : "",
  );
  const side = body.side === "SELL" ? "SELL" : "BUY";
  const triggerPrice = Number(body.triggerPrice);
  const qty = Number(body.qty);
  const lastPrice = Number(body.lastPrice ?? triggerPrice);
  const accountId: AccountId = isValidAccountId(body.accountId)
    ? body.accountId
    : "KITE_FATHER";

  if (!ticker || !Number.isFinite(triggerPrice) || triggerPrice <= 0 || !Number.isFinite(qty) || qty <= 0) {
    return NextResponse.json(
      { ok: false, error: "Valid symbol, triggerPrice (>0), and qty (>0) are required." },
      { status: 400 },
    );
  }

  const repo = new IndianJournalRepository();
  try {
    const config = repo.getAdminConfig();
    const payload = buildKiteGttPayload({
      tradeUuid: typeof body.tradeUuid === "string" ? body.tradeUuid : null,
      accountId,
      ticker,
      side,
      triggerPrice,
      qty,
      lastPrice,
      mode: config.brokerExecutionMode,
    });

    const order = repo.upsertGttOrder({
      tradeUuid: payload.tradeUuid,
      accountId: payload.accountId,
      ticker: payload.condition.tradingsymbol,
      side,
      triggerPrice,
      limitPrice: payload.orders[0].price,
      qty,
      status: "PLANNED",
      payloadJson: JSON.stringify(payload),
    });

    return NextResponse.json({ ok: true, order, payload }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to create GTT." },
      { status: 400 },
    );
  } finally {
    repo.close();
  }
}
