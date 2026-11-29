import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildGlobalKickoffPrompt,
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  buildZeroMcpCliKickoffPrompt,
  CONNECT_AGENTS,
  createZipBuffer,
  defaultGatesConfig,
  type ConnectMode,
  type GatesConfigV2
} from "@/lib/plan-engine/connect-bundle";
import { buildWorkerV2SupervisorScript } from "@/lib/plan-engine/worker-v2";
import {
  parseBriefDoc,
  parsePrdDoc,
  parseRoadmapDoc,
  parseTasksDoc
} from "@/lib/plan-engine/normalize";
import type { PlanBundle } from "@/lib/plan-engine/schema";
import { formatSafeServerError } from "@/lib/security";

export const runtime = "nodejs";

const ExportRequestSchema = z.object({
  starterId: z.string().optional().default(""),
  domainPack: z.string().optional().default("auto"),
  agentKey: z.string().optional().default("agy"),
  connectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional().default("global-mcp"),
  projectDir: z.string().optional().default(""),
  gates: z.unknown().optional(),
  docs: z.object({
    brief: z.unknown().optional(),
    prd: z.unknown().optional(),
    roadmap: z.unknown().optional(),
    tasks: z.unknown().optional()
  })
});

function findRootWorkerFile(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "../../worker.mjs"),
    path.resolve(process.cwd(), "../worker.mjs"),
    path.resolve(process.cwd(), "worker.mjs")
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = ExportRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Payload ekspor ZIP tidak valid." }, { status: 400 });
    }
    const input = parsed.data;
    const bundle: PlanBundle = {
      brief: input.docs.brief ? parseBriefDoc(input.docs.brief) : undefined,
      prd: input.docs.prd ? parsePrdDoc(input.docs.prd) : undefined,
      roadmap: input.docs.roadmap ? parseRoadmapDoc(input.docs.roadmap) : undefined,
      tasks: input.docs.tasks ? parseTasksDoc(input.docs.tasks) : undefined
    };

    const gates: GatesConfigV2 =
      input.gates && typeof input.gates === "object"
        ? { ...defaultGatesConfig(input.agentKey), ...(input.gates as Partial<GatesConfigV2>) }
        : defaultGatesConfig(input.agentKey);

    const files = buildPlanforgeBundleFiles({
      bundle,
      gates,
      starterId: input.starterId,
      domainPack: input.domainPack,
      projectDir: input.projectDir,
      agentKey: input.agentKey
    });

    const connectMode: ConnectMode = input.connectMode || "global-mcp";
    const agentInfo = CONNECT_AGENTS[input.agentKey];
    const rulesFileName = agentInfo?.rules || "AGENTS.md";

    const zipEntries: Array<{ name: string; content: string | Uint8Array }> = files.map((f) => {
      if (f.path === ".planforge/KICKOFF.txt" && connectMode !== "project-mcp") {
        const targetDir = input.projectDir || "<folder-proyek>";
        return {
          name: f.path,
          content:
            (connectMode === "cli-only"
              ? buildZeroMcpCliKickoffPrompt(targetDir, rulesFileName)
              : buildGlobalKickoffPrompt(targetDir, rulesFileName)) + "\n"
        };
      }
      return {
        name: f.path,
        content: f.content
      };
    });

    const workerPath = findRootWorkerFile();
    if (workerPath) {
      zipEntries.push({
        name: ".planforge/worker-core.mjs",
        content: fs.readFileSync(workerPath)
      });
      zipEntries.push({
        name: "worker.mjs",
        content: buildWorkerV2SupervisorScript()
      });
    }

    if (agentInfo?.rules) {
      zipEntries.push({
        name: agentInfo.rules,
        content: buildLeanMcpRulesMarkdown({
          projectDir: input.projectDir || "<folder-proyek>",
          agentKey: input.agentKey,
          connectMode,
          projectName: bundle.prd?.project_name || bundle.brief?.project_name
        })
      });
    }

    const zipBytes = createZipBuffer(zipEntries);
    const slug = (bundle.prd?.project_name || bundle.brief?.project_name || "planforge")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "planforge";

    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="planforge-${slug}.zip"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: formatSafeServerError(err, "Gagal membuat arsip ZIP bundel.") },
      { status: 500 }
    );
  }
}
