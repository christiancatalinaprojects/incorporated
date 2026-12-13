/**
 * Janet, your onboarding coordinator (D-079: light touch). One short, skippable tip the
 * first time each mechanic shows up; replayable from Settings. Teaches at the relevant
 * moment instead of front-loading rules (UI_UX_SPEC tutorial). Copy is placeholder in the
 * go-hard tone (D-006) for the director's review.
 */
import type { RunState } from '../../sim/run/run';

export interface Hint { id: string; title: string; text: string }

export const HINTS: Record<string, Hint> = {
  welcome: { id: 'welcome', title: 'Welcome to the company', text: "Hi, I'm Janet from Onboarding. Pick a management style and a founding team. Every employee fights, costs salary, and can be fired. Try not to get attached." },
  elevator: { id: 'elevator', title: 'The elevator', text: "One floor at a time, 50 floors, a boss every fifth. Before you ride, check what's next and the incident risk. Arriving on a floor adds that floor's payroll." },
  agency: { id: 'agency', title: 'Staffing Agency', text: 'Each hire has a sign-on fee (on the button), and their salary is due every payday. Stay under payroll capacity or you pay surcharges.' },
  encounter: { id: 'encounter', title: 'Hostile takeover', text: 'Combat is fully automatic. Durable melee goes front, ranged and support go back. You can override a row per employee; the choice sticks for later fights.' },
  battle: { id: 'battle', title: 'Watching the meeting', text: 'Pause with Space, speed up with 1/2/4, or press I for instant. Speed never changes the result — it is decided by the numbers, not your reflexes.' },
  report: { id: 'report', title: 'After the fight', text: "Knocked-out employees get a strike (four strikes and they're fired). Your health plan patches everyone up after a win. XP is shared." },
  levelup: { id: 'levelup', title: 'Level-ups', text: "Someone leveled up. Open the Team tab and pick one of the offered improvements. Level-ups never raise salary; promotions do." },
  shop: { id: 'shop', title: 'Office Supply Store', text: "Six offers. Restocking gets pricier each time. Equipping costs a transfer fee; unequipping is always free. Don't spend next payday's money." },
  event: { id: 'event', title: 'Workplace events', text: 'Every choice shows its exact odds. Some cost money up front, some come back to bite you a few floors later — those show up in the status bar at the top.' },
  payday: { id: 'payday', title: 'Payday', text: "Payroll for the whole act is due now. If you can't cover it, you're in a financial emergency: sell gear or go bankrupt." },
  bossReveal: { id: 'bossReveal', title: "This act's boss", text: 'Each act reveals its boss and their tricks up front. Build for it: watch the threat list, then plan your hires and gear.' },
  boss: { id: 'boss', title: 'Boss meeting', text: "Red banners warn you before a big move lands. Gold banners mean a new phase. Losing a boss fight ends the run — no pressure." },
  elite: { id: 'elite', title: 'Optional elite', text: 'Elite rivals pay better rewards but are a real gamble, and losing ends the run. Skipping is always allowed. Read their threats first.' },
  maintenance: { id: 'maintenance', title: 'Maintenance Closet', text: 'The only place to upgrade gear (+1 to +3). Weapons and outfits only.' },
  emergency: { id: 'emergency', title: 'Financial emergency', text: "You owe more than you have. Only selling gear is allowed until it's paid. If nothing's left to sell, it's bankruptcy." },
  strike: { id: 'strike', title: 'Strikes', text: 'Strikes come from knockouts and incidents. They never fade on their own; a few policies and events can remove one.' },
  incident: { id: 'incident', title: 'Incidents', text: 'Between floors, things happen. Risk rises when payroll is over capacity or when you employ risky personalities.' },
};

/** The first unseen hint that applies to what the player is looking at right now. */
export function hintFor(run: RunState | null, screen: 'setup' | 'game' | 'battle', seen: readonly string[]): Hint | null {
  const want: string[] = [];
  if (screen === 'setup') want.push('welcome');
  if (screen === 'battle') {
    want.push('battle');
    if (run?.battle?.kind === 'boss') want.push('boss');
  }
  if (run && screen === 'game') {
    const c = run.company;
    switch (run.phase) {
      case 'elevator': {
        want.push('elevator');
        if (run.plan && c.floor % 5 === 0) want.push('bossReveal');
        break;
      }
      case 'agency': want.push('agency'); break;
      case 'encounter': want.push('encounter'); break;
      case 'report': want.push('report'); break;
      case 'shop': case 'policyVendor': want.push('shop'); break;
      case 'event': want.push('event'); break;
      case 'payday': want.push('payday'); break;
      case 'eliteOffer': want.push('elite'); break;
      case 'maintenance': want.push('maintenance'); break;
      case 'emergency': want.push('emergency'); break;
      case 'incident': want.push('incident'); break;
    }
    if (c.employees.some((e) => e.pendingLevelOffers.length)) want.push('levelup');
    if (c.employees.some((e) => e.strikes > 0)) want.push('strike');
  }
  const id = want.find((w) => !seen.includes(w));
  return id ? HINTS[id]! : null;
}

/** Why the run ended, in plain words, with what to try next time (PRE-002 detailed defeat explanation). */
export function defeatExplanation(run: RunState): { headline: string; details: string[]; tips: string[] } {
  const reason = run.outcome?.reason ?? '';
  const r = run.lastResult;
  const details: string[] = [];
  const tips: string[] = [];
  if (r && ['combat_defeat', 'elite_defeat', 'boss_defeat'].includes(reason)) {
    const mine = r.units.filter((u) => u.side === 'player');
    const enemyLeft = r.units.filter((u) => u.side === 'enemy' && u.endHp > 0);
    details.push(`The fight lasted ${(r.timeMs / 1000).toFixed(1)} s${r.reason === 'timeout' ? ' and hit the 120 s limit — a draw counts as a loss' : ''}.`);
    details.push(`Your team dealt ${mine.reduce((t, u) => t + u.damageDealt, 0)} damage and healed ${mine.reduce((t, u) => t + u.healingDone, 0)}.`);
    const top = [...mine].sort((a, b) => b.damageDealt - a.damageDealt)[0];
    if (top) details.push(`Top performer: ${top.name} (${top.damageDealt} damage).`);
    if (enemyLeft.length) details.push(`Still standing on their side: ${enemyLeft.map((u) => `${u.name} (${Math.round((100 * u.endHp) / Math.max(1, u.maxHp))}% HP)`).join(', ')}.`);
    const startHp = mine.reduce((t, u) => t + u.startHp, 0) / Math.max(1, mine.reduce((t, u) => t + u.maxHp, 0));
    if (startHp < 0.7) tips.push(`Your team entered at ${Math.round(startHp * 100)}% health. A better health plan or fewer risky fights keeps them fresh.`);
    if (r.reason === 'timeout') tips.push('Timeouts mean not enough damage: more attackers, upgraded weapons or damage synergies help.');
    if (reason === 'elite_defeat') tips.push('Optional elites are a gamble. Read their threats and skip when the team is hurt.');
    if (reason === 'boss_defeat') tips.push("Bosses are revealed at the start of each act; check the threat list and build for it.");
    if (mine.length <= 2) tips.push('Very small teams are fragile. Hiring a third employee early makes a big difference.');
  } else if (reason === 'bankrupt' || reason === 'loan_default') {
    details.push(reason === 'loan_default' ? 'A loan came due and could not be repaid — that is immediate bankruptcy.' : 'Mandatory bills could not be covered even after selling gear.');
    tips.push('Keep enough cash for the next payday; the status bar shows the next payday and how far away it is.');
    tips.push('Over-capacity payroll adds surcharges every floor.');
  } else if (reason === 'all_employees_removed') {
    details.push('Every employee was fired or left.');
    tips.push('Strikes never fade on their own. Rotate hurt employees out of risky fights and look for strike-removal policies.');
  }
  const headline: Record<string, string> = {
    combat_defeat: 'Your team was defeated in a hostile takeover.', elite_defeat: 'The elite rivals were too much.', boss_defeat: 'The boss meeting did not go your way.',
    bankrupt: 'The company went bankrupt.', loan_default: 'You defaulted on a loan.', all_employees_removed: 'There is nobody left on the payroll.',
  };
  return { headline: headline[reason] ?? reason, details, tips };
}
