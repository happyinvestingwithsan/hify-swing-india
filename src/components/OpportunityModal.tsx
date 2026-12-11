"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { scoreOpportunity, type FittedOpportunity } from "@/lib/action-engine";
import { resolveCapitalBaseInr } from "@/lib/journal-engine";
import {
  ACCOUNT_LABELS,
  type AbcdStage,
  Account,
  AccountId,
  AdminConfig,
  GttOrder,
  JournalNote,
  ListUniverse,
  MarketCapTier,
  OpenTrade,
  Opportunity,
  SignalSource,
} from "@/lib/types";

export type OpportunityModalTab = "FORM" | "REMARKS" | "GTT";

interface OpportunityModalProps {
  isOpen: boolean;
  initialTab?: OpportunityModalTab;
  opportunity: FittedOpportunity | null;
  openTrades: OpenTrade[];
  accounts: Account[];
  config: AdminConfig;
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
}

const LIST_UNIVERSES: ListUniverse[] = ["F40", "E40", "S200", "OTHER"];
const MARKET_CAP_TIERS: MarketCapTier[] = ["LARGE", "MID", "SMALL", "MICRO"];
const ABCD_STAGES: AbcdStage[] = ["A", "B", "C", "D", "NONE"];
const SIGNAL_SOURCES: SignalSource[] = [
  "HIFY_SIGNALS",
  "TV_EXTENSION",
  "MANUAL",
  "EXCEL",
];

function fmtInr(value: number, decimals = 2): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

function parseOptionalPositive(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatNoteTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function OpportunityModal({
  isOpen,
  initialTab = "FORM",
  opportunity,
  openTrades,
  accounts,
  config,
  onClose,
  onRefresh,
}: OpportunityModalProps) {
  const isEditing = opportunity !== null;
  const [activeTab, setActiveTab] = useState<OpportunityModalTab>(initialTab);

  // Form state
  const [ticker, setTicker] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [accountId, setAccountId] = useState<AccountId>("KITE_SELF");
  const [listUniverse, setListUniverse] = useState<ListUniverse>("F40");
  const [marketCapTier, setMarketCapTier] = useState<MarketCapTier>("LARGE");
  const [abcdStage, setAbcdStage] = useState<AbcdStage>("NONE");
  const [strategy, setStrategy] = useState("General");
  const [limitPriceStr, setLimitPriceStr] = useState("");
  const [cmpStr, setCmpStr] = useState("");
  const [targetPriceStr, setTargetPriceStr] = useState("");
  const [targetAllocPctStr, setTargetAllocPctStr] = useState("");
  const [athPriceStr, setAthPriceStr] = useState("");
  const [conviction, setConviction] = useState<number>(7);
  const [source, setSource] = useState<SignalSource>("MANUAL");
  const [analysisNotes, setAnalysisNotes] = useState("");
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Remarks state
  const [notes, setNotes] = useState<JournalNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [newRemark, setNewRemark] = useState("");
  const [remarkSaving, setRemarkSaving] = useState(false);

  // Kite Buy GTT state
  const [gttTriggerStr, setGttTriggerStr] = useState("");
  const [gttQtyStr, setGttQtyStr] = useState("");
  const [gttJustification, setGttJustification] = useState("");
  const [gttCreating, setGttCreating] = useState(false);
  const [gttError, setGttError] = useState<string | null>(null);
  const [gttOrder, setGttOrder] = useState<GttOrder | null>(null);
  const [gttPayload, setGttPayload] = useState<unknown>(null);
  const [gttServerNote, setGttServerNote] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [execPriceStr, setExecPriceStr] = useState("");
  const [execDateStr, setExecDateStr] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [markingTriggered, setMarkingTriggered] = useState(false);
  const [triggeredSuccess, setTriggeredSuccess] = useState<string | null>(null);

  const strategySuggestions = useMemo(() => {
    const keys = Object.keys(config.strategyListMatrix ?? {});
    return keys.length > 0 ? keys : ["General"];
  }, [config.strategyListMatrix]);

  // Reset modal state whenever opened or target opportunity changes
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(opportunity ? initialTab : "FORM");
    setFormError(null);
    setNotesError(null);
    setNewRemark("");
    setGttError(null);
    setGttOrder(null);
    setGttPayload(null);
    setGttServerNote(null);
    setGttJustification("");
    setCopiedJson(false);
    setTriggeredSuccess(null);
    setExecDateStr(new Date().toISOString().slice(0, 10));

    if (opportunity) {
      setTicker(opportunity.ticker);
      setCompanyName(opportunity.companyName ?? "");
      setAccountId(opportunity.accountId);
      setListUniverse(opportunity.listUniverse);
      setMarketCapTier(opportunity.marketCapTier ?? "LARGE");
      setAbcdStage(opportunity.abcdStage);
      setStrategy(opportunity.strategy || "General");
      setLimitPriceStr(
        opportunity.limitPrice !== null ? String(opportunity.limitPrice) : ""
      );
      setCmpStr(opportunity.cmp !== null ? String(opportunity.cmp) : "");
      setTargetPriceStr(
        opportunity.targetPrice !== null ? String(opportunity.targetPrice) : ""
      );
      setTargetAllocPctStr(
        opportunity.targetAllocPct !== null &&
          opportunity.targetAllocPct !== undefined
          ? String(opportunity.targetAllocPct)
          : ""
      );
      setAthPriceStr(
        opportunity.athPrice !== null ? String(opportunity.athPrice) : ""
      );
      setConviction(opportunity.userConviction ?? 7);
      setSource(opportunity.source);
      setAnalysisNotes(opportunity.analysisNotes ?? "");

      const defaultTrig =
        opportunity.limitPrice ?? opportunity.cmp ?? opportunity.referencePrice;
      setGttTriggerStr(defaultTrig > 0 ? String(defaultTrig) : "");
      setGttQtyStr(
        String(opportunity.plannedQty > 0 ? opportunity.plannedQty : 1)
      );
      setExecPriceStr(defaultTrig > 0 ? String(defaultTrig) : "");
    } else {
      const firstActive = accounts.find((a) => a.isActive)?.id ?? "KITE_SELF";
      setTicker("");
      setCompanyName("");
      setAccountId(firstActive);
      setListUniverse("F40");
      setMarketCapTier("LARGE");
      setAbcdStage("NONE");
      setStrategy(strategySuggestions[0] ?? "General");
      setLimitPriceStr("");
      setCmpStr("");
      setTargetPriceStr("");
      setTargetAllocPctStr("");
      setAthPriceStr("");
      setConviction(7);
      setSource("MANUAL");
      setAnalysisNotes("");
      setGttTriggerStr("");
      setGttQtyStr("1");
      setExecPriceStr("");
    }
  }, [isOpen, initialTab, opportunity, accounts, strategySuggestions]);

  const fetchNotes = useCallback(async (tradeUuid: string) => {
    setNotesLoading(true);
    setNotesError(null);
    try {
      const res = await fetch(
        `/api/notes?tradeUuid=${encodeURIComponent(tradeUuid)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok: boolean;
        notes?: JournalNote[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to load remarks timeline.");
      }
      setNotes(data.notes ?? []);
    } catch (err) {
      setNotesError(
        err instanceof Error ? err.message : "Failed to load remarks."
      );
    } finally {
      setNotesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && opportunity && activeTab === "REMARKS") {
      void fetchNotes(opportunity.tradeUuid);
    }
  }, [isOpen, opportunity, activeTab, fetchNotes]);

  // Live Risk Toggle Cap Headroom Preview
  const livePreview = useMemo(() => {
    const nowIso = new Date().toISOString();
    const draftOpp: Opportunity = {
      tradeUuid: opportunity?.tradeUuid ?? "preview-draft",
      accountId,
      ticker: ticker.trim().toUpperCase() || "DRAFT",
      companyName: companyName.trim(),
      listUniverse,
      marketCapTier,
      marketCapRank: opportunity?.marketCapRank ?? null,
      abcdStage,
      strategy: strategy.trim() || "General",
      limitPrice: parseOptionalPositive(limitPriceStr),
      targetPrice: parseOptionalPositive(targetPriceStr),
      targetAllocPct: parseOptionalPositive(targetAllocPctStr),
      cmp: parseOptionalPositive(cmpStr),
      todayPct: opportunity?.todayPct ?? null,
      athPrice: parseOptionalPositive(athPriceStr),
      athDate: opportunity?.athDate ?? null,
      userConviction: conviction,
      actionFilter: opportunity?.actionFilter ?? "Hold",
      lastReviewDate: opportunity?.lastReviewDate ?? nowIso.slice(0, 10),
      source,
      gttStatus: opportunity?.gttStatus ?? "NONE",
      analysisNotes,
      createdAt: opportunity?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };

    const scored = scoreOpportunity(draftOpp, openTrades, accounts, config);
    const capitalBaseInr = resolveCapitalBaseInr(accounts, config, accountId);
    const existingPct =
      capitalBaseInr > 0
        ? (scored.existingExposureInr / capitalBaseInr) * 100
        : 0;
    const newPct =
      capitalBaseInr > 0
        ? (scored.requiredCapitalInr / capitalBaseInr) * 100
        : 0;
    const potentialGainInr =
      draftOpp.targetPrice !== null && scored.referencePrice > 0
        ? (draftOpp.targetPrice - scored.referencePrice) * scored.plannedQty
        : 0;

    return {
      scored,
      capitalBaseInr,
      existingPct,
      newPct,
      potentialGainInr,
    };
  }, [
    opportunity,
    accountId,
    ticker,
    companyName,
    listUniverse,
    marketCapTier,
    abcdStage,
    strategy,
    limitPriceStr,
    targetPriceStr,
    targetAllocPctStr,
    cmpStr,
    athPriceStr,
    conviction,
    source,
    analysisNotes,
    openTrades,
    accounts,
    config,
  ]);

  if (!isOpen) return null;

  async function handleSaveOpportunity(e: React.FormEvent) {
    e.preventDefault();
    const cleanTicker = ticker.trim().toUpperCase();
    if (!cleanTicker) {
      setFormError("Ticker is required.");
      return;
    }

    const limitPrice = parseOptionalPositive(limitPriceStr);
    const cmp = parseOptionalPositive(cmpStr);
    const targetPrice = parseOptionalPositive(targetPriceStr);
    const targetAllocPct = parseOptionalPositive(targetAllocPctStr);
    const athPrice = parseOptionalPositive(athPriceStr);

    if (limitPriceStr.trim() !== "" && limitPrice === null) {
      setFormError("Limit Price must be a positive number.");
      return;
    }
    if (cmpStr.trim() !== "" && cmp === null) {
      setFormError("LTP (CMP) must be a positive number.");
      return;
    }
    if (targetPriceStr.trim() !== "" && targetPrice === null) {
      setFormError("Target Price must be a positive number.");
      return;
    }
    if (athPriceStr.trim() !== "" && athPrice === null) {
      setFormError("ATH Price must be a positive number.");
      return;
    }

    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        ...(isEditing ? { tradeUuid: opportunity.tradeUuid } : {}),
        accountId,
        ticker: cleanTicker,
        companyName: companyName.trim(),
        listUniverse,
        marketCapTier,
        abcdStage,
        strategy: strategy.trim() || "General",
        limitPrice,
        cmp,
        targetPrice,
        targetAllocPct,
        athPrice,
        userConviction: conviction,
        source,
        analysisNotes,
      };

      const res = await fetch("/api/opportunities", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to save opportunity.");
      }

      await onRefresh();
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save opportunity."
      );
    } finally {
      setFormSaving(false);
    }
  }

  async function handleAddRemark(e: React.FormEvent) {
    e.preventDefault();
    if (!opportunity) return;
    const trimmed = newRemark.trim();
    if (!trimmed) {
      setNotesError("Remark content cannot be empty.");
      return;
    }

    setRemarkSaving(true);
    setNotesError(null);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tradeUuid: opportunity.tradeUuid,
          ticker: opportunity.ticker,
          accountId: opportunity.accountId,
          noteType: "OPPORTUNITY_REMARK",
          content: trimmed,
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to add remark.");
      }

      setNewRemark("");
      await fetchNotes(opportunity.tradeUuid);
      await onRefresh();
    } catch (err) {
      setNotesError(
        err instanceof Error ? err.message : "Failed to post remark."
      );
    } finally {
      setRemarkSaving(false);
    }
  }

  async function handleGenerateGttPayload(e: React.FormEvent) {
    e.preventDefault();
    if (!opportunity) return;
    const justification = gttJustification.trim();
    if (!justification) {
      setGttError("Final Justification note is required before generating GTT.");
      return;
    }

    const triggerPrice = parseOptionalPositive(gttTriggerStr);
    const qty = Number(gttQtyStr);
    if (triggerPrice === null) {
      setGttError("Trigger Price must be a positive number.");
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setGttError("Quantity must be a positive integer.");
      return;
    }

    setGttCreating(true);
    setGttError(null);
    setGttServerNote(null);
    try {
      const noteRes = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tradeUuid: opportunity.tradeUuid,
          ticker: opportunity.ticker,
          accountId: opportunity.accountId,
          noteType: "GTT_JUSTIFICATION",
          content: justification,
        }),
      });
      const noteJson = (await noteRes.json()) as { ok: boolean; error?: string };
      if (!noteRes.ok || !noteJson.ok) {
        throw new Error(
          noteJson.error ?? "Failed to log GTT justification note."
        );
      }

      const lastPrice =
        opportunity.cmp && opportunity.cmp > 0 ? opportunity.cmp : triggerPrice;

      const gttRes = await fetch("/api/broker/gtt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PAYLOAD",
          tradeUuid: opportunity.tradeUuid,
          accountId: opportunity.accountId,
          ticker: opportunity.ticker,
          side: "BUY",
          triggerPrice,
          qty,
          lastPrice,
        }),
      });
      const gttJson = (await gttRes.json()) as {
        ok: boolean;
        error?: string;
        gttOrder?: GttOrder;
        payload?: unknown;
        note?: string | null;
      };
      if (!gttRes.ok || !gttJson.ok || !gttJson.gttOrder) {
        throw new Error(gttJson.error ?? "Failed to create GTT payload.");
      }

      setGttOrder(gttJson.gttOrder);
      setGttPayload(gttJson.payload ?? null);
      setGttServerNote(gttJson.note ?? null);
      setExecPriceStr(String(triggerPrice));
      await onRefresh();
    } catch (err) {
      setGttError(
        err instanceof Error ? err.message : "Failed to generate GTT payload."
      );
    } finally {
      setGttCreating(false);
    }
  }

  async function handleCopyJson() {
    if (!gttPayload) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(gttPayload, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      setGttError("Clipboard copy failed. Please copy the JSON manually.");
    }
  }

  async function handleMarkTriggered() {
    if (!gttOrder) return;
    const executionPrice = parseOptionalPositive(execPriceStr);
    if (executionPrice === null) {
      setGttError("Execution Price must be a positive number.");
      return;
    }
    if (!execDateStr.trim()) {
      setGttError("Execution Date is required.");
      return;
    }

    setMarkingTriggered(true);
    setGttError(null);
    try {
      const res = await fetch("/api/broker/gtt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_TRIGGERED",
          gttOrderId: gttOrder.id,
          executionPrice,
          executionDate: execDateStr.trim(),
        }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to mark GTT as triggered.");
      }

      setTriggeredSuccess(
        `${gttOrder.ticker} transitioned to Open Trades @ ${fmtInr(executionPrice)}.`
      );
      await onRefresh();
    } catch (err) {
      setGttError(
        err instanceof Error ? err.message : "Failed to mark GTT triggered."
      );
    } finally {
      setMarkingTriggered(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="hify-card flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              {isEditing
                ? `${opportunity.ticker} — Opportunity Control`
                : "New Opportunity"}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isEditing
                ? `${ACCOUNT_LABELS[opportunity.accountId]} · ${opportunity.listUniverse} · ${opportunity.strategy}`
                : "Add a swing trade candidate to the Indian Stocks Opportunity Pool"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text-main)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-4 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab("FORM")}
            className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === "FORM"
                ? "border-[var(--primary)] text-[var(--primary-deep)] dark:text-[var(--primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            {isEditing ? "Edit Opportunity" : "Create Opportunity"}
          </button>
          <button
            type="button"
            disabled={!isEditing}
            onClick={() => setActiveTab("REMARKS")}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              activeTab === "REMARKS"
                ? "border-[var(--primary)] text-[var(--primary-deep)] dark:text-[var(--primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Remarks Timeline
          </button>
          <button
            type="button"
            disabled={!isEditing}
            onClick={() => setActiveTab("GTT")}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              activeTab === "GTT"
                ? "border-[var(--primary)] text-[var(--primary-deep)] dark:text-[var(--primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            <Rocket className="h-3.5 w-3.5" />
            Kite Buy GTT
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* TAB A: CREATE / EDIT OPPORTUNITY */}
          {activeTab === "FORM" && (
            <form onSubmit={handleSaveOpportunity} className="space-y-4">
              {formError && (
                <div className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Ticker (NSE) *
                  <input
                    type="text"
                    required
                    value={ticker}
                    onChange={(e) => setTicker(e.target.value.toUpperCase())}
                    placeholder="e.g. RELIANCE"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs uppercase text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Account *
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value as AccountId)}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({ACCOUNT_LABELS[acc.id]})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Company Name
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Optional"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  List Universe
                  <select
                    value={listUniverse}
                    onChange={(e) =>
                      setListUniverse(e.target.value as ListUniverse)
                    }
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  >
                    {LIST_UNIVERSES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Market Cap
                  <select
                    value={marketCapTier}
                    onChange={(e) =>
                      setMarketCapTier(e.target.value as MarketCapTier)
                    }
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  >
                    {MARKET_CAP_TIERS.map((tier) => (
                      <option key={tier} value={tier}>
                        {tier} ({config.marketCapLimits[tier]}%)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  ABCD Stage
                  <select
                    value={abcdStage}
                    onChange={(e) => setAbcdStage(e.target.value as AbcdStage)}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  >
                    {ABCD_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Source
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value as SignalSource)}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  >
                    {SIGNAL_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Strategy
                  <input
                    type="text"
                    list="hify-strategy-list"
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value)}
                    placeholder="e.g. VCP, ATH Pullback"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                  <datalist id="hify-strategy-list">
                    {strategySuggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Conviction (1–10):{" "}
                  <span className="font-mono font-semibold text-[var(--text-main)]">
                    {conviction}/10
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={conviction}
                    onChange={(e) => setConviction(Number(e.target.value))}
                    className="mt-1 accent-[var(--primary)]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Limit Price (₹)
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={limitPriceStr}
                    onChange={(e) => setLimitPriceStr(e.target.value)}
                    placeholder="0.00"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  LTP / CMP (₹)
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={cmpStr}
                    onChange={(e) => setCmpStr(e.target.value)}
                    placeholder="0.00"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Target Alloc (%) → Qty: {livePreview.scored.plannedQty}
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="25"
                    value={targetAllocPctStr}
                    onChange={(e) => setTargetAllocPctStr(e.target.value)}
                    placeholder="Auto (Max Cap)"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Target Price (₹)
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={targetPriceStr}
                    onChange={(e) => setTargetPriceStr(e.target.value)}
                    placeholder="0.00"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  ATH Price (₹)
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={athPriceStr}
                    onChange={(e) => setAthPriceStr(e.target.value)}
                    placeholder="0.00"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
              </div>

              {/* Live Risk Toggle Cap Headroom Preview */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-main)]">
                    {config.riskManagementEnabled ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 text-[var(--warning)]" />
                    )}
                    Live Risk Toggle Cap Headroom Preview
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      livePreview.scored.capCheck.withinLimit
                        ? "bg-[var(--success)]/15 text-[var(--success)]"
                        : config.riskManagementEnabled
                        ? "bg-[var(--error)]/15 text-[var(--error)]"
                        : "bg-[var(--warning)]/15 text-[var(--warning)]"
                    }`}
                  >
                    {livePreview.scored.capCheck.withinLimit
                      ? "WITHIN CAP LIMIT"
                      : config.riskManagementEnabled
                      ? "CAP BLOCKED (RISK ON)"
                      : "CAP EXCEEDED (RISK OFF)"}
                  </span>
                </div>

                <div className="mb-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)]">
                  Existing{" "}
                  <span className="font-semibold">
                    {livePreview.existingPct.toFixed(2)}%
                  </span>{" "}
                  + New{" "}
                  <span className="font-semibold">
                    {livePreview.newPct.toFixed(2)}%
                  </span>{" "}
                  ={" "}
                  <span
                    className={`font-bold ${
                      livePreview.scored.capCheck.withinLimit
                        ? "text-[var(--success)]"
                        : "text-[var(--error)]"
                    }`}
                  >
                    {livePreview.scored.capCheck.projectedPct.toFixed(2)}%
                  </span>{" "}
                  vs Max Cap{" "}
                  <span className="font-semibold">
                    {livePreview.scored.capCheck.maxLimitPct.toFixed(2)}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
                    <p className="text-[10px] uppercase text-[var(--text-muted)]">
                      Planned Qty
                    </p>
                    <p className="font-mono font-semibold tabular-nums text-[var(--text-main)]">
                      {livePreview.scored.plannedQty}
                    </p>
                  </div>
                  <div className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
                    <p className="text-[10px] uppercase text-[var(--text-muted)]">
                      Capital ₹
                    </p>
                    <p className="font-mono font-semibold tabular-nums text-[var(--text-main)]">
                      {fmtInr(livePreview.scored.requiredCapitalInr, 0)}
                    </p>
                  </div>
                  <div className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
                    <p className="text-[10px] uppercase text-[var(--text-muted)]">
                      Potential Gain
                    </p>
                    <p className="font-mono font-semibold tabular-nums text-[var(--success)]">
                      {livePreview.scored.potentialGainPct > 0
                        ? `+${livePreview.scored.potentialGainPct.toFixed(1)}% (${fmtInr(livePreview.potentialGainInr, 0)})`
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>

              <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                Analysis Notes
                <textarea
                  rows={3}
                  value={analysisNotes}
                  onChange={(e) => setAnalysisNotes(e.target.value)}
                  placeholder="Setup thesis, key support/resistance, earnings watch..."
                  className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--surface)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="btn-primary rounded-md px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  {formSaving
                    ? "Saving..."
                    : isEditing
                    ? "Save Changes"
                    : "Create Opportunity"}
                </button>
              </div>
            </form>
          )}

          {/* TAB B: APPEND-ONLY REMARKS TIMELINE */}
          {activeTab === "REMARKS" && opportunity && (
            <div className="space-y-4">
              {notesError && (
                <div className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
                  {notesError}
                </div>
              )}

              <form onSubmit={handleAddRemark} className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Append Remark (OPPORTUNITY_REMARK)
                </label>
                <textarea
                  rows={2}
                  value={newRemark}
                  onChange={(e) => setNewRemark(e.target.value)}
                  placeholder="Log price action update, volume observation, or review decision..."
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={remarkSaving || newRemark.trim() === ""}
                    className="btn-primary rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {remarkSaving ? "Posting..." : "Append Remark"}
                  </button>
                </div>
              </form>

              <div className="border-t border-[var(--border)] pt-3">
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Timeline ({notes.length})
                </h4>
                {notesLoading ? (
                  <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                    Loading remarks...
                  </p>
                ) : notes.length === 0 ? (
                  <p className="rounded-md border border-dashed border-[var(--border)] py-6 text-center text-xs text-[var(--text-muted)]">
                    No remarks recorded yet for {opportunity.ticker}.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {notes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2"
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                          <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 font-semibold text-[var(--primary-deep)] dark:text-[var(--primary)]">
                            {note.noteType}
                          </span>
                          <span className="font-mono text-[var(--text-muted)]">
                            {note.author} · {formatNoteTimestamp(note.createdAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-xs text-[var(--text-main)]">
                          {note.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB C: KITE BUY GTT LAUNCHER */}
          {activeTab === "GTT" && opportunity && (
            <div className="space-y-4">
              {gttError && (
                <div className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2 text-xs text-[var(--error)]">
                  {gttError}
                </div>
              )}

              {triggeredSuccess && (
                <div className="flex items-center gap-2 rounded-md border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 text-xs font-medium text-[var(--success)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{triggeredSuccess}</span>
                </div>
              )}

              {!opportunity.capCheck.allowed && (
                <div className="flex items-start gap-2 rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--warning)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Cap Headroom Warning: Projected exposure{" "}
                    {opportunity.capCheck.projectedPct.toFixed(2)}% exceeds{" "}
                    {opportunity.capCheck.maxLimitPct.toFixed(2)}% limit.
                  </span>
                </div>
              )}

              <form onSubmit={handleGenerateGttPayload} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2">
                    <p className="text-[10px] uppercase text-[var(--text-muted)]">
                      Ticker / Account
                    </p>
                    <p className="font-mono text-xs font-semibold text-[var(--text-main)]">
                      {opportunity.ticker} ·{" "}
                      {ACCOUNT_LABELS[opportunity.accountId]}
                    </p>
                  </div>

                  <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                    Buy Trigger Price (₹) *
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      required
                      value={gttTriggerStr}
                      onChange={(e) => setGttTriggerStr(e.target.value)}
                      className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                    Quantity *
                    <input
                      type="number"
                      step="1"
                      min="1"
                      required
                      value={gttQtyStr}
                      onChange={(e) => setGttQtyStr(e.target.value)}
                      className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Final Justification (Required before generating GTT) *
                  <textarea
                    rows={2}
                    required
                    value={gttJustification}
                    onChange={(e) => setGttJustification(e.target.value)}
                    placeholder="Why this entry, stop/risk level, and why now?"
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
                  />
                </label>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={gttCreating || gttJustification.trim() === ""}
                    className="btn-primary inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {gttCreating
                      ? "Generating..."
                      : "Generate Kite GTT Payload"}
                  </button>
                </div>
              </form>

              {gttPayload !== null && (
                <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-main)]">
                      Kite GTT Payload (Order #{gttOrder?.id})
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-main)] hover:border-[var(--primary)]"
                    >
                      {copiedJson ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--success)]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy JSON
                        </>
                      )}
                    </button>
                  </div>

                  {gttServerNote && (
                    <p className="rounded border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-2.5 py-1.5 text-[11px] text-[var(--warning)]">
                      {gttServerNote}
                    </p>
                  )}

                  <pre className="max-h-48 overflow-auto rounded border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-[11px] text-[var(--text-main)]">
                    {JSON.stringify(gttPayload, null, 2)}
                  </pre>

                  {gttOrder && !triggeredSuccess && (
                    <div className="flex flex-wrap items-end justify-between gap-2 border-t border-[var(--border)] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex flex-col gap-1 text-[10px] font-medium text-[var(--text-muted)]">
                          Execution Price (₹)
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={execPriceStr}
                            onChange={(e) => setExecPriceStr(e.target.value)}
                            className="w-28 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono text-xs text-[var(--text-main)]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10px] font-medium text-[var(--text-muted)]">
                          Execution Date
                          <input
                            type="date"
                            value={execDateStr}
                            onChange={(e) => setExecDateStr(e.target.value)}
                            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono text-xs text-[var(--text-main)]"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={markingTriggered}
                        onClick={handleMarkTriggered}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[var(--success)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {markingTriggered
                          ? "Transitioning..."
                          : "Mark Triggered -> Open Trades"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
