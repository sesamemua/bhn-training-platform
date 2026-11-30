import type { ReportPage } from './document';
import type { Block } from './paginate';

/** Group the founder photo and its own copy without relying on a printed page number or title spelling. */
export function founderPanelRange(page: ReportPage, blocks: Block[]) {
  if (page.id !== 'pitch-competition') return null;
  const start = blocks.findIndex(block => block.kind === 'heading' && block.photoRow === '3');
  if (start < 0) return null;
  const next = blocks.findIndex((block, index) => index > start && block.kind === 'heading');
  const first = blocks[start + 1];
  const intro = first?.kind === 'paragraph' && !/^(Moderator|Panelists):/.test(first.text) ? start + 1 : undefined;
  return { start, end: next < 0 ? blocks.length : next, intro };
}
