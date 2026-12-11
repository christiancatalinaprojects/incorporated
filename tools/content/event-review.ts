/**
 * Writes docs/project/EVENT_REVIEW.md: every authored event with its choices, costs and
 * disclosed odds, for the creative director's single review batch (D-071).
 *   npx tsx tools/content/event-review.ts
 */
import { writeFileSync } from 'node:fs';
import seeds from '../../content/seeds/events.json';
import data from '../../content/authored/events.v1.json';

type Outcome = { chanceBp: number; text: string; effects: Array<{ type: string; [k: string]: unknown }> };
type Choice = { id: string; label: string; costMajor: number; outcomes: Outcome[]; gate?: { department?: string } };
const events = data.events as Record<string, Choice[]>;
const fx = (e: { type: string; [k: string]: unknown }): string => {
  switch (e.type) {
    case 'cash': return `${(e.major as number) >= 0 ? '+' : '−'}$${Math.abs(e.major as number)}`;
    case 'buffNextBattles': return `${String(e.stat).replace(/Bp$/, '')} ${(e.value as number) >= 0 ? '+' : '−'}${Math.abs(e.value as number) / 100}% for ${e.battles} fight(s)`;
    case 'hp': return `HP ${(e.bp as number) >= 0 ? '+' : '−'}${Math.abs(e.bp as number) / 100}% (${e.target})`;
    case 'delayed': return `in ${e.inFloors} floors: ${(e.effects as Array<{ type: string }>).map((x) => fx(x as never)).join(', ')}`;
    case 'candidate': return e.unique ? 'candidate (chance of a unique)' : 'candidate';
    default: return Object.entries(e).filter(([k]) => k !== 'type').length ? `${e.type} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'type')))}` : e.type;
  }
};
let md = `# Event review batch (D-071)\n\nAll ${Object.keys(events).length} workplace events as authored. Costs are Act-1 dollars (they scale up with each act). Odds are shown to the player before choosing. Copy is first-pass placeholder in the go-hard tone; mark anything to rewrite.\n\n`;
for (const s of seeds as Array<{ id: string; name: string; pool: string; repetition: string }>) {
  const chs = events[s.id];
  if (!chs) continue;
  md += `## ${s.id} — ${s.name}\n\n*${s.pool} · ${s.repetition === 'major' ? 'once per run' : 'repeatable'}*\n\n`;
  for (const c of chs) {
    md += `- **${c.label}**${c.costMajor ? ` ($${c.costMajor})` : ''}${c.gate?.department ? ` — needs ${c.gate.department}` : ''}\n`;
    for (const o of c.outcomes) md += `  - ${o.chanceBp / 100}%: ${o.text}${o.effects.length ? ` _(${o.effects.map(fx).join('; ')})_` : ''}\n`;
  }
  md += '\n';
}
writeFileSync('docs/project/EVENT_REVIEW.md', md);
console.log(`wrote ${Object.keys(events).length} events`);
