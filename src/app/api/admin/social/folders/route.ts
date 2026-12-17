import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { folderCommand } from "@/lib/social/folders";
import { changeFolders, FolderError } from "@/lib/social/folder-store";

export async function POST(req: Request) {
  const session = await requireRole("admin").catch(() => null);
  const actor = (session?.user as { id?: string } | undefined)?.id;
  if (!actor) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  const body = z.object({ version: z.iso.datetime().nullable(), command: folderCommand })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Check the folder or post." }, { status: 400 });
  try {
    return Response.json(await prisma.$transaction(tx => changeFolders(tx, actor, body.data.version, body.data.command)));
  } catch (error) {
    if (error instanceof FolderError) return Response.json({ error: error.message }, { status: 409 });
    return Response.json({ error: "Board not saved. Refresh before retrying." }, { status: 500 });
  }
}
