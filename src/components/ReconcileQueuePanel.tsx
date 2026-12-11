"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitMerge,
  Split,
  Upload,
} from "lucide-react";
import type {
  ApprovedReconcileAction,
  ReconcilePreviewResult,
  ReconcileQueueItem,
  SplitLotSpec,
} from "@/lib/kite-reconciler";
import {
  ACCOUNT_LABELS,
  type Account,
  type AccountId,
  type BrokerType,
} from "@/lib/types";

interface ReconcileQueuePanelProps {
  accounts: Account[];
  onRefresh: () => void | Promise<void>;
}

export function ReconcileQueuePanel({
  accounts,
  onRefresh,
}: ReconcileQueuePanelProps) {
  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const [accountId, setAccountId] = useState<AccountId>(
    activeAccounts[0]?.id ?? "KITE_FATHER",
  );
  const [broker, setBroker] = useState<BrokerType>("KITE");
  const [journalCutoffDate, setJournalCutoffDate] = useState("2025-03-01");
  const [tradebookCsv, setTradebookCsv] = useState("");
  const [holdingsCsv, setHoldingsCsv] = useState("");
  const [preview, setPreview] = useState<ReconcilePreviewResult | null>(null);
  const [splitMap, setSplitMap] = useState<Record<string, SplitLotSpec[]>>({});
  const [sellAllocMap, setSellAllocMap] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function readCsvFile(file: File | undefined, setter: (v: string) => void) {
    if (!file) return;
    const text = await file.text();
    setter(text);
  }

  async function runPreview() {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "PREVIEW",
          accountId,
          broker,
          journalCutoffDate: journalCutoffDate || null,
          tradebookCsv,
          holdingsCsv,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        preview?: ReconcilePreviewResult;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.preview) {
        throw new Error(json.error || "Failed to generate reconciliation preview.");
      }
      setPreview(json.preview);
      const defaults: Record<string, boolean> = {};
      for (const item of json.preview.queue) {
        defaults[item.id] =
          item.kind === "NEW_BUY" || item.kind === "NEW_SELL";
      }
      setSelectedIds(defaults);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  function enableSplit(item: ReconcileQueueItem) {
    const half = Math.floor(item.qty / 2);
    const rem = item.qty - half;
    setSplitMap((prev) => ({
      ...prev,
      [item.id]: [
        { qty: half, strategy: "SWING", targetPrice: null },
        { qty: rem, strategy: "POSITIONAL", targetPrice: null },
      ],
    }));
  }

  async function commitApproved() {
    if (!preview) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const approvedActions: ApprovedReconcileAction[] = [];

      for (const item of preview.queue) {
        if (!selectedIds[item.id]) continue;

        if (item.kind === "NEW_BUY") {
          approvedActions.push({
            kind: "NEW_BUY",
            accountId: item.accountId,
            broker: item.broker,
            ticker: item.ticker,
            tradeDate: item.tradeDate,
            weightedAvgPrice: item.price,
            rawFills: item.rawFills,
            splits: splitMap[item.id],
          });
        } else if (item.kind === "NEW_SELL") {
          const chosenLotUuid =
            sellAllocMap[item.id] || item.candidateOpenLots[0]?.tradeUuid;
          if (!chosenLotUuid) {
            throw new Error(`Select a lot to close for SELL ${item.ticker}.`);
          }
          approvedActions.push({
            kind: "NEW_SELL",
            accountId: item.accountId,
            broker: item.broker,
            ticker: item.ticker,
            tradeDate: item.tradeDate,
            sellPrice: item.price,
            rawFills: item.rawFills,
            allocations: [{ parentTradeUuid: chosenLotUuid, qtyToClose: item.qty }],
          });
        } else if (item.kind === "MISSING_BUY_OR_TRANSFER") {
          approvedActions.push({
            kind: "MARK_TRANSFER",
            accountId: item.accountId,
            broker: item.broker,
            ticker: item.ticker,
            tradeDate: item.tradeDate,
            qty: item.qty,
            price: item.price,
          });
        }
      }

      if (approvedActions.length === 0) {
        throw new Error("Select at least one queue item to approve.");
      }

      const res = await fetch("/api/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "COMMIT",
          accountId,
          broker,
          approvedActions,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        executionsInserted?: number;
        lotsCreated?: number;
        lotsClosed?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Commit failed.");
      }

      setStatusMsg(
        `Committed: ${json.executionsInserted ?? 0} executions, ${json.lotsCreated ?? 0} lots created, ${json.lotsClosed ?? 0} lots closed.`,
      );
      await onRefresh();
      await runPreview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Commit failed.");
    } finally {
      setBusy(false);
    }
  }

  async function ingestPreCutoff() {
    if (!preview || preview.preCutoffExecutions.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "INGEST_PRE_CUTOFF",
          accountId,
          broker,
          preCutoffExecutions: preview.preCutoffExecutions,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        inserted?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to ingest pre-cutoff executions.");
      }
      setStatusMsg(
        `Ingested ${json.inserted ?? 0} pre-cutoff executions into FIFO/CA Tax ledger.`,
      );
      await runPreview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pre-cutoff ingest failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <GitMerge className="h-4 w-4 text-[var(--accent)]" />
            Kite / Broker Reconciliation &amp; Review Queue
          </h3>
          <p className="text-xs text-[var(--muted)]">
            Same-day fills auto-average; split lots for multiple targets, pick Non-FIFO sell lots, and export CA FIFO Tax CSV.
          </p>
        </div>

        <a
          href={`/api/reconcile?accountId=${accountId}&format=ca_csv`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
        >
          <Download className="h-3.5 w-3.5" />
          CA Tax FIFO CSV
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        <div>
          <label className="block text-xs text-[var(--muted)] mb-1">Account</label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value as AccountId)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {ACCOUNT_LABELS[acc.id] ?? acc.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--muted)] mb-1">Broker CSV Format</label>
          <select
            value={broker}
            onChange={(e) => setBroker(e.target.value as BrokerType)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm"
          >
            <option value="KITE">Zerodha Kite</option>
            <option value="DHAN">Dhan</option>
            <option value="GROWW">Groww</option>
            <option value="ANGEL">Angel One</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--muted)] mb-1">
            Journal Cutoff Date
          </label>
          <input
            type="date"
            value={journalCutoffDate}
            onChange={(e) => setJournalCutoffDate(e.target.value)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--muted)] mb-1">Tradebook CSV</label>
          <label className="flex items-center gap-2 rounded-lg border border-dashed border-[var(--border)] px-3 py-1.5 text-xs cursor-pointer hover:bg-[var(--surface-muted)]">
            <Upload className="h-3.5 w-3.5" />
            <span>{tradebookCsv ? "Tradebook loaded" : "Upload Tradebook"}</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => readCsvFile(e.target.files?.[0], setTradebookCsv)}
            />
          </label>
        </div>

        <div>
          <label className="block text-xs text-[var(--muted)] mb-1">Holdings CSV</label>
          <label className="flex items-center gap-2 rounded-lg border border-dashed border-[var(--border)] px-3 py-1.5 text-xs cursor-pointer hover:bg-[var(--surface-muted)]">
            <Upload className="h-3.5 w-3.5" />
            <span>{holdingsCsv ? "Holdings loaded" : "Upload Holdings"}</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => readCsvFile(e.target.files?.[0], setHoldingsCsv)}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runPreview}
          disabled={busy || (!tradebookCsv && !holdingsCsv)}
          className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-zinc-950 disabled:opacity-50"
        >
          {busy ? "Analyzing..." : "Preview Reconciliation Queue"}
        </button>

        {preview && preview.preCutoffExecutionCount > 0 && (
          <button
            type="button"
            onClick={ingestPreCutoff}
            disabled={busy}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-1.5 text-xs font-semibold hover:bg-[var(--bg)] disabled:opacity-50"
          >
            Ingest {preview.preCutoffExecutionCount} Pre-Cutoff Rows (FIFO/Tax Only)
          </button>
        )}

        {preview && preview.queue.length > 0 && (
          <button
            type="button"
            onClick={commitApproved}
            disabled={busy}
            className="rounded-lg bg-[var(--success)] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Approve &amp; Commit Selected
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          {statusMsg}
        </div>
      )}

      {preview && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4 text-xs text-[var(--muted)]">
            <span>Matched Holdings: <strong className="text-[var(--fg)]">{preview.matchedHoldingsCount}</strong></span>
            <span>Queue Items: <strong className="text-[var(--fg)]">{preview.queue.length}</strong></span>
            <span>FIFO Realized P&amp;L: <strong className="text-[var(--fg)]">₹{preview.fifoSummary.totalRealizedPnlInr.toLocaleString("en-IN")}</strong></span>
          </div>

          {preview.queue.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              DB matches Broker CSVs with 0 pending conflicts.
            </div>
          ) : (
            <div className="space-y-2">
              {preview.queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedIds[item.id])}
                        onChange={(e) =>
                          setSelectedIds((prev) => ({
                            ...prev,
                            [item.id]: e.target.checked,
                          }))
                        }
                      />
                      <span>{item.ticker}</span>
                      <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px]">
                        {item.kind}
                      </span>
                      <span className="font-mono">
                        Qty {item.qty} @ ₹{item.price}
                      </span>
                    </label>

                    {item.kind === "NEW_BUY" && !splitMap[item.id] && (
                      <button
                        type="button"
                        onClick={() => enableSplit(item)}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] hover:bg-[var(--surface-muted)]"
                      >
                        <Split className="h-3 w-3" />
                        Split Lot
                      </button>
                    )}
                  </div>

                  <p className="text-[var(--muted)] flex items-center gap-1.5">
                    {item.kind === "CORPORATE_ACTION_GUARD" && (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    )}
                    {item.suggestedAction}
                  </p>

                  {item.kind === "NEW_SELL" && item.candidateOpenLots.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--muted)]">Close Lot (Non-FIFO):</span>
                      <select
                        value={
                          sellAllocMap[item.id] ||
                          item.candidateOpenLots[0]?.tradeUuid
                        }
                        onChange={(e) =>
                          setSellAllocMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
                      >
                        {item.candidateOpenLots.map((lot) => (
                          <option key={lot.tradeUuid} value={lot.tradeUuid}>
                            {lot.buyDate} | Qty {lot.remainingQty} @ ₹{lot.buyPrice} ({lot.strategy})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {splitMap[item.id] && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {splitMap[item.id].map((sp, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 rounded border border-[var(--border)] p-1.5"
                        >
                          <input
                            type="number"
                            value={sp.qty}
                            onChange={(e) => {
                              const next = [...splitMap[item.id]];
                              next[idx] = { ...sp, qty: Number(e.target.value) };
                              setSplitMap((prev) => ({ ...prev, [item.id]: next }));
                            }}
                            className="w-16 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono"
                          />
                          <input
                            type="text"
                            value={sp.strategy}
                            placeholder="Strategy"
                            onChange={(e) => {
                              const next = [...splitMap[item.id]];
                              next[idx] = { ...sp, strategy: e.target.value };
                              setSplitMap((prev) => ({ ...prev, [item.id]: next }));
                            }}
                            className="w-28 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                          />
                          <input
                            type="number"
                            value={sp.targetPrice ?? ""}
                            placeholder="Target ₹"
                            onChange={(e) => {
                              const next = [...splitMap[item.id]];
                              next[idx] = {
                                ...sp,
                                targetPrice: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              };
                              setSplitMap((prev) => ({ ...prev, [item.id]: next }));
                            }}
                            className="w-24 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
