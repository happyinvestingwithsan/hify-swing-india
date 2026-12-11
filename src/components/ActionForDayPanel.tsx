"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Layers, List } from "lucide-react";
import type { DailyActionItem, DailyActionKind } from "@/lib/action-engine";
import type { AccountId, AdminConfig } from "@/lib/types";

interface ActionForDayPanelProps {
  actions: DailyActionItem[];
  config: AdminConfig;
  onRefresh: () => void | Promise<void>;
}

type CategoryFilter = "ALL" | DailyActionKind;
type ViewMode = "GROUPED" | "FLAT";

const KIND_META: Record<
  DailyActionKind,
  { label: string; badgeClass: string; order: number }
> = {
  GTT_READY: {
    label: "GTT Ready",
    badgeClass: "bg-[var(--success)]/15 text-[var(--success)]",
    order: 1,
  },
  SELL_AT_TARGET: {
    label: "Sell @ Target",
    badgeClass:
      "bg-[var(--primary-soft)] text-[var(--primary-deep)] dark:text-[var(--primary)]",
    order: 2,
  },
  MISSING_CMP: {
    label: "Missing CMP",
    badgeClass: "bg-[var(--error)]/15 text-[var(--error)]",
    order: 3,
  },
  REVIEW_DUE: {
    label: "Review Due",
    badgeClass: "bg-[var(--warning)]/15 text-[var(--warning)]",
    order: 4,
  },
};

const ACCOUNT_LABELS: Record<AccountId, string> = {
  KITE_SELF: "Self Kite",
  KITE_FATHER: "Father Kite",
  DHAN_FATHER: "Father Dhan",
};

const CATEGORY_TABS: Array<{ key: CategoryFilter; label: string }> = [
  { key: "ALL", label: "All" },
  { key: "GTT_READY", label: "GTT Ready" },
  { key: "SELL_AT_TARGET", label: "Sell @ Target" },
  { key: "MISSING_CMP", label: "Missing CMP" },
  { key: "REVIEW_DUE", label: "Review Due" },
];

export function ActionForDayPanel({
  actions,
  config,
  onRefresh,
}: ActionForDayPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("GROUPED");
  const [expandedActionKey, setExpandedActionKey] = useState<string | null>(
    null
  );
  const [strategyByKey, setStrategyByKey] = useState<Record<string, string>>(
    {}
  );
  const [noteByKey, setNoteByKey] = useState<Record<string, string>>({});
  const [validationErrorByKey, setValidationErrorByKey] = useState<
    Record<string, string>
  >({});
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);

  const strategyList = useMemo(() => {
    const keys = Object.keys(config.strategyListMatrix ?? {});
    return keys.length > 0 ? keys : ["General"];
  }, [config.strategyListMatrix]);

  const countsByKind = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      ALL: actions.length,
      GTT_READY: 0,
      SELL_AT_TARGET: 0,
      MISSING_CMP: 0,
      REVIEW_DUE: 0,
    };
    for (const item of actions) {
      counts[item.kind] += 1;
    }
    return counts;
  }, [actions]);

  const filteredActions = useMemo(() => {
    if (categoryFilter === "ALL") return actions;
    return actions.filter((item) => item.kind === categoryFilter);
  }, [actions, categoryFilter]);

  const groupedByStock = useMemo(() => {
    const map = new Map<
      string,
      { ticker: string; companyName: string; items: DailyActionItem[] }
    >();
    for (const item of filteredActions) {
      const existing = map.get(item.ticker);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.ticker, {
          ticker: item.ticker,
          companyName: item.companyName,
          items: [item],
        });
      }
    }
    return Array.from(map.values());
  }, [filteredActions]);

  function getSelectedStrategy(item: DailyActionItem): string {
    const existing = strategyByKey[item.actionKey];
    if (existing) return existing;
    if (item.strategy && item.strategy.trim() !== "") return item.strategy;
    return strategyList[0];
  }

  function getStrategyOptions(item: DailyActionItem): string[] {
    const set = new Set(strategyList);
    if (item.strategy && item.strategy.trim() !== "") {
      set.add(item.strategy);
    }
    return Array.from(set);
  }

  async function handleComplete(item: DailyActionItem) {
    const justification = (noteByKey[item.actionKey] ?? "").trim();
    if (!justification) {
      setValidationErrorByKey((prev) => ({
        ...prev,
        [item.actionKey]:
          "Justification note is required before completing this action.",
      }));
      return;
    }

    const strategy = getSelectedStrategy(item);
    setValidationErrorByKey((prev) => {
      const next = { ...prev };
      delete next[item.actionKey];
      return next;
    });
    setSubmittingKey(item.actionKey);

    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: item.ticker,
          tradeUuid: item.tradeUuid,
          accountId: item.accountId,
          noteType: "ACTION_COMPLETE",
          content: `[${strategy}] ${justification}`,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Failed to record action completion.");
      }

      setNoteByKey((prev) => {
        const next = { ...prev };
        delete next[item.actionKey];
        return next;
      });
      setExpandedActionKey((prev) => (prev === item.actionKey ? null : prev));
      await onRefresh();
    } catch (err) {
      setValidationErrorByKey((prev) => ({
        ...prev,
        [item.actionKey]:
          err instanceof Error
            ? err.message
            : "Unable to save action completion.",
      }));
    } finally {
      setSubmittingKey(null);
    }
  }

  function renderActionRow(item: DailyActionItem, showTickerHeader: boolean) {
    const kindMeta = KIND_META[item.kind];
    const isExpanded = expandedActionKey === item.actionKey;
    const isSubmitting = submittingKey === item.actionKey;
    const validationErr = validationErrorByKey[item.actionKey];
    const strategyOptions = getStrategyOptions(item);
    const selectedStrategy = getSelectedStrategy(item);

    return (
      <div
        key={item.actionKey}
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 transition-colors hover:bg-[var(--surface-raised)]/40"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold ${kindMeta.badgeClass}`}
              >
                {kindMeta.label}
              </span>
              <span
                className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                  item.priority === "HIGH"
                    ? "bg-[var(--error)]/15 text-[var(--error)]"
                    : item.priority === "MEDIUM"
                    ? "bg-[var(--warning)]/15 text-[var(--warning)]"
                    : "bg-[var(--section-bg)] text-[var(--text-muted)]"
                }`}
              >
                {item.priority}
              </span>
              {showTickerHeader && (
                <span className="text-xs font-semibold text-[var(--text-main)]">
                  {item.ticker}
                </span>
              )}
              <span className="rounded bg-[var(--section-bg)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                {ACCOUNT_LABELS[item.accountId]}
              </span>
              <span className="rounded bg-[var(--section-bg)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                {item.sourceType === "OPEN_TRADE" ? "Open Lot" : "Opportunity"}
              </span>
              {item.strategy && (
                <span className="text-[10px] text-[var(--text-muted)]">
                  · {item.strategy}
                </span>
              )}
            </div>

            <div className="text-xs font-medium text-[var(--text-main)]">
              {item.title}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {item.subtitle}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              Due {item.dueDate}
            </span>
            <button
              type="button"
              onClick={() =>
                setExpandedActionKey((prev) =>
                  prev === item.actionKey ? null : item.actionKey
                )
              }
              className="btn-secondary rounded-md px-2.5 py-1 text-[11px] font-medium"
            >
              {isExpanded ? "Cancel" : "Resolve"}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor={`strategy-${item.actionKey}`}>
                Strategy
              </label>
              <select
                id={`strategy-${item.actionKey}`}
                value={selectedStrategy}
                onChange={(e) =>
                  setStrategyByKey((prev) => ({
                    ...prev,
                    [item.actionKey]: e.target.value,
                  }))
                }
                disabled={isSubmitting}
                className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-main)] focus:border-[var(--primary)] focus:outline-none sm:w-44"
              >
                {strategyOptions.map((strat) => (
                  <option key={strat} value={strat}>
                    {strat}
                  </option>
                ))}
              </select>

              <label className="sr-only" htmlFor={`note-${item.actionKey}`}>
                Justification Note
              </label>
              <input
                id={`note-${item.actionKey}`}
                type="text"
                value={noteByKey[item.actionKey] ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setNoteByKey((prev) => ({
                    ...prev,
                    [item.actionKey]: val,
                  }));
                  if (val.trim() !== "" && validationErr) {
                    setValidationErrorByKey((prev) => {
                      const next = { ...prev };
                      delete next[item.actionKey];
                      return next;
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleComplete(item);
                  }
                }}
                disabled={isSubmitting}
                placeholder="Mandatory justification note (e.g., GTT placed, CMP verified, thesis intact)..."
                className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
              />

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleComplete(item)}
                className="btn-primary h-8 shrink-0 rounded-md px-3 text-xs disabled:opacity-60"
              >
                {isSubmitting ? "Saving..." : "Complete"}
              </button>
            </div>

            {validationErr && (
              <p
                role="alert"
                className="mt-1.5 text-[11px] font-medium text-[var(--error)]"
              >
                {validationErr}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Action for the Day"
      className="hify-card rounded-xl p-4 sm:p-5"
    >
      {/* Header & View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            Action for the Day
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Prioritized daily queue with mandatory Strategy &amp; Justification gate on completion.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--section-bg)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("GROUPED")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                viewMode === "GROUPED"
                  ? "bg-[var(--surface)] text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <Layers className="h-3 w-3" />
              Group by Stock
            </button>
            <button
              type="button"
              onClick={() => setViewMode("FLAT")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                viewMode === "FLAT"
                  ? "bg-[var(--surface)] text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <List className="h-3 w-3" />
              Flat List
            </button>
          </div>

          <span className="rounded bg-[var(--section-bg)] px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
            {filteredActions.length} actions
          </span>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {CATEGORY_TABS.map((tab) => {
          const isActive = categoryFilter === tab.key;
          const count = countsByKind[tab.key];
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                isActive
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-deep)] dark:text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] tabular-nums opacity-80">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Action List / Empty State */}
      <div className="mt-4">
        {filteredActions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] py-10 text-center">
            <CheckCircle2 className="h-7 w-7 text-[var(--success)]" />
            <p className="mt-2 text-xs font-semibold text-[var(--text-main)]">
              All daily actions resolved
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {categoryFilter === "ALL"
                ? "No pending GTT Ready, Sell @ Target, Missing CMP, or Review Due items."
                : `No pending items in ${KIND_META[categoryFilter].label}.`}
            </p>
          </div>
        ) : viewMode === "FLAT" ? (
          <div className="space-y-2">
            {filteredActions.map((item) => renderActionRow(item, true))}
          </div>
        ) : (
          <div className="space-y-3">
            {groupedByStock.map((group) => (
              <div
                key={group.ticker}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)]/40 p-3"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-bold tracking-wide text-[var(--text-main)]">
                      {group.ticker}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {group.companyName}
                    </span>
                  </div>
                  <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {group.items.length}{" "}
                    {group.items.length === 1 ? "action" : "actions"}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.items.map((item) => renderActionRow(item, false))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
