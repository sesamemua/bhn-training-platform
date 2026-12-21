"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SocialTagPicker } from "./SocialTagPicker";
import { diffWordsWithSpace } from "diff";
import { Check, History, LoaderCircle, RotateCcw } from "lucide-react";
import type { SavedSocialText, SocialEditResponse, SocialTextChange } from "@/lib/social/edit-history";
import { SocialMarkedText } from "./SocialMarkedText";

function CopyOptions({ options, value, locked, onChoose }: {
  options: { title: string; body: string }[]; value: string; locked: boolean; onChoose: (text: string) => void;
}) {
  const current = options.findIndex(option => value === option.body || value.startsWith(option.body + "\n\n"));
  const [preview, setPreview] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const selected = preview ?? current;
  const ending = value.match(/\n\n(?:#|@)[\s\S]*$/)?.[0] ?? "";
  return <div className="mb-3 space-y-2 border-y border-line py-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-bold">{options.length} copy options</h4>
      <button className="social-command" type="button" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? "Close comparison" : "Compare all"}</button>
    </div>
    <div className="grid grid-cols-5 gap-1">
      {options.map(({ title }, i) => <button key={i} type="button" className="social-command"
        onClick={() => { setPreview(i); setCompare(false); }} title={title}
        aria-label={"Option " + (i + 1) + ": " + title} aria-pressed={selected === i}>
        {String(i + 1).padStart(2,"0")}
      </button>)}
    </div>
    {options.map((option, i) => (compare || i === selected) && <div key={i} className="space-y-2 py-1 text-[13px]">
      <p className="font-semibold">{i + 1}. {option.title}{i === current && " · Current draft"}</p>
      {(compare || i !== current) && <p className="whitespace-pre-wrap">{option.body}</p>}
      {i !== current && <button type="button" className="social-command" disabled={locked}
        onClick={() => { onChoose(option.body + ending); setPreview(null); setCompare(false); }}>Use option {i + 1}</button>}
    </div>)}
    {(compare || selected !== current) && <p className="text-xs font-semibold text-muted">Current draft</p>}
  </div>;
}

function TextChanges({ before, after }: { before: string; after: string }) {
  return <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
    {diffWordsWithSpace(before, after).map((part, i) => part.added
      ? <ins key={i} className="bg-emerald-100 text-emerald-900 underline">{part.value}</ins>
      : part.removed
      ? <del key={i} className="bg-rose-100 text-rose-900">{part.value}</del>
      : <span key={i}>{part.value}</span>)}
  </p>;
}

export function SocialPostEditor({ post, label, onSaved, onDraftState, taggable = false, options }: {
  options?: { title: string; body: string }[];
  post: SavedSocialText;
  label: string;
  /** Show the "Tag people" chips (team-written LinkedIn posts). */
  taggable?: boolean;
  onSaved: (post: SavedSocialText) => void;
  onDraftState: (id: string, body: string, pending: boolean) => void;
}) {
  const [value, setValue] = useState(post.body);
  const [tracking, setTracking] = useState(post.trackChanges);
  const [comparing, setComparing] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [baseline, setBaseline] = useState("");
  const [state, setState] = useState<"saved" | "pending" | "saving" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SavedSocialText | null>(null);
  const [changes, setChanges] = useState<SocialTextChange[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [showChanges, setShowChanges] = useState(false);
  const [markupBase, setMarkupBase] = useState(post.body);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(post);
  const latest = useRef({ body: post.body, trackChanges: post.trackChanges });
  const inFlight = useRef<Promise<void> | null>(null);
  const blocked = useRef(false);
  const readOnly = ["published", "skipped", "publishing", "scheduled"].includes(post.status);

  useLayoutEffect(() => {
    // An image-only update advances the shared revision without changing the text.
    if (post.body === saved.current.body && post.editVersion > saved.current.editVersion) {
      saved.current = { ...saved.current, editVersion: post.editVersion };
    }
  }, [post.body, post.editVersion]);

  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    const resize = () => {
      el.style.height = "0px";
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => observer.disconnect();
  }, [value, showChanges]);

  const save = useCallback((): Promise<void> => {
    if (inFlight.current) return inFlight.current;
    if (blocked.current) return Promise.resolve();
    const run = async () => {
      while (latest.current.body !== saved.current.body || latest.current.trackChanges !== saved.current.trackChanges) {
        const snapshot = { ...latest.current };
        if (!snapshot.body.trim()) {
          setError("The post cannot be empty."); setState("error"); return;
        }
        setState("saving"); setError(null);
        try {
          const response = await fetch("/api/admin/social/posts", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "edit", id: post.id, ...snapshot, expectedVersion: saved.current.editVersion }),
            signal: AbortSignal.timeout(15000),
          });
          const result = await response.json() as SocialEditResponse;
          if (!response.ok || !result.post) {
            if (response.status === 409 && result.post) {
              blocked.current = true; setConflict(result.post);
            }
            throw new Error(result.error ?? "Changes could not be saved. Your text is still here.");
          }
          saved.current = result.post;
          // Apply server-normalized tags only if the person has not typed more while saving.
          if (latest.current.body === snapshot.body) {
            latest.current.body = result.post.body; setValue(result.post.body);
          }
          onSaved(result.post);
          if (result.change) setChanges((all) => [result.change!, ...all.filter((entry) => entry.id !== result.change!.id)].slice(0, 50));
          onDraftState(post.id, latest.current.body, latest.current.body !== saved.current.body || latest.current.trackChanges !== saved.current.trackChanges);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Changes could not be saved.");
          setState("error"); return;
        }
      }
      setState("saved"); onDraftState(post.id, latest.current.body, false);
    };
    inFlight.current = run().finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [post.id, onSaved, onDraftState]);

  useEffect(() => {
    const timer = setTimeout(() => { void save(); }, 1200);
    return () => clearTimeout(timer);
  }, [value, tracking, save]);

  useEffect(() => {
    if (state === "saved") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  useEffect(() => {
    if (!historyOpen && !showChanges && !comparing) return;
    let active = true;
    const bodyAtLoad = saved.current.body;
    fetch(`/api/admin/social/posts/${post.id}/history`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { changes?: SocialTextChange[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Couldn't load changes.");
        if (active) {
          setChanges((current) => [...new Map([...current, ...(result.changes ?? [])].map((item) => [item.id, item])).values()].sort((a, b) => b.version - a.version).slice(0, 50));
          if (showChanges && latest.current.body === bodyAtLoad) {
            setMarkupBase(result.changes?.find((change) => change.after === bodyAtLoad)?.before ?? bodyAtLoad);
          }
        }
      })
      .catch((e) => { if (active) setHistoryError(e instanceof Error ? e.message : "Couldn't load changes."); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [historyOpen, showChanges, comparing, post.id]);

  function changeText(body: string) {
    latest.current.body = body; setValue(body);
    setState("pending"); setError(null);
    onDraftState(post.id, body, true);
  }

  function resolveConflict(keepMine: boolean) {
    if (!conflict) return;
    saved.current = conflict; blocked.current = false; setConflict(null); setError(null);
    onSaved(conflict);
    if (!keepMine) {
      latest.current = { body: conflict.body, trackChanges: conflict.trackChanges };
      setValue(conflict.body); setTracking(conflict.trackChanges); setState("saved");
      onDraftState(post.id, conflict.body, false);
    } else { void save(); }
  }

  const previous = changes.find(c => c.id === baseline) ?? changes.find(c => c.after === value) ?? changes[0];
  const parts = comparing && previous ? diffWordsWithSpace(previous.before, value) : [];
  return <div>
    <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
      <button type="button" className="rounded-md border border-line px-3 py-2 font-semibold" aria-expanded={comparing}
        onClick={() => {
          if (!comparing) { setHistoryLoading(true); setHistoryError(null); setBaseline(""); }
          setComparing(!comparing);
        }}>Compare copy</button>
      {comparing && <label className="flex items-center gap-2"><input type="checkbox" checked={highlight} onChange={e => setHighlight(e.target.checked)}/>Highlight changes</label>}
    </div>
    {comparing && <section aria-label="Draft comparison" className="mb-4">
      {historyLoading ? <p role="status">Loading edits…</p> : historyError ? <p role="alert">{historyError}</p> : !previous ? <p>No tracked changes yet.</p> : <>
        <select className="mb-3 w-full rounded border border-line bg-card p-2 text-sm" aria-label="Compare with text before edit"
          value={previous.id} onChange={e => setBaseline(e.target.value)}>
          {changes.map(c => <option key={c.id} value={c.id}>Before edit {c.version} · {c.author} · {new Date(c.at).toLocaleString()}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          {["Previous draft", "Current draft"].map((title,i) => <div key={title} className="min-w-0">
            <h3 className="mb-2 text-2xl font-extrabold">{title}</h3>
            <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{parts.map((p,j) => {
              if (i ? p.removed : p.added) return null;
              if (!highlight || !(p.added || p.removed)) return p.value;
              return i ? <ins key={j} className="bg-green-100 text-green-950">{p.value}</ins> : <del key={j} className="bg-rose-100 text-rose-950">{p.value}</del>;
            })}</p>
          </div>)}
        </div>
      </>}
    </section>}
    {!readOnly && !!options?.length && <CopyOptions options={options} value={value}
      locked={!!conflict || state !== "saved"} onChoose={body => { changeText(body); void save(); }} />}
    {showChanges ? <SocialMarkedText value={value} before={markupBase} label={label} readOnly={readOnly} onChange={changeText} onBlur={() => { void save(); }} /> : <textarea
      ref={textarea}
      value={value}
      onChange={(event) => changeText(event.target.value)}
      onBlur={() => { void save(); }}
      maxLength={6000}
      readOnly={readOnly}
      rows={Math.max(3, value.split("\n").length)}
      aria-label={`Post text for ${label}`}
      spellCheck
      className="block min-h-20 w-full resize-none overflow-hidden rounded-[2px] border-0 bg-transparent p-0 text-[16px] leading-[1.5] text-fg outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:text-[14px]"
    />}
    {taggable && !readOnly && <div className="mt-3"><SocialTagPicker body={value} disabled={!!conflict} onChange={(body) => { changeText(body); void save(); }} /></div>}
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[12px]">
      <label className="inline-flex cursor-pointer items-center gap-2 text-muted">
        <input type="checkbox" role="switch" checked={tracking} disabled={readOnly || !!conflict} onChange={(event) => {
          latest.current.trackChanges = event.target.checked; setTracking(event.target.checked);
          setState("pending"); setError(null); onDraftState(post.id, latest.current.body, true);
        }} className="size-4 accent-brand-600" />
        Track changes
      </label>
      <label className="inline-flex cursor-pointer items-center gap-2 text-muted">
        <input type="checkbox" role="switch" checked={showChanges} onChange={(event) => {
          setShowChanges(event.target.checked);
          if (event.target.checked) {
            setMarkupBase(changes.find((change) => change.after === saved.current.body)?.before ?? saved.current.body);
            setHistoryLoading(true); setHistoryError(null);
          }
        }} className="size-4 accent-brand-600" />
        Show changes in post
      </label>
      <span role="status" className="inline-flex items-center gap-1 text-muted">
        {state === "saving" ? <><LoaderCircle size={13} className="animate-spin" /> Saving...</> : state === "saved" ? <><Check size={13} /> Saved</> : state === "pending" ? "Unsaved changes" : "Not saved"}
      </span>
    </div>
    {showChanges && historyError && <p role="alert" className="mt-2 text-[13px] text-rose-800">{historyError}</p>}
    {error && <div role="alert" className="mt-2 space-y-2 text-[13px] text-rose-800">
      <p>{error}</p>
      {!conflict && <button type="button" onClick={() => void save()} className="inline-flex items-center gap-1 font-semibold underline"><RotateCcw size={14} /> Retry save</button>}
    </div>}
    {conflict && <div className="mt-2 space-y-2 text-[13px]">
      <details><summary className="cursor-pointer font-semibold">Latest saved text</summary><p className="mt-2 whitespace-pre-wrap break-words">{conflict.body}</p></details>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => resolveConflict(false)} className="font-semibold text-brand-700 underline">Use latest saved text</button>
        {conflict.status !== "published" && conflict.status !== "skipped" && <button type="button" onClick={() => resolveConflict(true)} className="font-semibold text-brand-700 underline">Save my version</button>}
      </div>
    </div>}
    <details className="mt-2 border-t border-line pt-2 text-[12px]" onToggle={(event) => {
      setHistoryOpen(event.currentTarget.open);
      if (event.currentTarget.open) { setHistoryLoading(true); setHistoryError(null); }
    }}>
      <summary className="cursor-pointer font-semibold text-muted"><History size={13} className="mr-1 inline" /> Changes</summary>
      {historyLoading && <p className="mt-2 text-muted">Loading changes...</p>}
      {historyError && <p role="alert" className="mt-2 text-rose-800">{historyError}</p>}
      {!historyLoading && !historyError && changes.length === 0 && <p className="mt-2 text-muted">No tracked changes yet.</p>}
      <div className="max-h-96 overflow-y-auto">
        {changes.map((change) => <div key={change.id} className="space-y-2 border-b border-line py-3">
          <p className="font-semibold">{change.author} <time className="font-normal text-muted" dateTime={change.at}>{new Date(change.at).toLocaleString()}</time></p>
          <TextChanges before={change.before} after={change.after} />
          {!readOnly && <button type="button" disabled={state !== "saved"} onClick={() => changeText(change.before)} className="inline-flex items-center gap-1 font-semibold text-brand-700 disabled:opacity-40"><RotateCcw size={13} /> Restore text before this edit</button>}
        </div>)}
      </div>
    </details>
  </div>;
}
