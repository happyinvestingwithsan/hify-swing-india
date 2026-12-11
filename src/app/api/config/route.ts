import { NextRequest, NextResponse } from "next/server";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  AccountId,
  AdminConfig,
  BrokerExecutionMode,
  CapitalAllocationMode,
  ListUniverse,
  MarketCapRankCutoffs,
  MarketCapTier,
} from "@/lib/types";

export const runtime = "nodejs";

const VALID_ACCOUNT_IDS = new Set<AccountId>([
  "KITE_SELF",
  "KITE_FATHER",
  "DHAN_FATHER",
]);
const VALID_TIERS: MarketCapTier[] = ["LARGE", "MID", "SMALL", "MICRO"];
const VALID_UNIVERSES = new Set<ListUniverse>(["F40", "E40", "S200", "OTHER"]);
const VALID_CAP_MODES = new Set<CapitalAllocationMode>([
  "CONSOLIDATED",
  "PER_ACCOUNT",
]);
const VALID_EXEC_MODES = new Set<BrokerExecutionMode>([
  "PAYLOAD_CSV",
  "KITE_OAUTH",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export async function GET() {
  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const config = repo.getAdminConfig();
    const accounts = repo.getAccounts(true);
    return NextResponse.json({ ok: true, config, accounts });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to load configuration." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}

export async function PATCH(request: NextRequest) {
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

  const rawConfigSource =
    body.config !== undefined ? body.config : body;
  if (body.config !== undefined && !isPlainObject(body.config)) {
    return NextResponse.json(
      { ok: false, error: "Field 'config' must be an object." },
      { status: 400 },
    );
  }
  const configInput = rawConfigSource as Record<string, unknown>;

  if (body.accounts !== undefined && !Array.isArray(body.accounts)) {
    return NextResponse.json(
      { ok: false, error: "Field 'accounts' must be an array." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const currentConfig = repo.getAdminConfig();
    const configPatch: Partial<AdminConfig> = {};

    if (configInput.marketCapLimits !== undefined) {
      if (!isPlainObject(configInput.marketCapLimits)) {
        return NextResponse.json(
          { ok: false, error: "marketCapLimits must be an object." },
          { status: 400 },
        );
      }
      const nextLimits: Record<MarketCapTier, number> = {
        ...currentConfig.marketCapLimits,
      };
      for (const [key, val] of Object.entries(configInput.marketCapLimits)) {
        if (!VALID_TIERS.includes(key as MarketCapTier)) {
          return NextResponse.json(
            { ok: false, error: `Invalid marketCapLimits tier '${key}'.` },
            { status: 400 },
          );
        }
        if (!isNonNegativeFinite(val) || val > 100) {
          return NextResponse.json(
            {
              ok: false,
              error: `marketCapLimits.${key} must be a number between 0 and 100.`,
            },
            { status: 400 },
          );
        }
        nextLimits[key as MarketCapTier] = val;
      }
      configPatch.marketCapLimits = nextLimits;
    }

    if (configInput.marketCapRankCutoffs !== undefined) {
      if (!isPlainObject(configInput.marketCapRankCutoffs)) {
        return NextResponse.json(
          { ok: false, error: "marketCapRankCutoffs must be an object." },
          { status: 400 },
        );
      }
      const nextCutoffs: MarketCapRankCutoffs = {
        ...currentConfig.marketCapRankCutoffs,
      };
      for (const key of ["LARGE", "MID", "SMALL"] as const) {
        const val = configInput.marketCapRankCutoffs[key];
        if (val !== undefined) {
          if (!isPositiveFinite(val) || !Number.isInteger(val)) {
            return NextResponse.json(
              {
                ok: false,
                error: `marketCapRankCutoffs.${key} must be a positive integer.`,
              },
              { status: 400 },
            );
          }
          nextCutoffs[key] = val;
        }
      }
      configPatch.marketCapRankCutoffs = nextCutoffs;
    }

    if (configInput.capitalAllocationMode !== undefined) {
      if (
        typeof configInput.capitalAllocationMode !== "string" ||
        !VALID_CAP_MODES.has(
          configInput.capitalAllocationMode as CapitalAllocationMode,
        )
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "capitalAllocationMode must be CONSOLIDATED or PER_ACCOUNT.",
          },
          { status: 400 },
        );
      }
      configPatch.capitalAllocationMode =
        configInput.capitalAllocationMode as CapitalAllocationMode;
    }

    if (configInput.brokerExecutionMode !== undefined) {
      if (
        typeof configInput.brokerExecutionMode !== "string" ||
        !VALID_EXEC_MODES.has(
          configInput.brokerExecutionMode as BrokerExecutionMode,
        )
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "brokerExecutionMode must be PAYLOAD_CSV or KITE_OAUTH.",
          },
          { status: 400 },
        );
      }
      configPatch.brokerExecutionMode =
        configInput.brokerExecutionMode as BrokerExecutionMode;
    }

    if (configInput.riskManagementEnabled !== undefined) {
      if (typeof configInput.riskManagementEnabled !== "boolean") {
        return NextResponse.json(
          { ok: false, error: "riskManagementEnabled must be a boolean." },
          { status: 400 },
        );
      }
      configPatch.riskManagementEnabled = configInput.riskManagementEnabled;
    }

    if (configInput.customActionFilters !== undefined) {
      if (
        !Array.isArray(configInput.customActionFilters) ||
        configInput.customActionFilters.some(
          (item) => typeof item !== "string" || item.trim() === "",
        )
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "customActionFilters must be an array of non-empty strings.",
          },
          { status: 400 },
        );
      }
      configPatch.customActionFilters = configInput.customActionFilters.map(
        (s) => s.trim(),
      );
    }

    if (configInput.cScrMinTriggerPct !== undefined) {
      if (!isPositiveFinite(configInput.cScrMinTriggerPct)) {
        return NextResponse.json(
          { ok: false, error: "cScrMinTriggerPct must be a positive number." },
          { status: 400 },
        );
      }
      configPatch.cScrMinTriggerPct = configInput.cScrMinTriggerPct;
    }

    if (configInput.strategyListMatrix !== undefined) {
      if (!isPlainObject(configInput.strategyListMatrix)) {
        return NextResponse.json(
          { ok: false, error: "strategyListMatrix must be an object." },
          { status: 400 },
        );
      }
      const validatedMatrix: Record<string, ListUniverse[]> = {};
      for (const [strategy, universes] of Object.entries(
        configInput.strategyListMatrix,
      )) {
        if (
          !Array.isArray(universes) ||
          universes.some(
            (u) =>
              typeof u !== "string" || !VALID_UNIVERSES.has(u as ListUniverse),
          )
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: `strategyListMatrix.${strategy} must be an array of F40|E40|S200|OTHER.`,
            },
            { status: 400 },
          );
        }
        validatedMatrix[strategy] = universes as ListUniverse[];
      }
      configPatch.strategyListMatrix = validatedMatrix;
    }

    const accountUpdates: Array<{
      id: AccountId;
      capitalBaseInr?: number;
      availableCashInr?: number;
      isActive?: boolean;
    }> = [];

    if (Array.isArray(body.accounts)) {
      for (const rawAccount of body.accounts) {
        if (!isPlainObject(rawAccount)) {
          return NextResponse.json(
            { ok: false, error: "Each account entry must be an object." },
            { status: 400 },
          );
        }
        if (
          typeof rawAccount.id !== "string" ||
          !VALID_ACCOUNT_IDS.has(rawAccount.id as AccountId)
        ) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "Account id must be KITE_SELF, KITE_FATHER, or DHAN_FATHER.",
            },
            { status: 400 },
          );
        }
        if (
          rawAccount.capitalBaseInr !== undefined &&
          !isNonNegativeFinite(rawAccount.capitalBaseInr)
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: "Account capitalBaseInr must be a non-negative number.",
            },
            { status: 400 },
          );
        }
        if (
          rawAccount.availableCashInr !== undefined &&
          !isNonNegativeFinite(rawAccount.availableCashInr)
        ) {
          return NextResponse.json(
            {
              ok: false,
              error: "Account availableCashInr must be a non-negative number.",
            },
            { status: 400 },
          );
        }
        if (
          rawAccount.isActive !== undefined &&
          typeof rawAccount.isActive !== "boolean"
        ) {
          return NextResponse.json(
            { ok: false, error: "Account isActive must be a boolean." },
            { status: 400 },
          );
        }

        accountUpdates.push({
          id: rawAccount.id as AccountId,
          capitalBaseInr: rawAccount.capitalBaseInr as number | undefined,
          availableCashInr: rawAccount.availableCashInr as number | undefined,
          isActive: rawAccount.isActive as boolean | undefined,
        });
      }
    }

    const updatedConfig =
      Object.keys(configPatch).length > 0
        ? repo.updateAdminConfig(configPatch)
        : currentConfig;

    if (accountUpdates.length > 0) {
      const existingAccounts = repo.getAccounts(true);
      for (const patch of accountUpdates) {
        const existing = existingAccounts.find((a) => a.id === patch.id);
        if (!existing) {
          return NextResponse.json(
            { ok: false, error: `Account '${patch.id}' not found.` },
            { status: 404 },
          );
        }
        repo.upsertAccount({
          ...existing,
          capitalBaseInr: patch.capitalBaseInr ?? existing.capitalBaseInr,
          availableCashInr: patch.availableCashInr ?? existing.availableCashInr,
          isActive: patch.isActive ?? existing.isActive,
        });
      }
    }

    const updatedAccounts = repo.getAccounts(true);
    return NextResponse.json({
      ok: true,
      config: updatedConfig,
      accounts: updatedAccounts,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to update configuration." },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
