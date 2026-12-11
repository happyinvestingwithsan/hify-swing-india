"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { OpenTradeRow } from "@/components/OpenHoldingsVisual";

interface CloseLotModalProps {
  trade: OpenTradeRow | null;
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
}

function fmtInr(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

export function CloseLotModal({
  trade,
  onClose,
  onRefresh,
}: CloseLotModalProps) {
  const [sellQtyStr, setSellQtyStr] = useState("");
  const [sellPriceStr, setSellPriceStr] = useState("");
  const [sellDate, setSellDate] = useState("");
  const [exitNotes, setExitNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!trade) return;
    setSellQtyStr(String(trade.remainingQty));
    const defaultPrice = trade.cmp ?? trade.targetPrice ?? trade.buyPrice;
    setSellPriceStr(String(defaultPrice));
    setSellDate(new Date().toISOString().slice(0, 10));
    setExitNotes("");
    setErrorMsg(null);
  }, [trade]);

  const preview = useMemo(() => {
    if (!trade) return null;
    const qty = Number(sellQtyStr);
    const price = Number(sellPriceStr);
    const validQty =
      Number.isInteger(qty) && qty >= 1 && qty <= trade.remainingQty;
    const validPrice = Number.isFinite(price) && price > 0;

    if (!validQty || !validPrice) {
      return {
        valid: false,
        costBasis: 0,
        proceeds: 0,
        realizedPnlInr: 0,
        realizedPct: 0,
        remainingAfter: trade.remainingQty,
      };
    }

    const costBasis = qty * trade.buyPrice;
    const proceeds = qty * price;
    const realizedPnlInr = proceeds - costBasis;
    const realizedPct = costBasis > 0 ? (realizedPnlInr / costBasis) * 100 : 0;
    const remainingAfter = trade.remainingQty - qty;

    return {
      valid: true,
      costBasis,
      proceeds,
      realizedPnlInr,
      realizedPct,
      remainingAfter,
    };
  }, [trade, sellQtyStr, sellPriceStr]);

  if (!trade || !preview) return null;

  const halfQty = Math.max(1, Math.floor(trade.remainingQty / 2));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trade) return;

    const sellQty = Number(sellQtyStr);
    const sellPrice = Number(sellPriceStr);

    if (
      !Number.isInteger(sellQty) ||
      sellQty < 1 ||
      sellQty > trade.remainingQty
    ) {
      setErrorMsg(
        `Sell Qty must be an integer between 1 and ${trade.remainingQty}.`
      );
      return;
    }

    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      setErrorMsg("Sell Price must be a positive number.");
      return;
    }

    if (!sellDate.trim()) {
      setErrorMsg("Sell Date is required.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/trades/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLOSE",
          tradeUuid: trade.tradeUuid,
          sellQty,
          sellPrice,
          sellDate: sellDate.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to close lot.");
      }

      if (exitNotes.trim()) {
        const noteRes = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ticker: trade.ticker,
            tradeUuid: trade.tradeUuid,
            accountId: trade.accountId,
            noteType: "EXIT",
            content: exitNotes.trim(),
            author: "USER",
          }),
        });
        const noteJson = (await noteRes.json()) as {
          ok: boolean;
          error?: string;
        };
        if (!noteRes.ok || !noteJson.ok) {
          throw new Error(
            noteJson.error ?? "Lot closed, but failed to save exit note."
          );
        }
      }

      await onRefresh();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to close lot.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-lot-title"
    >
      <div className="hify-card w-full max-w-lg rounded-xl p-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2
              id="close-lot-title"
              className="text-sm font-semibold text-[var(--text-main)]"
            >
              Close Lot (Non-FIFO) · {trade.ticker}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              UUID: {trade.tradeUuid} · {trade.accountId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-main)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Lot Reference Strip */}
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[var(--border)] bg-[var(--section-bg)] p-2.5 text-xs">
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Buy Price
            </div>
            <div className="font-mono font-semibold tabular-nums text-[var(--text-main)]">
              {fmtInr(trade.buyPrice)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Remaining Qty
            </div>
            <div className="font-mono font-semibold tabular-nums text-[var(--text-main)]">
              {trade.remainingQty}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              Buy Date
            </div>
            <div className="font-mono tabular-nums text-[var(--text-main)]">
              {trade.buyDate}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="close-sell-qty"
                  className="text-[11px] font-medium text-[var(--text-main)]"
                >
                  Sell Qty
                </label>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setSellQtyStr(String(halfQty))}
                    className="rounded border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-main)] hover:bg-[var(--primary-soft)]"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setSellQtyStr(String(trade.remainingQty))}
                    className="rounded border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-main)] hover:bg-[var(--primary-soft)]"
                  >
                    100% Full
                  </button>
                </div>
              </div>
              <input
                id="close-sell-qty"
                type="number"
                min={1}
                max={trade.remainingQty}
                step={1}
                value={sellQtyStr}
                onChange={(e) => setSellQtyStr(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] focus:border-[var(--primary)] focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="close-sell-price"
                className="mb-1 block text-[11px] font-medium text-[var(--text-main)]"
              >
                Sell Price (₹)
              </label>
              <input
                id="close-sell-price"
                type="number"
                min="0.05"
                step="0.05"
                value={sellPriceStr}
                onChange={(e) => setSellPriceStr(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] focus:border-[var(--primary)] focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="close-sell-date"
                className="mb-1 block text-[11px] font-medium text-[var(--text-main)]"
              >
                Sell Date
              </label>
              <input
                id="close-sell-date"
                type="date"
                value={sellDate}
                onChange={(e) => setSellDate(e.target.value)}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] focus:border-[var(--primary)] focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="close-exit-notes"
              className="mb-1 block text-[11px] font-medium text-[var(--text-main)]"
            >
              Exit Notes (optional)
            </label>
            <textarea
              id="close-exit-notes"
              rows={2}
              value={exitNotes}
              onChange={(e) => setExitNotes(e.target.value)}
              placeholder="Target achieved, trailing stop hit, thesis change..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>

          {/* Live Realized P&L Preview */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Live Realized P&amp;L Preview
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  Cost Basis
                </div>
                <div className="font-mono font-medium tabular-nums text-[var(--text-main)]">
                  {preview.valid ? fmtInr(preview.costBasis) : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  Proceeds
                </div>
                <div className="font-mono font-medium tabular-nums text-[var(--text-main)]">
                  {preview.valid ? fmtInr(preview.proceeds) : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  Realized P&amp;L
                </div>
                <div
                  className={`font-mono font-semibold tabular-nums ${
                    !preview.valid
                      ? "text-[var(--text-muted)]"
                      : preview.realizedPnlInr > 0
                      ? "text-[var(--success)]"
                      : preview.realizedPnlInr < 0
                      ? "text-[var(--error)]"
                      : "text-[var(--text-main)]"
                  }`}
                >
                  {preview.valid
                    ? `${preview.realizedPnlInr > 0 ? "+" : ""}${fmtInr(
                        preview.realizedPnlInr
                      )} (${preview.realizedPct > 0 ? "+" : ""}${preview.realizedPct.toFixed(
                        2
                      )}%)`
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  Rem Qty After
                </div>
                <div className="font-mono font-semibold tabular-nums text-[var(--text-main)]">
                  {preview.valid ? preview.remainingAfter : "—"}
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !preview.valid}
              className="btn-primary rounded-md px-3.5 py-1.5 text-xs disabled:opacity-50"
            >
              {submitting ? "Closing Lot..." : "Confirm Lot Exit"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
