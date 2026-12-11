import { NextRequest, NextResponse } from "next/server";
import {
  compareHifyVsFifo,
  computeFifoFromExecutions,
  exportCaTaxCsv,
} from "@/lib/fifo-tax-engine";
import {
  applyApprovedReconciliationActions,
  ApprovedReconcileAction,
  buildReconciliationQueue,
} from "@/lib/kite-reconciler";
import { IndianJournalRepository } from "@/lib/sqlite-repository";
import {
  AccountId,
  BrokerType,
  CreateBrokerExecutionInput,
  isValidAccountId,
} from "@/lib/types";

const VALID_BROKERS = new Set<BrokerType>(["KITE", "DHAN", "GROWW", "ANGEL"]);

function parseBroker(value: unknown): BrokerType {
  const upper = typeof value === "string" ? value.trim().toUpperCase() : "KITE";
  return VALID_BROKERS.has(upper as BrokerType)
    ? (upper as BrokerType)
    : "KITE";
}

export async function GET(request: NextRequest) {
  const repo = new IndianJournalRepository();
  try {
    const { searchParams } = new URL(request.url);
    const rawAccount = searchParams.get("accountId");
    const format = searchParams.get("format") || "json";

    if (rawAccount && rawAccount !== "ALL" && !isValidAccountId(rawAccount)) {
      return NextResponse.json(
        { ok: false, error: "Invalid accountId." },
        { status: 400 },
      );
    }

    const accountId =
      rawAccount && rawAccount !== "ALL" ? (rawAccount as AccountId) : undefined;

    const executions = repo.listBrokerExecutions({ accountId });
    const fifo = computeFifoFromExecutions(executions);

    if (format === "ca_csv") {
      const csv = exportCaTaxCsv(fifo.realizedLots);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="hify_ca_tax_fifo_${accountId || "ALL"}.csv"`,
        },
      });
    }

    const openTrades = repo.listOpenTrades({ accountId, includeDeleted: false });
    const closedTrades = repo.listClosedTrades({
      accountId,
      includeDeleted: false,
    });
    const dualComparison = compareHifyVsFifo(openTrades, closedTrades, fifo);

    return NextResponse.json({
      ok: true,
      executionsCount: executions.length,
      fifo,
      dualComparison,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to compute FIFO ledger.",
      },
      { status: 500 },
    );
  } finally {
    repo.close();
  }
}

export async function POST(request: NextRequest) {
  const repo = new IndianJournalRepository();
  try {
    const body = (await request.json()) as {
      mode?: "PREVIEW" | "COMMIT" | "INGEST_PRE_CUTOFF";
      accountId?: unknown;
      broker?: unknown;
      tradebookCsv?: string;
      holdingsCsv?: string;
      journalCutoffDate?: string | null;
      approvedActions?: ApprovedReconcileAction[];
      preCutoffExecutions?: CreateBrokerExecutionInput[];
    };

    if (!isValidAccountId(body.accountId)) {
      return NextResponse.json(
        { ok: false, error: "Valid accountId is required." },
        { status: 400 },
      );
    }

    const broker = parseBroker(body.broker);
    const mode =
      body.mode === "COMMIT"
        ? "COMMIT"
        : body.mode === "INGEST_PRE_CUTOFF"
          ? "INGEST_PRE_CUTOFF"
          : "PREVIEW";

    if (mode === "INGEST_PRE_CUTOFF") {
      const rows = Array.isArray(body.preCutoffExecutions)
        ? body.preCutoffExecutions
        : [];
      if (rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "preCutoffExecutions must be a non-empty array." },
          { status: 400 },
        );
      }
      const result = repo.insertBrokerExecutions(rows);
      return NextResponse.json({ ok: true, mode, ...result });
    }

    if (mode === "COMMIT") {
      const actions = Array.isArray(body.approvedActions)
        ? body.approvedActions
        : [];
      if (actions.length === 0) {
        return NextResponse.json(
          { ok: false, error: "approvedActions must be a non-empty array." },
          { status: 400 },
        );
      }

      const result = applyApprovedReconciliationActions(repo, actions);
      return NextResponse.json({ ok: true, mode: "COMMIT", ...result });
    }

    const preview = buildReconciliationQueue(repo, {
      accountId: body.accountId,
      broker,
      tradebookCsv: body.tradebookCsv,
      holdingsCsv: body.holdingsCsv,
      journalCutoffDate: body.journalCutoffDate,
    });

    return NextResponse.json({ ok: true, mode: "PREVIEW", preview });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Reconciliation request failed.",
      },
      { status: 400 },
    );
  } finally {
    repo.close();
  }
}
