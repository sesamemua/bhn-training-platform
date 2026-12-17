import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emptyFolders, folderData, sectionsWithFolders, type FolderCommand, type SocialFolders } from "./folders";
import { withSocialTags } from "./tags";

const key = "admin.social.folders.v1";
type Tx = Prisma.TransactionClient;
export class FolderError extends Error {}
const stale = "The board changed. Refresh and try again.";

export async function loadFolders(tx: Tx = prisma): Promise<SocialFolders> {
  const row = await tx.platformSetting.findUnique({ where: { key } });
  return row ? { ...folderData.parse(JSON.parse(row.value)), version: row.updatedAt.toISOString() }
    : structuredClone(emptyFolders);
}

async function writeFolders(tx: Tx, data: SocialFolders) {
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(data.version ?? "") + 1 || 0));
  const value = JSON.stringify(folderData.parse(data));
  await tx.platformSetting.upsert({ where: { key }, update: { value, updatedAt }, create: { key, value, updatedAt } });
  return { ...data, version: updatedAt.toISOString() };
}

async function lockedBoard(tx: Tx) {
  // Also serializes the very first write when no settings row exists.
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtextextended(${key},0))`;
  return loadFolders(tx);
}

function checkFolder(data: SocialFolders, id: string) {
  if (!sectionsWithFolders(data).some(s => s.tabs.some(t => t.id === id))) throw new FolderError(stale);
}

export async function createInFolder(tx: Tx, folder: string, input: Prisma.SocialPostCreateInput) {
  const data = await lockedBoard(tx);
  checkFolder(data, folder);
  const existing = await tx.socialPost.findUnique({ where: { key: input.key } });
  if (existing) return { post: existing, folders: data };
  const post = await tx.socialPost.create({ data: input });
  data.assignments[post.id] = folder;
  return { post, folders: await writeFolders(tx, data) };
}

export async function changeFolders(tx: Tx, actorId: string, version: string | null, cmd: FolderCommand) {
  const data = await lockedBoard(tx);
  if (data.version !== version) throw new FolderError(stale);
  let focus: string | undefined;
  let copy;
  if ("folder" in cmd) checkFolder(data, cmd.folder);
  if (cmd.action === "create" || cmd.action === "rename") {
    const label = cmd.label.replace(/\s+/g, " ");
    const current = cmd.action === "rename" ? data.folders.find(f => f.id === cmd.folder) : null;
    const section = cmd.action === "create" ? cmd.section : current?.section;
    if (!section) throw new FolderError("Built-in folders cannot be renamed.");
    if (sectionsWithFolders(data).find(s => s.id === section)?.tabs.some(t =>
      t.id !== current?.id && t.label.toLowerCase() === label.toLowerCase()))
      throw new FolderError("Choose a different folder name.");
    if (current) current.label = label;
    else {
      if (data.folders.length >= 100) throw new FolderError("The folder limit has been reached.");
      focus = "folder-" + randomUUID();
      data.folders.push({ id: focus, label, section });
    }
  } else if (cmd.action === "remove") {
    const folder = data.folders.find(f => f.id === cmd.folder);
    if (!folder) throw new FolderError("Built-in folders cannot be removed.");
    for (const [id, destination] of Object.entries(data.assignments)) {
      if (destination !== folder.id) continue;
      if (!data.trash.includes(id)) throw new FolderError("Move the posts out of this folder first.");
      delete data.assignments[id];
    }
    data.folders = data.folders.filter(f => f.id !== cmd.folder);
    focus = sectionsWithFolders(data).find(s => s.id === folder.section)?.tabs[0].id;
  } else {
    const source = await tx.socialPost.findUnique({ where: { id: cmd.id } });
    if (!source || ("expectedVersion" in cmd && source.editVersion !== cmd.expectedVersion) ||
        data.trash.includes(cmd.id) !== (cmd.action === "restore")) throw new FolderError(stale);
    if (cmd.action === "move") {
      data.assignments[source.id] = cmd.folder;
    } else if (cmd.action === "duplicate") {
      const spec = source.assetSpec as Prisma.JsonObject;
      const title = ("Copy of " + (spec?.title || source.stream.replaceAll("_", " "))).slice(0, 200);
      // Only copy content, never an integration ID, review, approval, campaign key or scheduled delivery.
      copy = await tx.socialPost.create({ data: {
        key: "linkedin:post:" + cmd.requestId + ":0", stream: "linkedin", kind: "post",
        deadlineId: cmd.requestId, body: withSocialTags(source.body, source.stream), scheduledFor: new Date(),
        assetSpec: { title, ...Object.fromEntries(["photos", "copyOptions", "graphicOptions"]
          .filter(k => Array.isArray(spec?.[k])).map(k => [k, spec[k]])) },
        assetUrl: source.assetUrl,
      } });
      const usages = await tx.assetUsage.findMany({ where: { targetId: source.id, targetType: "socialPost" } });
      if (usages.length) await tx.assetUsage.createMany({ data: usages.map(u => ({
        assetId: u.assetId, targetType: "socialPost", targetId: copy!.id,
        label: "Social post · " + title, href: "/admin/workspace/marketing/social?post=" + copy!.id,
      })) });
      data.assignments[copy.id] = cmd.folder;
    } else {
      const deleting = cmd.action === "delete";
      if (deleting && source.status !== cmd.status) throw new FolderError(stale);
      if (source.status !== "published") {
        if (!(deleting ? ["draft","approved"] : ["skipped"]).includes(source.status) || source.bufferPostId)
          throw new FolderError("Scheduled or sending posts cannot be removed.");
        const result = await tx.socialPost.updateMany({
          where: { id: source.id, status: source.status, editVersion: source.editVersion, bufferPostId: null },
          data: { status: deleting ? "skipped" : "draft", approvedAt: null, approvedById: null },
        });
        if (!result.count) throw new FolderError(stale);
      }
      data.trash = deleting ? [...data.trash, source.id] : data.trash.filter(id => id !== source.id);
    }
  }
  const folders = await writeFolders(tx, data);
  await tx.auditLog.create({ data: {
    actorId, action: "social.board." + cmd.action, targetType: "socialBoard",
    targetId: "id" in cmd ? cmd.id : focus ?? ("folder" in cmd ? cmd.folder : key),
    detail: JSON.stringify({ folder: "folder" in cmd ? cmd.folder : focus, copyId: copy?.id }),
  } });
  return { folders, focus, copy };
}
