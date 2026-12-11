import { NextResponse } from "next/server";
import { IndianJournalRepository } from "@/lib/sqlite-repository";

export const runtime = "nodejs";

/**
 * Health check endpoint for Tailscale/reverse-proxy readiness and SQLite verification.
 */
export async function GET() {
  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const accounts = repo.getAccounts();

    return NextResponse.json(
      {
        ok: true,
        service: "hify-indian-stocks",
        port: 3020,
        basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
        dbReady: true,
        accountsCount: accounts.length,
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        service: "hify-indian-stocks",
        dbReady: false,
      },
      { status: 500 },
    );
  } finally {
    repo?.close();
  }
}
