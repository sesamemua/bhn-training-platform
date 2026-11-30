export type CommentAutosaveSnapshot = { value: string; saved: string; commentId: string | null; requestKey: string };

/** Canonical autosave state machine; adapters own permissions, anchors and persistence. */
export function createCommentAutosave(options: {
  initial: CommentAutosaveSnapshot;
  canSave(): boolean;
  save(body: string, previous: CommentAutosaveSnapshot): Promise<{ commentId: string }>;
  change(snapshot: CommentAutosaveSnapshot, status: string, dirty: boolean, saving: boolean): void;
  delay?: number; minimumGap?: number;
}) {
  let snapshot = { ...options.initial }, saving = false, stopped = false, error = '', timer: ReturnType<typeof setTimeout> | undefined, lastSave = 0;
  const dirty = () => snapshot.value.trim() !== snapshot.saved;
  function notify() {
    const status = error || (saving ? 'Saving…' : dirty() ? 'Not saved yet · saves after a short pause or when you leave this box.' : snapshot.commentId ? 'Saved · included in the next revision.' : 'Page feedback saves automatically.');
    options.change({ ...snapshot }, status, dirty(), saving);
  }
  function schedule() {
    if (timer) clearTimeout(timer);
    if (stopped || saving || !dirty()) return;
    timer = setTimeout(() => { void flush(); }, Math.max(options.delay ?? 8000, (options.minimumGap ?? 30000) - (Date.now() - lastSave)));
  }
  async function flush() {
    if (timer) clearTimeout(timer); timer = undefined;
    if (stopped || saving || !dirty()) return;
    if (!options.canSave()) { error = 'Not saved · this round is locked or unavailable. Your text is retained in this browser.'; notify(); return; }
    const body = snapshot.value.trim();
    if (body.length < 2) { error = snapshot.commentId ? 'To remove saved feedback, delete its comment in the comments panel.' : 'Enter at least two characters to save feedback.'; notify(); return; }
    const previous = { ...snapshot };
    saving = true; error = ''; notify();
    try {
      const result = await options.save(body, previous);
      snapshot = { ...snapshot, saved: body, commentId: result.commentId }; lastSave = Date.now();
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Could not save feedback. Your text is retained; use Retry.'; }
    finally { saving = false; notify(); if (!error && dirty()) schedule(); }
  }
  notify();
  if (dirty()) schedule();
  return {
    input(value: string) { snapshot.value = value; error = ''; notify(); schedule(); },
    flush,
    discard(latest?: { body: string; commentId: string }) { if (latest) snapshot = { ...snapshot, saved: latest.body, commentId: latest.commentId }; snapshot.value = snapshot.saved; error = ''; if (timer) clearTimeout(timer); notify(); },
    state() { return { ...snapshot, dirty: dirty(), saving, error }; },
    destroy() { stopped = true; if (timer) clearTimeout(timer); },
  };
}
