import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { importSanSpfWorkbook } from "@/lib/sanspf-importer";
import { IndianJournalRepository } from "@/lib/sqlite-repository";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let bufferOrPath: Buffer | string | null = null;
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
          { ok: false, error: "Missing or empty workbook file in form field 'file'." },
          { status: 400 },
        );
      }
      const arrayBuffer = await file.arrayBuffer();
      bufferOrPath = Buffer.from(arrayBuffer);
    } else if (contentType.includes("application/json")) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, error: "Invalid JSON request body." },
          { status: 400 },
        );
      }

      const useDefault =
        typeof body === "object" &&
        body !== null &&
        "useDefaultWorkbook" in body &&
        (body as { useDefaultWorkbook?: unknown }).useDefaultWorkbook === true;

      if (!useDefault) {
        return NextResponse.json(
          {
            ok: false,
            error: "Expected { useDefaultWorkbook: true } or multipart/form-data file upload.",
          },
          { status: 400 },
        );
      }

      const defaultPath = path.join(process.cwd(), "SanSPF_latest.xlsx");
      if (!fs.existsSync(defaultPath)) {
        return NextResponse.json(
          { ok: false, error: "Default workbook SanSPF_latest.xlsx not found." },
          { status: 404 },
        );
      }
      bufferOrPath = fs.readFileSync(defaultPath);
    } else {
      return NextResponse.json(
        {
          ok: false,
          error: "Unsupported Content-Type. Use multipart/form-data or application/json.",
        },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to parse import request." },
      { status: 400 },
    );
  }

  let repo: IndianJournalRepository | null = null;
  try {
    repo = new IndianJournalRepository();
    const result = importSanSpfWorkbook(repo, bufferOrPath);
    return NextResponse.json({
      ok: true,
      summary: result.summary,
      parity: result.parity,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected import error.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    );
  } finally {
    if (repo) {
      repo.close();
    }
  }
}
