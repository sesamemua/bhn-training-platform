import { z } from "zod";

export const socialSections = [
  { id: "announcements", label: "Events / Announcements", tabs: [
    ["linkedin", "LinkedIn posts"],
    ["events", "Events"],
    ["symposium_2026", "2026 Symposium & Training Week"],
    ["symposium_sessions", "Networking & discussion"],
    ["symposium_day", "Symposium Day · October 29"],
  ] },
  { id: "engage", label: "ENGAGE", tabs: [["engage", "ENGAGE"]] },
  { id: "experience", label: "EXPERIENCE", tabs: [["experience", "EXPERIENCE"]] },
  { id: "equip", label: "EQUIP", tabs: [["venture_connect", "VentureConnect"], ["equip", "EQUIP drafts"]] },
] as const;

const section = z.enum(["announcements", "engage", "experience", "equip"]);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const label = z.string().trim().min(1).max(48);
const custom = z.object({ id: z.string().regex(/^folder-[a-z0-9-]+$/), label, section });
export const folderData = z.object({
  folders: z.array(custom).max(100),
  assignments: z.record(id, id),
  trash: z.array(id),
});
export type SocialFolders = z.infer<typeof folderData> & { version: string | null };
export const emptyFolders: SocialFolders = { folders: [], assignments: {}, trash: [], version: null };

const item = { id, expectedVersion: z.number().int().nonnegative() };
export const folderCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), section, label }),
  z.object({ action: z.literal("rename"), folder: id, label }),
  z.object({ action: z.literal("remove"), folder: id }),
  z.object({ action: z.literal("move"), id, folder: id }),
  z.object({ action: z.literal("duplicate"), ...item, folder: id, requestId: z.uuid() }),
  z.object({ action: z.literal("delete"), ...item, status: z.enum(["draft", "approved", "published"]) }),
  z.object({ action: z.literal("restore"), ...item }),
]);
export type FolderCommand = z.infer<typeof folderCommand>;

export function sectionsWithFolders({ folders }: Pick<SocialFolders, "folders">) {
  return socialSections.map(s => ({
    id: s.id, label: s.label,
    tabs: [
      ...s.tabs.map(([id, label]: readonly [string, string]) => ({ id, label })),
      ...folders.filter(f => f.section === s.id),
    ],
  }));
}

export const postOptions = z.object({
  copyOptions: z.array(z.object({ title: z.string().max(80), body: z.string().max(3000) })).max(20).optional(),
  graphicOptions: z.array(z.object({ name: z.string(), assetId: id, url: z.url({ protocol: /^https$/ }) })).max(10).optional(),
});
