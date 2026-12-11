"use client";

import { useEffect, useState } from "react";
import {
  Account,
  AccountId,
  AdminConfig,
  BrokerExecutionMode,
  BrokerType,
  CapitalAllocationMode,
  DEFAULT_ACTION_FILTERS,
  ListUniverse,
  MarketCapRankCutoffs,
  MarketCapTier,
} from "@/lib/types";
import type { ParityRow, SanSpfImportSummary } from "@/lib/sanspf-importer";
import type { BrokerHoldingsReconciliationRow } from "@/lib/broker-bridge";
import { ReconcileQueuePanel } from "@/components/ReconcileQueuePanel";

interface AdminConfigTabProps {
  config: AdminConfig;
  accounts: Account[];
  onRefresh: () => Promise<void> | void;
}

interface AccountDraft {
  id: AccountId;
  name: string;
  broker: BrokerType;
  capitalBaseInr: string;
  availableCashInr: string;
  isActive: boolean;
}

interface SanSpfImportResponse {
  ok: boolean;
  summary?: SanSpfImportSummary;
  parity?: ParityRow[];
  error?: string;
}

interface BrokerImportResponse {
  ok: boolean;
  kind?: "TRADEBOOK" | "HOLDINGS";
  broker?: BrokerType;
  accountId?: AccountId;
  parsedCount?: number;
  buyRowsCount?: number;
  sellRowsCount?: number;
  importedCount?: number;
  skippedExistingCount?: number;
  reconciliation?: BrokerHoldingsReconciliationRow[];
  error?: string;
}

const MARKET_CAP_TIERS: MarketCapTier[] = ["LARGE", "MID", "SMALL", "MICRO"];
const RANK_TIERS: Array<keyof MarketCapRankCutoffs> = ["LARGE", "MID", "SMALL"];
const MATRIX_UNIVERSES: ListUniverse[] = ["F40", "E40", "S200", "OTHER"];

function buildAccountDrafts(accounts: Account[]): AccountDraft[] {
  return accounts.map((acc) => ({
    id: acc.id,
    name: acc.name,
    broker: acc.broker,
    capitalBaseInr: String(acc.capitalBaseInr),
    availableCashInr: String(acc.availableCashInr),
    isActive: acc.isActive,
  }));
}

export function AdminConfigTab({
  config,
  accounts,
  onRefresh,
}: AdminConfigTabProps) {
  // Section A: Market Cap Thresholds & Rank Cutoffs
  const [capLimits, setCapLimits] = useState<Record<MarketCapTier, string>>({
    LARGE: String(config.marketCapLimits.LARGE),
    MID: String(config.marketCapLimits.MID),
    SMALL: String(config.marketCapLimits.SMALL),
    MICRO: String(config.marketCapLimits.MICRO),
  });
  const [rankCutoffs, setRankCutoffs] = useState<
    Record<keyof MarketCapRankCutoffs, string>
  >({
    LARGE: String(config.marketCapRankCutoffs.LARGE),
    MID: String(config.marketCapRankCutoffs.MID),
    SMALL: String(config.marketCapRankCutoffs.SMALL),
  });
  const [cScrMinTriggerPct, setCScrMinTriggerPct] = useState<string>(
    String(config.cScrMinTriggerPct)
  );
  const [savingThresholds, setSavingThresholds] = useState(false);

  // Section B: Capital Base & Execution Mode
  const [capitalMode, setCapitalMode] = useState<CapitalAllocationMode>(
    config.capitalAllocationMode
  );
  const [execMode, setExecMode] = useState<BrokerExecutionMode>(
    config.brokerExecutionMode
  );
  const [accountDrafts, setAccountDrafts] = useState<AccountDraft[]>(() =>
    buildAccountDrafts(accounts)
  );
  const [savingCapital, setSavingCapital] = useState(false);

  // Section C: Custom Action Filter Enum Manager
  const [customFilters, setCustomFilters] = useState<string[]>(
    config.customActionFilters
  );
  const [newFilterInput, setNewFilterInput] = useState("");
  const [savingFilters, setSavingFilters] = useState(false);

  // Section D: Strategy-to-List Matrix
  const [matrix, setMatrix] = useState<Record<string, ListUniverse[]>>(
    config.strategyListMatrix
  );
  const [newStrategyName, setNewStrategyName] = useState("");
  const [newStrategyUniverses, setNewStrategyUniverses] = useState<
    ListUniverse[]
  >(["F40"]);
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Section E: Workbook & Broker Importer + Parity Report
  const [importingDefault, setImportingDefault] = useState(false);
  const [importingXlsx, setImportingXlsx] = useState(false);
  const [xlsxFile, setXlsxFile] = useState<File | null>(null);
  const [sanSpfResult, setSanSpfResult] = useState<SanSpfImportResponse | null>(
    null
  );

  const [brokerAccountId, setBrokerAccountId] = useState<AccountId>(
    accounts[0]?.id ?? "KITE_SELF"
  );
  const [brokerType, setBrokerType] = useState<BrokerType>(
    accounts[0]?.broker ?? "KITE"
  );
  const [brokerKind, setBrokerKind] = useState<"TRADEBOOK" | "HOLDINGS">(
    "TRADEBOOK"
  );
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importingBroker, setImportingBroker] = useState(false);
  const [brokerResult, setBrokerResult] = useState<BrokerImportResponse | null>(
    null
  );

  // Feedback banner
  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Sync local drafts when props update from parent refresh
  useEffect(() => {
    setCapLimits({
      LARGE: String(config.marketCapLimits.LARGE),
      MID: String(config.marketCapLimits.MID),
      SMALL: String(config.marketCapLimits.SMALL),
      MICRO: String(config.marketCapLimits.MICRO),
    });
    setRankCutoffs({
      LARGE: String(config.marketCapRankCutoffs.LARGE),
      MID: String(config.marketCapRankCutoffs.MID),
      SMALL: String(config.marketCapRankCutoffs.SMALL),
    });
    setCScrMinTriggerPct(String(config.cScrMinTriggerPct));
    setCapitalMode(config.capitalAllocationMode);
    setExecMode(config.brokerExecutionMode);
    setCustomFilters(config.customActionFilters);
    setMatrix(config.strategyListMatrix);
  }, [config]);

  useEffect(() => {
    setAccountDrafts(buildAccountDrafts(accounts));
  }, [accounts]);

  async function patchConfig(payload: Record<string, unknown>, successText: string) {
    setStatusBanner(null);
    const res = await fetch("/api/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !json.ok) {
      throw new Error(json.error ?? "Configuration update failed.");
    }
    setStatusBanner({ type: "success", text: successText });
    await onRefresh();
  }

  // Handler A: Save Market Cap Thresholds & Rank Cutoffs
  async function handleSaveThresholds(e: React.FormEvent) {
    e.preventDefault();
    const parsedLimits: Record<MarketCapTier, number> = {
      LARGE: Number(capLimits.LARGE),
      MID: Number(capLimits.MID),
      SMALL: Number(capLimits.SMALL),
      MICRO: Number(capLimits.MICRO),
    };
    for (const tier of MARKET_CAP_TIERS) {
      const val = parsedLimits[tier];
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        setStatusBanner({
          type: "error",
          text: `${tier} cap limit must be between 0 and 100.`,
        });
        return;
      }
    }

    const parsedCutoffs: MarketCapRankCutoffs = {
      LARGE: Number(rankCutoffs.LARGE),
      MID: Number(rankCutoffs.MID),
      SMALL: Number(rankCutoffs.SMALL),
    };
    for (const tier of RANK_TIERS) {
      const val = parsedCutoffs[tier];
      if (!Number.isInteger(val) || val <= 0) {
        setStatusBanner({
          type: "error",
          text: `${tier} rank cutoff must be a positive integer.`,
        });
        return;
      }
    }

    const parsedTrigger = Number(cScrMinTriggerPct);
    if (!Number.isFinite(parsedTrigger) || parsedTrigger <= 0) {
      setStatusBanner({
        type: "error",
        text: "cScrMinTriggerPct must be a positive number.",
      });
      return;
    }

    setSavingThresholds(true);
    try {
      await patchConfig(
        {
          config: {
            marketCapLimits: parsedLimits,
            marketCapRankCutoffs: parsedCutoffs,
            cScrMinTriggerPct: parsedTrigger,
          },
        },
        "Market cap thresholds, rank cutoffs, and trigger % saved."
      );
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save thresholds.",
      });
    } finally {
      setSavingThresholds(false);
    }
  }

  // Handler B: Save Capital Base & Execution Mode
  async function handleSaveCapitalAndMode(e: React.FormEvent) {
    e.preventDefault();
    const accountsPayload: Array<{
      id: AccountId;
      capitalBaseInr: number;
      availableCashInr: number;
      isActive: boolean;
    }> = [];

    for (const draft of accountDrafts) {
      const cap = Number(draft.capitalBaseInr);
      const cash = Number(draft.availableCashInr);
      if (!Number.isFinite(cap) || cap < 0) {
        setStatusBanner({
          type: "error",
          text: `${draft.name}: Capital Base must be a non-negative number.`,
        });
        return;
      }
      if (!Number.isFinite(cash) || cash < 0) {
        setStatusBanner({
          type: "error",
          text: `${draft.name}: Available Cash must be a non-negative number.`,
        });
        return;
      }
      accountsPayload.push({
        id: draft.id,
        capitalBaseInr: cap,
        availableCashInr: cash,
        isActive: draft.isActive,
      });
    }

    setSavingCapital(true);
    try {
      await patchConfig(
        {
          config: {
            capitalAllocationMode: capitalMode,
            brokerExecutionMode: execMode,
          },
          accounts: accountsPayload,
        },
        "Capital bases, available cash, and execution modes saved."
      );
    } catch (err) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save capital configuration.",
      });
    } finally {
      setSavingCapital(false);
    }
  }

  // Handler C: Add / Remove Custom Action Filter
  async function updateCustomFilters(nextFilters: string[], msg: string) {
    setSavingFilters(true);
    try {
      await patchConfig(
        { config: { customActionFilters: nextFilters } },
        msg
      );
      setCustomFilters(nextFilters);
    } catch (err) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update custom action filters.",
      });
    } finally {
      setSavingFilters(false);
    }
  }

  function handleAddCustomFilter(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFilterInput.trim();
    if (!trimmed) return;
    const isDuplicate =
      DEFAULT_ACTION_FILTERS.some(
        (d) => d.toLowerCase() === trimmed.toLowerCase()
      ) ||
      customFilters.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      setStatusBanner({
        type: "error",
        text: `Status '${trimmed}' already exists.`,
      });
      return;
    }
    const next = [...customFilters, trimmed];
    setNewFilterInput("");
    void updateCustomFilters(next, `Added custom status '${trimmed}'.`);
  }

  function handleRemoveCustomFilter(target: string) {
    const next = customFilters.filter((item) => item !== target);
    void updateCustomFilters(next, `Removed custom status '${target}'.`);
  }

  // Handler D: Strategy-to-List Matrix
  function toggleMatrixUniverse(strategy: string, universe: ListUniverse) {
    setMatrix((prev) => {
      const current = prev[strategy] ?? [];
      const exists = current.includes(universe);
      const next = exists
        ? current.filter((u) => u !== universe)
        : [...current, universe];
      return { ...prev, [strategy]: next };
    });
  }

  function handleRemoveStrategyRow(strategy: string) {
    setMatrix((prev) => {
      const next = { ...prev };
      delete next[strategy];
      return next;
    });
  }

  function handleAddStrategyRow(e: React.FormEvent) {
    e.preventDefault();
    const key = newStrategyName.trim().toUpperCase();
    if (!key) return;
    if (matrix[key]) {
      setStatusBanner({
        type: "error",
        text: `Strategy '${key}' already exists in matrix.`,
      });
      return;
    }
    setMatrix((prev) => ({
      ...prev,
      [key]: newStrategyUniverses.length > 0 ? [...newStrategyUniverses] : ["OTHER"],
    }));
    setNewStrategyName("");
    setNewStrategyUniverses(["F40"]);
  }

  async function handleSaveMatrix() {
    setSavingMatrix(true);
    try {
      await patchConfig(
        { config: { strategyListMatrix: matrix } },
        "Strategy-to-List matrix saved."
      );
    } catch (err) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save strategy-to-list matrix.",
      });
    } finally {
      setSavingMatrix(false);
    }
  }

  // Handler E1: Import Default SanSPF_latest.xlsx
  async function handleImportDefaultWorkbook() {
    setImportingDefault(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/import/sanspf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useDefaultWorkbook: true }),
      });
      const json = (await res.json()) as SanSpfImportResponse;
      setSanSpfResult(json);
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Default workbook import failed.");
      }
      setStatusBanner({
        type: "success",
        text: "SanSPF_latest.xlsx imported and parity report generated.",
      });
      await onRefresh();
    } catch (err) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to import default workbook.",
      });
    } finally {
      setImportingDefault(false);
    }
  }

  // Handler E2: Upload .xlsx Workbook
  async function handleUploadXlsx(e: React.FormEvent) {
    e.preventDefault();
    if (!xlsxFile) {
      setStatusBanner({
        type: "error",
        text: "Please select an .xlsx workbook file first.",
      });
      return;
    }
    setImportingXlsx(true);
    setStatusBanner(null);
    try {
      const formData = new FormData();
      formData.append("file", xlsxFile);
      const res = await fetch("/api/import/sanspf", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as SanSpfImportResponse;
      setSanSpfResult(json);
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Workbook upload failed.");
      }
      setStatusBanner({
        type: "success",
        text: `Imported ${xlsxFile.name} and generated parity report.`,
      });
      await onRefresh();
    } catch (err) {
      setStatusBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to upload .xlsx.",
      });
    } finally {
      setImportingXlsx(false);
    }
  }

  // Handler E3: Upload Kite / Dhan CSV
  async function handleUploadBrokerCsv(e: React.FormEvent) {
    e.preventDefault();
    if (!csvFile) {
      setStatusBanner({
        type: "error",
        text: "Please select a Kite or Dhan .csv file first.",
      });
      return;
    }
    setImportingBroker(true);
    setStatusBanner(null);
    try {
      const formData = new FormData();
      formData.append("file", csvFile);
      formData.append("accountId", brokerAccountId);
      formData.append("broker", brokerType);
      formData.append("kind", brokerKind);
      const res = await fetch("/api/broker/import", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as BrokerImportResponse;
      setBrokerResult(json);
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Broker CSV import failed.");
      }
      setStatusBanner({
        type: "success",
        text: `${brokerType} ${brokerKind} CSV processed for ${brokerAccountId}.`,
      });
      await onRefresh();
    } catch (err) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to process broker CSV.",
      });
    } finally {
      setImportingBroker(false);
    }
  }

  const strategyKeys = Object.keys(matrix).sort();

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            statusBanner.type === "success"
              ? "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]"
              : "border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)]"
          }`}
        >
          <span className="font-medium">{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION A: Market Cap Thresholds & Rank Cutoffs */}
      <section className="hify-card rounded-xl p-5">
        <form onSubmit={handleSaveThresholds} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-main)]">
                1. Market Cap Thresholds &amp; Rank Cutoffs
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Single-ticker allocation ceilings (% of Capital Base), NSE rank
                tier boundaries, and cScr min trigger %.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingThresholds}
              className="btn-primary rounded-lg px-3.5 py-1.5 text-xs disabled:opacity-50"
            >
              {savingThresholds ? "Saving..." : "Save Thresholds"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {MARKET_CAP_TIERS.map((tier) => (
              <label
                key={tier}
                className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {tier} Cap Limit (%)
                </span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={capLimits[tier]}
                  onChange={(e) =>
                    setCapLimits((prev) => ({ ...prev, [tier]: e.target.value }))
                  }
                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono tabular-nums text-sm font-semibold text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {RANK_TIERS.map((tier) => (
              <label
                key={tier}
                className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {tier} Rank Cutoff (&le;)
                </span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={rankCutoffs[tier]}
                  onChange={(e) =>
                    setRankCutoffs((prev) => ({
                      ...prev,
                      [tier]: e.target.value,
                    }))
                  }
                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono tabular-nums text-sm font-semibold text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                />
              </label>
            ))}

            <label className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                cScr Min Trigger (%)
              </span>
              <input
                type="number"
                step="0.05"
                min="0.01"
                value={cScrMinTriggerPct}
                onChange={(e) => setCScrMinTriggerPct(e.target.value)}
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono tabular-nums text-sm font-semibold text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
              />
            </label>
          </div>
        </form>
      </section>

      {/* SECTION B: Capital Base & Execution Mode */}
      <section className="hify-card rounded-xl p-5">
        <form onSubmit={handleSaveCapitalAndMode} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-main)]">
                2. Capital Base &amp; Execution Mode
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Configure allocation pooling, Kite/CSV execution mode, and
                per-account capital &amp; cash headroom.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingCapital}
              className="btn-primary rounded-lg px-3.5 py-1.5 text-xs disabled:opacity-50"
            >
              {savingCapital ? "Saving..." : "Save Capital & Mode"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Capital Allocation Mode
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                {(["CONSOLIDATED", "PER_ACCOUNT"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCapitalMode(mode)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      capitalMode === mode
                        ? "bg-[var(--primary)] font-semibold text-[#18181b]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Broker Execution Mode
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                {(["PAYLOAD_CSV", "KITE_OAUTH"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setExecMode(mode)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      execMode === mode
                        ? "bg-[var(--primary)] font-semibold text-[#18181b]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
                <tr>
                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">
                    Account
                  </th>
                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">
                    Broker
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                    Capital Base (₹)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                    Available Cash (₹)
                  </th>
                  <th className="px-3 py-2 text-center font-semibold text-[var(--text-muted)]">
                    Active
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {accountDrafts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="px-3 py-2.5 font-semibold text-[var(--text-main)]">
                      {acc.name}
                      <span className="ml-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                        ({acc.id})
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {acc.broker}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        value={acc.capitalBaseInr}
                        onChange={(e) =>
                          setAccountDrafts((prev) =>
                            prev.map((row) =>
                              row.id === acc.id
                                ? { ...row, capitalBaseInr: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-36 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-right font-mono tabular-nums text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={acc.availableCashInr}
                        onChange={(e) =>
                          setAccountDrafts((prev) =>
                            prev.map((row) =>
                              row.id === acc.id
                                ? { ...row, availableCashInr: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-36 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-right font-mono tabular-nums text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={acc.isActive}
                        onChange={(e) =>
                          setAccountDrafts((prev) =>
                            prev.map((row) =>
                              row.id === acc.id
                                ? { ...row, isActive: e.target.checked }
                                : row
                            )
                          )
                        }
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      </section>

      {/* SECTION C: Custom Action Filter Enum Manager */}
      <section className="hify-card rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            3. Custom Action Filter Enum Manager
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Core workflow statuses are locked. Add or remove custom triage tags
            for Opportunities &amp; Open Trades.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Locked Default Statuses
            </div>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_ACTION_FILTERS.map((status) => (
                <span
                  key={status}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1 text-xs font-medium text-[var(--text-muted)]"
                >
                  <span aria-hidden="true">🔒</span>
                  <span>{status}</span>
                </span>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Custom Statuses
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {customFilters.length === 0 ? (
                <span className="text-xs text-[var(--text-muted)]">
                  No custom action filters configured.
                </span>
              ) : (
                customFilters.map((status) => (
                  <span
                    key={status}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 bg-[var(--primary-soft)] px-3 py-1 text-xs font-medium text-[var(--primary-deep)] dark:text-[var(--primary-light)]"
                  >
                    <span>{status}</span>
                    <button
                      type="button"
                      disabled={savingFilters}
                      onClick={() => handleRemoveCustomFilter(status)}
                      aria-label={`Remove ${status}`}
                      className="ml-0.5 rounded-full px-1 text-xs font-bold hover:bg-[var(--primary)]/20 disabled:opacity-50"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddCustomFilter}
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            <input
              type="text"
              value={newFilterInput}
              onChange={(e) => setNewFilterInput(e.target.value)}
              placeholder="New status label (e.g. Earnings Watch)"
              className="w-64 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={savingFilters || !newFilterInput.trim()}
              className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              + Add Custom Status
            </button>
          </form>
        </div>
      </section>

      {/* SECTION D: Strategy-to-List (F40 / E40 / S200) Matrix */}
      <section className="hify-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-main)]">
              4. Strategy-to-List (F40 / E40 / S200) Matrix
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Map each strategy to allowed stock universes for priority ranking
              and screening.
            </p>
          </div>
          <button
            type="button"
            disabled={savingMatrix}
            onClick={handleSaveMatrix}
            className="btn-primary rounded-lg px-3.5 py-1.5 text-xs disabled:opacity-50"
          >
            {savingMatrix ? "Saving..." : "Save Matrix"}
          </button>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
              <tr>
                <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">
                  Strategy
                </th>
                {MATRIX_UNIVERSES.map((u) => (
                  <th
                    key={u}
                    className="px-3 py-2 text-center font-semibold text-[var(--text-muted)]"
                  >
                    {u}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {strategyKeys.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-4 text-center text-xs text-[var(--text-muted)]"
                  >
                    No strategy mappings configured. Add one below.
                  </td>
                </tr>
              ) : (
                strategyKeys.map((strategy) => {
                  const allowed = matrix[strategy] ?? [];
                  return (
                    <tr key={strategy}>
                      <td className="px-3 py-2 font-mono font-semibold text-[var(--text-main)]">
                        {strategy}
                      </td>
                      {MATRIX_UNIVERSES.map((u) => (
                        <td key={u} className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={allowed.includes(u)}
                            onChange={() => toggleMatrixUniverse(strategy, u)}
                            aria-label={`${strategy} ${u}`}
                            className="h-4 w-4 accent-[var(--primary)]"
                          />
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveStrategyRow(strategy)}
                          className="rounded px-2 py-0.5 text-[11px] font-medium text-[var(--error)] hover:bg-[var(--error)]/10"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleAddStrategyRow}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3"
        >
          <input
            type="text"
            value={newStrategyName}
            onChange={(e) => setNewStrategyName(e.target.value)}
            placeholder="Strategy code (e.g. VCP_20)"
            className="w-48 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
          />
          <div className="flex flex-wrap items-center gap-3">
            {MATRIX_UNIVERSES.map((u) => (
              <label
                key={u}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--text-main)]"
              >
                <input
                  type="checkbox"
                  checked={newStrategyUniverses.includes(u)}
                  onChange={() =>
                    setNewStrategyUniverses((prev) =>
                      prev.includes(u)
                        ? prev.filter((item) => item !== u)
                        : [...prev, u]
                    )
                  }
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                />
                <span>{u}</span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={!newStrategyName.trim()}
            className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            + Add Strategy
          </button>
        </form>
      </section>

      {/* SECTION E: Workbook & Broker Importer + Parity Report */}
      <section className="hify-card rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            5. Workbook &amp; Broker Importer + Parity Report
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Seed or sync from SanSPF_latest.xlsx, or reconcile Zerodha Kite /
            Dhan tradebook &amp; holdings CSVs.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* SanSPF Workbook Importer */}
          <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text-main)]">
                SanSPF Workbook (.xlsx)
              </div>
              <button
                type="button"
                disabled={importingDefault}
                onClick={handleImportDefaultWorkbook}
                className="btn-primary rounded-lg px-3 py-1.5 text-xs disabled:opacity-50"
              >
                {importingDefault
                  ? "Importing..."
                  : "Import Default SanSPF_latest.xlsx"}
              </button>
            </div>

            <form
              onSubmit={handleUploadXlsx}
              className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3"
            >
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => setXlsxFile(e.target.files?.[0] ?? null)}
                className="flex-1 text-xs text-[var(--text-muted)] file:mr-2 file:rounded file:border file:border-[var(--border)] file:bg-[var(--surface)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-main)]"
              />
              <button
                type="submit"
                disabled={importingXlsx || !xlsxFile}
                className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                {importingXlsx ? "Uploading..." : "Upload .xlsx"}
              </button>
            </form>
          </div>

          {/* Kite / Dhan CSV Importer */}
          <form
            onSubmit={handleUploadBrokerCsv}
            className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4"
          >
            <div className="text-xs font-semibold text-[var(--text-main)]">
              Broker CSV Import (Kite / Dhan)
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={brokerAccountId}
                onChange={(e) => {
                  const nextId = e.target.value as AccountId;
                  setBrokerAccountId(nextId);
                  setBrokerType(nextId === "DHAN_FATHER" ? "DHAN" : "KITE");
                }}
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.id})
                  </option>
                ))}
              </select>

              <select
                value={brokerType}
                onChange={(e) => setBrokerType(e.target.value as BrokerType)}
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
              >
                <option value="KITE">KITE</option>
                <option value="DHAN">DHAN</option>
              </select>

              <select
                value={brokerKind}
                onChange={(e) =>
                  setBrokerKind(e.target.value as "TRADEBOOK" | "HOLDINGS")
                }
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
              >
                <option value="TRADEBOOK">TRADEBOOK</option>
                <option value="HOLDINGS">HOLDINGS</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                className="flex-1 text-xs text-[var(--text-muted)] file:mr-2 file:rounded file:border file:border-[var(--border)] file:bg-[var(--surface)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-main)]"
              />
              <button
                type="submit"
                disabled={importingBroker || !csvFile}
                className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                {importingBroker ? "Processing..." : "Import CSV"}
              </button>
            </div>
          </form>
        </div>

        {/* SanSPF Import Error (inline near Section 5) */}
        {sanSpfResult && !sanSpfResult.ok && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {sanSpfResult.error ?? "Workbook import failed."}
          </div>
        )}

        {/* SanSPF Parity Report Table */}
        {sanSpfResult?.ok && sanSpfResult.parity && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-main)]">
                Workbook Parity Report
              </span>
              {sanSpfResult.summary && (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Opps: {sanSpfResult.summary.opportunitiesImported} · Open:{" "}
                  {sanSpfResult.summary.openTradesImported} · Closed:{" "}
                  {sanSpfResult.summary.closedTradesImported} · Strategies:{" "}
                  {sanSpfResult.summary.strategiesImported}
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">
                      Metric / Sheet
                    </th>
                    <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                      Source
                    </th>
                    <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                      DB
                    </th>
                    <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                      Delta
                    </th>
                    <th className="px-3 py-2 text-center font-semibold text-[var(--text-muted)]">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {sanSpfResult.parity.map((row) => (
                    <tr key={row.metric}>
                      <td className="px-3 py-2 font-medium text-[var(--text-main)]">
                        {row.metric}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.sourceValue.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-main)]">
                        {row.dbValue.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-muted)]">
                        {row.delta.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            row.status === "MATCH"
                              ? "bg-[var(--success)]/15 text-[var(--success)]"
                              : "bg-[var(--error)]/15 text-[var(--error)]"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Broker CSV Result / Holdings Reconciliation Table */}
        {brokerResult?.ok && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-main)]">
                Broker Import Result ({brokerResult.broker} ·{" "}
                {brokerResult.kind})
              </span>
              {brokerResult.kind === "TRADEBOOK" ? (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Parsed: {brokerResult.parsedCount ?? 0} · Buys:{" "}
                  {brokerResult.buyRowsCount ?? 0} · Imported:{" "}
                  {brokerResult.importedCount ?? 0} · Skipped:{" "}
                  {brokerResult.skippedExistingCount ?? 0}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Parsed Holdings: {brokerResult.parsedCount ?? 0}
                </span>
              )}
            </div>

            {brokerResult.kind === "HOLDINGS" &&
              brokerResult.reconciliation &&
              brokerResult.reconciliation.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-raised)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">
                          Ticker
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                          Source Qty
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                          DB Qty
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-[var(--text-muted)]">
                          Delta
                        </th>
                        <th className="px-3 py-2 text-center font-semibold text-[var(--text-muted)]">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {brokerResult.reconciliation.map((row) => (
                        <tr key={row.ticker}>
                          <td className="px-3 py-2 font-mono font-semibold text-[var(--text-main)]">
                            {row.ticker}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-main)]">
                            {row.brokerQty}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-main)]">
                            {row.dbQty}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-muted)]">
                            {row.qtyDelta}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                row.status === "MATCH"
                                  ? "bg-[var(--success)]/15 text-[var(--success)]"
                                  : "bg-[var(--error)]/15 text-[var(--error)]"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </div>
        )}
      </section>

      <ReconcileQueuePanel accounts={accounts} onRefresh={onRefresh} />
    </div>
  );
}
