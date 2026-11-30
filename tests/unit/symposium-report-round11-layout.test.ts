import assert from 'node:assert/strict';
import test from 'node:test';
import { mentorCards, quotePosition } from '../../src/lib/symposium-report/editorial';
import { reportBlocks } from '../../src/lib/symposium-report/paginate';
import type { ReportPage } from '../../src/lib/symposium-report/document';

test('compact mentor groups preserve every profile and separate category labels', () => {
  const text = '## AI Transformation\n\nFirst mentor\nRole\n\n## Science Policy\n\nPolicy mentor\nAgency\n\n## Venture Funding\n\nFunding mentor\nFund\n\n## Career Coaching\n\nCoach\nPractice';
  const blocks = reportBlocks(text), cards = mentorCards(blocks);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards[1].map(group => group[0].text), ['Science Policy', 'Venture Funding']);
  assert.deepEqual(cards.flat(2).map(block => block.text), blocks.map(block => block.text));
  assert.equal(new Set(cards.flat(2).map(block => block.start)).size, blocks.length);
  assert.equal(mentorCards(blocks.slice(0, 2)).length, 1, 'partial pagination does not invent missing groups');
});

test('the unattributed networking participant quote occupies its own left-hand card', () => {
  const page: ReportPage = {id:'structured-networking', label:'Networking', title:'Networking', frames:1,
    text:'“Mentor perspective.”\n— Morty Soley, Founder\n\n“Participant perspective.”\n— Administrative staff, Master of Biotechnology program'};
  const quotes = reportBlocks(page.text);
  const placement = quotePosition(page, quotes[1]);
  assert.deepEqual(placement, {role:'Participant', column:'1', row:'6'});
  assert.equal(quotes[1].text, '“Participant perspective.”\n— Administrative staff, Master of Biotechnology program');
});
