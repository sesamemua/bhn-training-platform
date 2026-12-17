import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { changeFolders, createInFolder, loadFolders } from "@/lib/social/folder-store";
import { type FolderCommand } from "@/lib/social/folders";

test("isolated board: organization, duplicate, concurrency, delete and restore", async () => {
  assert.match(process.env.DATABASE_URL ?? "", /^postgresql:\/\/fixture@localhost:59439\/social_test\?host=\/tmp\/bhn-social-test\.\w+$/);
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const uuid = randomUUID();
  const actor = await prisma.user.create({ data: { name: "Staff", email: uuid + "@example.org", role: "admin" } });
  const apply = (version: string | null, cmd: FolderCommand) =>
    prisma.$transaction(tx => changeFolders(tx, actor.id, version, cmd));
  const data = { stream: "linkedin", kind: "post", body: "Test body", deadlineId: uuid, key: uuid,
    assetSpec: { title: "Test", photos: Array.from({length: 4}, (_, i) => ({ name: i + ".png", url: "https://example.org/" + i })) },
    scheduledFor: new Date(), status: "published", bufferPostId: uuid, approvedAt: new Date(), publishedAt: new Date() };
  const original = await prisma.socialPost.create({ data });
  const start = await loadFolders();
  const { focus: folder, folders } = await apply(start.version, { action: "create", section: "announcements", label: uuid });
  assert.ok(folder);
  const move = { action: "move", id: original.id, folder } as const;
  const both = await Promise.allSettled([apply(folders.version, move), apply(folders.version, move)]);
  assert.equal(both.filter(r => r.status === "fulfilled").length, 1);
  const current = await loadFolders();
  assert.equal(current.assignments[original.id], folder);
  await assert.rejects(apply(current.version, { action: "remove", folder }), /Move the posts/);
  await assert.rejects(apply(current.version, { ...move, folder: "invalid" }), /board changed/);
  const { copy, folders: next } = await apply(current.version, {
    ...move, action: "duplicate", expectedVersion: 0, requestId: randomUUID(),
  });
  assert.ok(copy);
  assert.equal(copy.status, "draft");
  assert.equal(copy.publishedAt, null);
  assert.equal(copy.approvedAt, null);
  assert.equal(copy.bufferPostId, null);
  assert.deepEqual(copy.assetSpec, { ...data.assetSpec, title: "Copy of Test" });
  const del = { id: copy.id, action: "delete", status: "draft", expectedVersion: 0 } as const;
  await assert.rejects(apply(next.version, { ...del, expectedVersion: 1 }));
  const trashed = await apply(next.version, del);
  assert.ok(trashed.folders.trash.includes(copy.id));
  assert.equal((await prisma.socialPost.findUniqueOrThrow({ where: { id: copy.id } })).status, "skipped");
  const restored = await apply(trashed.folders.version, { action: "restore", id: copy.id, expectedVersion: 0 });
  assert.deepEqual(await prisma.socialPost.findUnique({ where: { id: original.id } }), original);
  const hidden = await apply(restored.folders.version, { ...del, id: original.id, status: "published" });
  assert.ok(hidden.folders.trash.includes(original.id));
  assert.deepEqual(await prisma.socialPost.findUnique({ where: { id: original.id } }), original);
  const planned = { ...data, key: randomUUID(), status: "scheduled", bufferPostId: randomUUID() };
  const result = await prisma.$transaction(tx => createInFolder(tx, folder, planned));
  assert.equal(result.folders.assignments[result.post.id], folder);
  await assert.rejects(apply(result.folders.version, { ...del, id: result.post.id }));
});
