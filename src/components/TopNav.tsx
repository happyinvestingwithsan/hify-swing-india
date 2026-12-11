"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Layers,
  Moon,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import type { AccountId, CapitalAllocationMode } from "@/lib/types";

export type AccountFilter = AccountId | "ALL";

export type PrimaryTabKey =
  | "overview"
  | "opportunities"
  | "open"
  | "closed"
  | "admin";

export interface TopNavTabCounts {
  overview: number;
  opportunities: number;
  open: number;
  closed: number;
}

interface TopNavProps {
  selectedAccountId: AccountFilter;
  onSelectAccount: (accountId: AccountFilter) => void;
  activeTab: PrimaryTabKey;
  onSelectTab: (tab: PrimaryTabKey) => void;
  tabCounts: TopNavTabCounts;
  capitalBaseInr: number;
  capitalAllocationMode: CapitalAllocationMode;
  onRefreshQuotes: () => void | Promise<void>;
  isRefreshingQuotes: boolean;
  lastRefreshTime: string | null;
}

const ACCOUNT_OPTIONS: Array<{ id: AccountFilter; label: string }> = [
  { id: "ALL", label: "All Accounts" },
  { id: "KITE_SELF", label: "Self Kite" },
  { id: "KITE_FATHER", label: "Father Kite" },
  { id: "DHAN_FATHER", label: "Father Dhan" },
];

const THEME_STORAGE_KEY = "hify-indian-stocks-theme";

function HifyLogoMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="3" y="13" width="4" height="8" rx="1.2" fill="currentColor" opacity="0.55" />
      <rect x="10" y="8" width="4" height="13" rx="1.2" fill="currentColor" opacity="0.8" />
      <rect x="17" y="3" width="4" height="18" rx="1.2" fill="currentColor" />
    </svg>
  );
}

function formatInrCompact(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

export function TopNav({
  selectedAccountId,
  onSelectAccount,
  activeTab,
  onSelectTab,
  tabCounts,
  capitalBaseInr,
  capitalAllocationMode,
  onRefreshQuotes,
  isRefreshingQuotes,
  lastRefreshTime,
}: TopNavProps) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    const shouldUseDark =
      saved === "dark" ||
      (saved === null && document.documentElement.classList.contains("dark"));
    document.documentElement.classList.toggle("dark", shouldUseDark);
    setIsDark(shouldUseDark);
  }, []);

  const handleToggleTheme = () => {
    const nextDark = !isDark;
    document.documentElement.classList.toggle("dark", nextDark);
    window.localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
    setIsDark(nextDark);
  };

  const tabs: Array<{
    key: PrimaryTabKey;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    {
      key: "overview",
      label: "Overview",
      count: tabCounts.overview,
      icon: <Bell className="h-3.5 w-3.5" />,
    },
    {
      key: "opportunities",
      label: "Opportunities",
      count: tabCounts.opportunities,
      icon: <Sparkles className="h-3.5 w-3.5" />,
    },
    {
      key: "open",
      label: "Open Trades",
      count: tabCounts.open,
      icon: <Layers className="h-3.5 w-3.5" />,
    },
    {
      key: "closed",
      label: "Closed Trades",
      count: tabCounts.closed,
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    },
    {
      key: "admin",
      label: "Admin / Config",
      icon: <Settings className="h-3.5 w-3.5" />,
    },
  ];

  const capModeLabel =
    capitalAllocationMode === "CONSOLIDATED" ? "Consolidated" : "Per-Account";

  return (
    <header className="hify-card rounded-xl px-4 py-3 sm:px-6">
      <div className="flex flex-col gap-3">
        {/* Top Row: Brand Mark + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: 40x40 Logo + HIFY + Indian Stocks + INDIAN SWING */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <HifyLogoMark />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-[var(--text-main)]">
                  HIFY
                </span>
                <span className="text-sm font-medium text-[var(--text-muted)]">
                  Indian Stocks
                </span>
                <span className="rounded bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--primary-deep)] dark:text-[var(--primary)]">
                  INDIAN SWING
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Non-FIFO Swing Journal · Kite &amp; Dhan Control
              </span>
            </div>
          </div>

          {/* Center / Right: Account Switcher + Cap Base + Quote Refresh + Theme */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Account Filter Switcher */}
            <div
              role="group"
              aria-label="Account Filter Switcher"
              className="inline-flex flex-wrap items-center rounded-lg border border-[var(--border)] bg-[var(--section-bg)] p-0.5"
            >
              {ACCOUNT_OPTIONS.map((opt) => {
                const active = selectedAccountId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectAccount(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-[var(--primary)] text-[#18181b] font-semibold"
                        : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Capital Mode & Cap Base Indicator */}
            <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {capModeLabel}
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]">
                Cap Base: {formatInrCompact(capitalBaseInr)}
              </span>
            </div>

            {/* Live Quote Refresh + Last Timestamp */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshQuotes}
                disabled={isRefreshingQuotes}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshingQuotes ? "animate-spin" : ""}`}
                />
                <span>{isRefreshingQuotes ? "Refreshing..." : "Refresh CMP"}</span>
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                Last: {lastRefreshTime ?? "--:--:--"}
              </span>
            </div>

            {/* Light/Dark Theme Toggle */}
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-[var(--primary)]" />
              ) : (
                <Moon className="h-4 w-4 text-[var(--text-main)]" />
              )}
            </button>
          </div>
        </div>

        {/* Bottom Row: Primary Tab Bar */}
        <nav
          aria-label="Primary Tabs"
          className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-[var(--primary)] text-[#18181b] font-semibold"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-main)]"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-semibold ${
                      active
                        ? "bg-[#18181b]/15 text-[#18181b]"
                        : "bg-[var(--section-bg)] text-[var(--text-muted)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
