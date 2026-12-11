import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildGlobalKickoffPrompt,
  buildLeanMcpRulesMarkdown,
  buildPlanforgeBundleFiles,
  buildProjectMcpConfigFile,
  buildZeroMcpCliKickoffPrompt,
  CONNECT_AGENTS,
  createZipBuffer,
  defaultGatesConfig,
  type ConnectMode,
  type GatesConfigV2
} from "@/lib/plan-engine/connect-bundle";
import { exportFullPlanMarkdown, slugifyProjectName } from "@/lib/plan-engine/studio-helpers";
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
  title: z.string().optional().default(""),
  idea: z.string().optional().default(""),
  starterId: z.string().optional().default(""),
  domainPack: z.string().optional().default("auto"),
  agentKey: z.string().optional().default("agy"),
  connectMode: z.enum(["global-mcp", "cli-only", "project-mcp"]).optional().default("cli-only"),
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

    if (!bundle.brief && !bundle.prd && !bundle.roadmap && !bundle.tasks?.tasks.length) {
      return NextResponse.json(
        { ok: false, error: "Belum ada dokumen planning untuk diunduh. Buat minimal Brief atau PRD terlebih dahulu." },
        { status: 400 }
      );
    }

    const gates: GatesConfigV2 =
      input.gates && typeof input.gates === "object"
        ? { ...defaultGatesConfig(input.agentKey), ...(input.gates as Partial<GatesConfigV2>) }
        : defaultGatesConfig(input.agentKey);

    const hasTasks = Boolean(bundle.tasks?.tasks.length);
    const files = buildPlanforgeBundleFiles({
      bundle,
      gates,
      starterId: input.starterId,
      domainPack: input.domainPack,
      projectDir: "",
      agentKey: input.agentKey
    });

    const connectMode: ConnectMode = input.connectMode || "cli-only";
    const agentInfo = CONNECT_AGENTS[input.agentKey] || CONNECT_AGENTS.generic;
    const rulesFileName = agentInfo?.rules || "AGENTS.md";

    const fullMarkdown = exportFullPlanMarkdown(bundle, {
      title: input.title,
      idea: input.idea,
      domainPack: input.domainPack,
      starterId: input.starterId
    });

    const zipEntries: Array<{ name: string; content: string | Uint8Array }> = [
      { name: "PLANNING-LENGKAP.md", content: fullMarkdown },
      ...files.map((f) => {
        if (f.path === ".planforge/KICKOFF.txt") {
          const targetDir = ".";
          return {
            name: f.path,
            content:
              (connectMode === "global-mcp"
                ? buildGlobalKickoffPrompt(targetDir, rulesFileName)
                : buildZeroMcpCliKickoffPrompt(targetDir, rulesFileName)) + "\n"
          };
        }
        return {
          name: f.path,
          content: f.content
        };
      })
    ];

    if (!files.some((f) => f.path === ".planforge/KICKOFF.txt") && hasTasks) {
      zipEntries.push({
        name: ".planforge/KICKOFF.txt",
        content:
          (connectMode === "global-mcp"
            ? buildGlobalKickoffPrompt(".", rulesFileName)
            : buildZeroMcpCliKickoffPrompt(".", rulesFileName)) + "\n"
      });
    }

    const workerPath = findRootWorkerFile();
    if (workerPath && hasTasks) {
      zipEntries.push({
        name: ".planforge/worker-core.mjs",
        content: fs.readFileSync(workerPath)
      });
      zipEntries.push({
        name: "worker.mjs",
        content: buildWorkerV2SupervisorScript()
      });
    }

    if (agentInfo?.rules && hasTasks) {
      zipEntries.push({
        name: agentInfo.rules,
        content: buildLeanMcpRulesMarkdown({
          projectDir: ".",
          agentKey: input.agentKey,
          connectMode,
          projectName: bundle.prd?.project_name || bundle.brief?.project_name || input.title
        })
      });
    }

    // Always embed 100% portable project-level MCP config (relative `worker.mjs mcp`, zero machine/user paths!)
    if (hasTasks) {
      const portableMcp = buildProjectMcpConfigFile({
        agentKey: input.agentKey,
        serverName: "planforge",
        portable: true
      });
      if (portableMcp && !zipEntries.some((e) => e.name === portableMcp.path)) {
        zipEntries.push({
          name: portableMcp.path,
          content: portableMcp.content
        });
      }
    }

    const zipBytes = createZipBuffer(zipEntries);
    const slug = slugifyProjectName(
      bundle.prd?.project_name || bundle.brief?.project_name || input.title || "planforge"
    );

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
