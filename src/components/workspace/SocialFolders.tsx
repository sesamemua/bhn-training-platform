"use client";

import { useState } from "react";
import { CopyPlus, Folder, FolderInput, FolderOpen, FolderPlus, GripVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { ConfirmPopover } from "@/components/ui/ConfirmPopover";
import { useInputDialog } from "@/components/ui/InputDialog";
import { sectionsWithFolders, type FolderCommand, type SocialFolders } from "@/lib/social/folders";
import type { QueuePost } from "./SocialQueue";

type Common = {
  data: SocialFolders;
  locked: boolean;
  group: string;
  change: (cmd: FolderCommand) => void;
};
const dragType = "application/x-bhn-social-post";

export function SocialFolderBar({ data, group, locked, change, count, select }: Common & {
  count: (id: string) => number; select: (group: string) => void;
}) {
  const { inputDialog, node } = useInputDialog();
  const [target, setTarget] = useState("");
  const sections = sectionsWithFolders(data);
  const section = sections.find(s => s.tabs.some(t => t.id === group)) ?? sections[0];
  const current = data.folders.find(f => f.id === group);

  async function nameFolder(rename: boolean) {
    const label = await inputDialog({ title: rename ? "Rename folder" : "New folder in " + section.label,
      defaultValue: rename ? current?.label : "", maxLength: 48, placeholder: "Folder name",
      confirmLabel: rename ? "Save" : "Create folder" });
    if (label?.trim()) change(rename ? { action: "rename", folder: group, label } :
      { action: "create", section: section.id, label });
  }

  function drop(folder: string) {
    return {
      onDragOver(e: React.DragEvent) {
        if (locked || !e.dataTransfer.types.includes(dragType)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setTarget(folder);
      },
      onDragLeave() { setTarget(""); },
      onDrop(e: React.DragEvent) {
        const id = e.dataTransfer.getData(dragType);
        if (!id || locked) return;
        e.preventDefault();
        setTarget("");
        if (folder !== group) change({ action: "move", folder, id });
      },
    };
  }

  return <div className="social-folders">
    {node}
    <div className="flex flex-wrap items-center gap-1 border-b border-line" role="tablist" aria-label="Social content groups">
      {sections.map(s => <button key={s.id} role="tab" type="button"
        aria-selected={group !== "trash" && section.id === s.id}
        {...drop(s.tabs[0].id)} data-drop={target === s.tabs[0].id}
        disabled={locked} onClick={() => select(s.tabs[0].id)}
        className="border-b-2 border-transparent px-3 py-2 text-sm font-semibold text-muted aria-selected:border-brand-600 aria-selected:text-brand-700">
        {s.label}
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-1.5 pt-2" role="group" aria-label={section.label + " views"}>
      {section.tabs.map(tab => <button key={tab.id} type="button" disabled={locked}
        {...drop(tab.id)} data-drop={target === tab.id} aria-pressed={tab.id === group}
        className="social-command" onClick={() => select(tab.id)}>
        {tab.id === group ? <FolderOpen size={16} /> : <Folder size={16} />}
        {tab.label}<span className="ml-1 text-xs tabular-nums opacity-75">{count(tab.id)}</span>
      </button>)}
      <button type="button" disabled={locked} className="social-command" onClick={() => void nameFolder(false)}>
        <FolderPlus size={16} /> New folder
      </button>
      {current && <>
        <button type="button" className="social-command icon" disabled={locked} aria-label="Rename folder" title="Rename folder" onClick={() => void nameFolder(true)}><Pencil size={15} /></button>
        {!count(group) && <ConfirmPopover message={"Delete " + current.label + "?"} detail="Only this empty folder will be removed." confirmLabel="Delete folder" onConfirm={() => change({ action: "remove", folder: group })}>
          {open => <button type="button" className="social-command icon" disabled={locked} aria-label="Delete empty folder" title="Delete empty folder" onClick={open}><Trash2 size={15} /></button>}
        </ConfirmPopover>}
      </>}
      {data.trash.length > 0 && <button type="button" disabled={locked} onClick={() => select("trash")} className="social-command ml-auto" aria-pressed={group === "trash"}><Trash2 size={15} /> Trash {data.trash.length}</button>}
    </div>
  </div>;
}

export function PostTools({ data, locked, group, change, post, draggable }: Common & { post: QueuePost; draggable: boolean }) {
  const { id, status, cycleLabel, editVersion: expectedVersion } = post;
  const removable = status === "published" || (["draft", "approved"].includes(status) && !post.bufferPostId);
  return <div className="flex flex-wrap items-center gap-1.5">
    {draggable && <span title="Drag to a folder" aria-hidden="true" draggable={!locked}
      onDragStart={event => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(dragType, id);
      }} className="inline-flex size-8 cursor-grab items-center justify-center text-muted active:cursor-grabbing">
      <GripVertical size={19} />
    </span>}
    <label className="social-command relative" title="Move to folder">
      <FolderInput size={15} /> Move
      <select aria-label={"Destination folder for " + cycleLabel} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        disabled={locked} value="" onChange={e => change({ action: "move", id, folder: e.target.value })}>
        <option value="" disabled>Move to folder</option>
        {sectionsWithFolders(data).map(s => <optgroup key={s.id} label={s.label}>
          {s.tabs.map(t => <option value={t.id} key={t.id} disabled={t.id === group}>{t.label}</option>)}
        </optgroup>)}
      </select>
    </label>
    <button type="button" disabled={locked} className="social-command" title="Duplicate as a new draft"
      onClick={() => change({ action: "duplicate", id, folder: group, expectedVersion, requestId: crypto.randomUUID() })}>
      <CopyPlus size={15} /> Duplicate
    </button>
    {removable && <ConfirmPopover message={"Move " + cycleLabel + " to Trash?"}
      detail={status === "published" ? "This removes it from the portal board only. The LinkedIn post stays published." : "You can restore the post as a draft. No files will be deleted."}
      confirmLabel="Move to Trash" onConfirm={() => change({ action: "delete", id, expectedVersion, status: status as "draft" | "approved" | "published" })}>
      {open => <button type="button" title="Delete post" aria-label={"Delete post: " + cycleLabel} disabled={locked} onClick={open} className="social-command icon ml-auto text-rose-700"><Trash2 size={15} /></button>}
    </ConfirmPopover>}
  </div>;
}

export function RestorePost({ post, change, locked }: Pick<Common, "change" | "locked"> & { post: QueuePost }) {
  return <div className="flex items-center justify-between gap-3">
    <span className="font-semibold">{post.cycleLabel}</span>
    <button type="button" className="social-command" disabled={locked}
      onClick={() => change({ action: "restore", id: post.id, expectedVersion: post.editVersion })}>
      <RotateCcw size={15} /> Restore
    </button>
  </div>;
}
