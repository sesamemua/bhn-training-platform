import { reportBlocks, type Block } from './paginate';
import type { ReportPage } from './document';

export const publicationPage = (page: ReportPage) => page.id === 'publication-leadership' || page.id === 'publication-team';
export const pairedProfile = (page: ReportPage) => page.id === 'venturelift' || page.id === 'annual-symposium' || page.id === 'program-impact' || publicationPage(page);
export function editorialParts(page: ReportPage, block: Block): { text: string; kind: string; href?: string }[] {
  if (page.id === 'program-impact' && block.kind === 'paragraph' && block.text.startsWith('ENGAGE offers ') && block.text.endsWith('Open BioHubNet Online Training Platform')) {
    const label = 'Open BioHubNet Online Training Platform', at = block.text.length - label.length;
    return [{ text: block.text.slice(0, at), kind: '' }, { text: label, kind: 'inlineLink', href: 'https://app.biohubnet.ca/userlogin/' }];
  }
  if (page.id === 'program-impact' && block.kind === 'paragraph' && block.text.startsWith('In July 2026, BioHubNet expanded its reach') && block.text.endsWith('and entrepreneurial support for HQP nationwide.')) {
    const ending = 'and entrepreneurial support for HQP nationwide.', at = block.text.length - ending.length;
    return [{ text: block.text.slice(0, at), kind: '' }, { text: ending, kind: 'milestoneEnding' }];
  }
  if (page.id === 'pitch-competition' && block.kind === 'bullet' && /^(Brian Lu|Areej Zaidi|Zhengyanyan Leo Li|Polina Kargapovola) - /.test(block.text)) {
    const at = block.text.indexOf('\n');
    return at < 0 ? [{ text: block.text, kind: 'panelLabel' }] : [{ text: block.text.slice(0, at), kind: 'panelLabel' }, { text: block.text.slice(at), kind: '' }];
  }
  if (page.id === 'pitch-competition' && block.kind === 'paragraph' && block.text.startsWith('All the pitching companies') && block.text.includes('Life Sciences Central')) {
    const at = block.text.indexOf('Life Sciences Central'), label = 'Life Sciences Central';
    return [{ text: block.text.slice(0, at), kind: '' }, { text: label, kind: 'inlineLink', href: 'https://lifesciencescentral.ca/' }, { text: block.text.slice(at + label.length), kind: '' }];
  }
  if (block.kind === 'paragraph' && !/^(Moderator|Panelists|Discussion Leads?):/.test(block.text) && ((['structured-networking', 'discussion', 'symposium-feedback'].includes(page.id) && block.start === 0) || page.id === 'symposium-feedback' && block.text === 'Your responses go to the BioHubNet event-planning team.')) return [{ text: block.text, kind: 'panelLabel' }];
  if (/^(Moderator|Panelists|Discussion Leads?):/.test(block.text)) {
    return block.text.split(/((?:^|\n)(?:Moderator|Panelists|Discussion Leads?):)/).filter(Boolean).map(text => ({ text, kind: /^(Moderator|Panelists|Discussion Leads?):$/.test(text.trim()) ? 'panelLabel' : '' }));
  }
  if (block.kind === 'bullet' && (page.id === 'annual-symposium' && block.text.includes(':') || page.id === 'executive-summary' && /^(Keynote Address|Panel Sessions|Innovation Showcase|Structured Networking|Interactive Discussions|Ecosystem Engagement):/.test(block.text))) {
    const at = block.text.indexOf(':') + 1;
    return [{ text: block.text.slice(0, at), kind: 'panelLabel' }, { text: block.text.slice(at), kind: '' }];
  }
  if (page.id === 'career-conversations' && block.kind === 'paragraph') {
    return block.text.split(/(?<=\n)/).map((text, i) => ({ text, kind: i === 0 ? 'profileName' : i === 1 ? 'profileTitle' : 'profileAffiliation' }));
  }
  if (block.kind === 'quote' && block.text.includes('\n— ')) {
    const at = block.text.indexOf('\n— ');
    return [{ text: block.text.slice(0, at + 1), kind: 'quoteBody' }, ...block.text.slice(at + 1).split(/(?<=\n)/).map((text, i) => ({ text, kind: i === 0 ? 'quoteName' : 'quoteAttribution' }))];
  }
  return [{ text: block.text, kind: '' }];
}
export function quotePosition(page: ReportPage, block: Block) {
  if (page.id !== 'structured-networking' || block.kind !== 'quote') return undefined;
  const quotes = reportBlocks(page.text).filter(b => b.kind === 'quote');
  const current = quotes.find(b => b.start <= block.start && b.start + b.text.length >= block.start + block.text.length) ?? block;
  if(!/— (Alex Kamp|Jasmine Hamilton|Morty Soley|Sunny Peiwei|Xunuo Cao|Maidah|Anonymous|Administrative staff)/.test(current.text))return undefined;
  const role = /— (Alex Kamp|Jasmine Hamilton|Morty Soley)/.test(current.text) ? 'Mentor' : /— (Sunny Peiwei|Xunuo Cao|Maidah)/.test(current.text) ? 'HQP' : 'Participant';
  const same = quotes.filter(b => role === 'Mentor' ? /— (Alex Kamp|Jasmine Hamilton|Morty Soley)/.test(b.text) : role === 'HQP' ? /— (Sunny Peiwei|Xunuo Cao|Maidah)/.test(b.text) : !/— (Alex Kamp|Jasmine Hamilton|Morty Soley|Sunny Peiwei|Xunuo Cao|Maidah)/.test(b.text));
  return { role, column: role === 'Mentor' || role === 'Participant' ? '1' : '2', row: role === 'Participant' ? String(same.indexOf(current) + 6) : String(same.indexOf(current) + 3) };
}
export function teamGroup(page: ReportPage, block: Block) {
  if(page.id !== 'publication-leadership' || !page.text.startsWith('## Leadership Team') || block.kind === 'heading')return undefined;
  const heading=reportBlocks(page.text).findLast(b=>b.kind==='heading'&&b.start<block.start)?.text;
  return heading==='Leadership Team'?'leadership':heading==='Program Team'?'program':'partners';
}

/** Requested publication links; report text stays the editable source. */
export const editorialAction = (page: ReportPage, block: Block) => page.id === 'program-impact' && /^(Open )?BioHubNet Online Training Platform$/.test(block.text.trim()) ? 'https://app.biohubnet.ca/userlogin/'
  : page.id === 'symposium-feedback' && block.text.trim() === 'Complete the Annual Symposium feedback form' ? 'https://docs.google.com/forms/d/e/1FAIpQLSeDtLSMZESQ849RL-pA4NU5TihYwxojHrdW5jMnSyVCfUdZKg/viewform'
  : publicationPage(page) && block.text.startsWith('BioHubNet is funded by the Canada Biomedical Research Fund (CBRF).') ? 'https://sshrc-crsh.canada.ca/funding-financement/cbrf-frbc/index-eng.aspx' : undefined;

/** Venture titles belong to the same row as their description and swappable photo. */
export const ventureHeading = (page: ReportPage, blocks: Block[], index: number) => ['venturelift', 'annual-symposium'].includes(page.id) && blocks[index]?.photoRow && blocks[index - 1]?.kind === 'heading' ? blocks[index - 1] : undefined;

/** Preserve each expertise group, stacking only the two requested compact groups. */
export function mentorCards(blocks: Block[]): Block[][][] {
  const groups: Block[][] = [];
  for (const block of blocks) { if (block.kind === 'heading' || !groups.length) groups.push([]); groups[groups.length - 1].push(block); }
  const policy = groups.find(group => group[0]?.text === 'Science Policy');
  const funding = groups.find(group => group[0]?.text === 'Venture Funding');
  return groups.filter(group => !policy || group !== funding).map(group => group === policy && funding ? [group, funding] : [group]);
}
