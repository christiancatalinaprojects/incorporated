/** Player-facing text for simulation refusal codes. */
export function humanReason(r?: string): string {
  const map: Record<string, string> = {
    insufficient_funds: 'Not enough cash.', financial_emergency: 'Not allowed during a financial emergency.', workforce_cap: 'No open positions (workforce cap reached).',
    already_owned: 'You already own that.', not_enough_reputation: 'Not enough reputation yet.', previous_project_first: 'Finish the previous project in that department first.',
    achievement_required: 'That project needs an achievement first.', already_done: 'Already researched.', last_employee: "You can't dismiss your last employee.", no_offer: 'That offer is gone.',
  };
  return r ? (map[r] ?? r.replace(/_/g, ' ')) : 'That action is not available.';
}

