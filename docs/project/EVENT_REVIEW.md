# Event review batch (D-071)

All 100 workplace events as authored. Costs are Act-1 dollars (they scale up with each act). Odds are shown to the player before choosing. Copy is first-pass placeholder in the go-hard tone; mark anything to rewrite.

## EVT-001 — Coffee Emergency

*Universal · repeatable*

- **Buy everyone coffee** ($15)
  - 100%: The office hums. Everyone is a little faster next fight. _(attackSpeed +10% for 1 fight(s))_
- **Tell them to bring their own**
  - 100%: Nothing happens. Morale is… fine.

## EVT-002 — Printer Jam

*Universal · repeatable*

- **Pay for a technician** ($20)
  - 100%: Fixed. Mostly.
- **Let IT handle it** — needs IT
  - 80%: IT fixes it in five minutes and gloats about it. _(xp {"amount":40,"target":"dept:IT"})_
  - 20%: IT makes it worse. Someone gets a paper cut. _(HP −10% (random))_
- **Ignore the jam**
  - 60%: It un-jams itself. Nobody knows how.
  - 40%: Toner everywhere. Next fight everyone hits a bit softer. _(damage −8% for 1 fight(s))_

## EVT-003 — Office Birthday

*Universal · repeatable*

- **Throw a party** ($20)
  - 100%: Cake! Everyone recovers a little. _(HP +10% (all))_
- **Pass around a card**
  - 70%: Nice gesture. No effect.
  - 30%: Someone wrote something weird. Slight awkwardness. _(damage −3% for 1 fight(s))_

## EVT-004 — Sick Day Request

*Universal · repeatable*

- **Approve the sick day** ($10)
  - 100%: They come back rested. _(HP +30% (mostInjured))_
- **Deny it**
  - 65%: They tough it out.
  - 35%: They show up sick and it spreads. Everyone loses some HP. _(HP −8% (all))_

## EVT-005 — Lost Lanyard

*Universal · repeatable*

- **Order a new lanyard** ($5)
  - 100%: Problem solved.
- **Let them tailgate through security**
  - 70%: No one notices.
  - 30%: Security notices. Written warning. _(strike {"target":"random"})_

## EVT-006 — Team Lunch

*Universal · repeatable*

- **Company-paid team lunch** ($25)
  - 100%: Full and happy: +8% damage next fight. _(damage +8% for 1 fight(s))_
- **Brown-bag it**
  - 100%: Saved money. Sad sandwiches.

## EVT-007 — Training Seminar

*Universal · repeatable*

- **Send someone to a training seminar** ($30)
  - 70%: They came back with real skills. _(xp {"amount":120,"target":"random"})_
  - 30%: They came back with a new personality trait. _(replaceNegativeTrait {"target":"random"})_
- **Skip it**
  - 100%: You keep the cash.

## EVT-008 — Desk Move

*Universal · repeatable*

- **Move the guardian by the window**
  - 100%: Better sight lines: +5% damage next fight. _(damage +5% for 1 fight(s))_
- **Leave the seating chart alone**
  - 100%: Nothing changes.

## EVT-009 — Performance Complaint

*Universal · repeatable*

- **Investigate the complaint**
  - 60%: Turns out it was nothing. _(xp {"amount":30,"target":"all"})_
  - 40%: It was something. Written warning. _(strike {"target":"random"})_
- **Bury it in paperwork**
  - 50%: It goes away.
  - 50%: It comes back later, worse. _(in 3 floors: strike {"target":"random"})_

## EVT-010 — Unexpected Invoice

*Universal · repeatable*

- **Pay the invoice**
  - 100%: Paid in full. _(−$25)_
- **Dispute it (Accounting)** — needs ACCOUNTING
  - 70%: Accounting finds an error in your favor. _(+$10)_
  - 30%: The vendor wins. _(−$35)_
- **Ignore it**
  - 40%: Lost in the mail forever.
  - 60%: Late fees arrive in three floors. _(in 3 floors: −$50)_

## EVT-011 — Garage Sale

*Startup · once per run*

- **Rummage through the garage sale** ($20)
  - 100%: Someone's old gear, cheap. _(gear {"rarity":"common"})_
- **Sell your old stuff instead**
  - 100%: A little pocket money. _(+$25)_

## EVT-012 — Pitch Competition

*Startup · once per run*

- **Enter the pitch competition** ($20)
  - 50%: You win! Prize money. _(+$120)_
  - 50%: You lose, publicly. _(damage −5% for 1 fight(s))_
- **Just watch**
  - 100%: You learn a little. _(xp {"amount":30,"target":"all"})_

## EVT-013 — Founders’ Dispute

*Startup · once per run*

- **Mediate (HR)** — needs HR
  - 90%: Peace restored, lessons learned. _(xp {"amount":60,"target":"all"})_
  - 10%: An uneasy truce. No harm done.
- **Pick a side**
  - 60%: The winner is grateful. _(damage +6% for 2 fight(s))_
  - 40%: The loser is not. _(strike {"target":"random"})_
- **Let them fight it out**
  - 50%: It blows over.
  - 50%: It escalates. Everyone's distracted next fight. _(attackSpeed −8% for 1 fight(s))_

## EVT-014 — Free Trial

*Startup · once per run*

- **Accept the free trial**
  - 100%: Great software! The bill arrives in three floors. _(cooldown +15% for 2 fight(s); in 3 floors: −$45)_
- **Decline**
  - 100%: No commitments.

## EVT-015 — First Hire

*Startup · once per run*

- **Interview the walk-in candidate**
  - 100%: They're available to hire. _(candidate)_
- **No vacancies**
  - 100%: They leave a resume. You recycle it.

## EVT-016 — Broken Desk

*Startup · repeatable*

- **Buy a sturdy desk** ($40)
  - 100%: New desk acquired. _(asset {"rarity":"common"})_
- **Duct tape it**
  - 60%: Holds fine.
  - 40%: Collapses mid-meeting. Someone is bruised. _(HP −15% (random))_

## EVT-017 — Crowdfunding

*Startup · once per run*

- **Launch the crowdfunding campaign**
  - 60%: Backers love it! _(+$90; in 5 floors: −$40)_
  - 40%: Crickets.
- **Skip it**
  - 100%: Nothing ventured.

## EVT-018 — Investor Email

*Startup · once per run*

- **Take the investor's money (loan)**
  - 100%: Funds received under explicit terms. _(loanOffer)_
- **Refuse**
  - 100%: You stay independent.

## EVT-019 — Intern Orientation

*Startup · once per run*

- **Recruit a developed intern**
  - 100%: A promising intern is available. _(candidate)_
- **Run orientation training** ($15)
  - 100%: Everyone learns something. _(xp {"amount":50,"target":"all"})_

## EVT-020 — Startup Expo

*Startup · once per run*

- **Visit the recruiting booth**
  - 100%: A candidate is interested. _(candidate)_
- **Visit the vendor hall** ($35)
  - 100%: A vendor offers a deal. _(gear {"rarity":"uncommon"})_

## EVT-021 — Cubicle Renovation

*Commercial · once per run*

- **Install bulletproof cubicle walls** ($55)
  - 100%: Cubicle walls now rated for small-arms fire. HR calls it 'open-plan adjacent.' _(asset {"rarity":"any"})_
- **Keep the open-plan nightmare**
  - 100%: Everyone can still see everyone eat. Nothing changes.

## EVT-022 — Office Supply Sale

*Commercial · repeatable*

- **Buy discounted supplies** ($30)
  - 100%: A useful find. _(gear {"rarity":"any"})_
- **Pass**
  - 100%: Maybe next time.

## EVT-023 — Security Incident

*Commercial · repeatable*

- **Hire temporary guards** ($25)
  - 100%: Handled quietly.
- **Accept the risk**
  - 65%: Nothing comes of it.
  - 35%: Someone gets blamed. _(strike {"target":"random"})_

## EVT-024 — Maintenance Visit

*Commercial · repeatable*

- **Let the maintenance guy 'take a look'** ($30)
  - 80%: He tightened something. It's better now. Nobody knows what. _(upgradeGear)_
  - 20%: He took it apart and left for lunch. Forever.
- **Decline politely**
  - 100%: He shrugs and wanders toward the boiler room, whistling.

## EVT-025 — Promotion Rumor

*Commercial · once per run*

- **Fund the 'future leaders' course** ($35)
  - 100%: Someone now says 'circle back' unironically. They're also better at their job. _(xp {"amount":150,"target":"random"})_
- **Let the rumor die**
  - 70%: It dies quietly, like a fern in a windowless office.
  - 30%: Someone sulks into the next meeting. _(damage −5% for 1 fight(s))_

## EVT-026 — Department Transfer Request

*Commercial · once per run*

- **Approve a 'growth opportunity' instead** ($25)
  - 100%: No transfer, but a new perspective. One bad habit gets replaced. _(replaceNegativeTrait {"target":"random"})_
- **Deny the request**
  - 75%: Request denied. Productivity unaffected.
  - 25%: They update their LinkedIn headline to 'Open to Work.' _(damage −4% for 1 fight(s))_

## EVT-027 — Coffee Machine Upgrade

*Commercial · once per run*

- **Install the industrial espresso machine** ($60)
  - 100%: It hisses like a dragon. Output is up. Sleep is down. _(asset {"rarity":"any"}; attackSpeed +8% for 1 fight(s))_
- **Keep the drip machine from 1998**
  - 100%: It still tastes like burnt pennies. Tradition preserved.

## EVT-028 — Parking Dispute

*Commercial · repeatable*

- **Send it to HR mediation** — needs HR
  - 90%: HR assigns parking by seniority and vibes. Peace returns. _(xp {"amount":30,"target":"all"})_
  - 10%: HR assigns parking to themselves. Everyone's mad, but quietly.
- **Pay for a second parking lot** ($20)
  - 100%: Problem solved with money, the corporate way.
- **Let them fight for the spot**
  - 60%: Someone wins. Someone keys a car. Nobody saw anything.
  - 40%: Side mirrors were harmed. A write-up follows. _(strike {"target":"random"})_

## EVT-029 — Recruitment Fair

*Commercial · repeatable*

- **Take a candidate from the job fair**
  - 100%: A candidate is available. _(candidate)_
- **Not hiring**
  - 100%: Free pens, at least.

## EVT-030 — Union Discussion

*Commercial · once per run*

- **Offer a wellness stipend** ($40)
  - 100%: Gym memberships for everyone. Nobody goes, but morale is up. _(HP +15% (all); damageTaken −5% for 1 fight(s))_
- **Change the subject to pizza**
  - 60%: The pizza works. For now.
  - 40%: The pizza does not work. Someone files a grievance. _(strike {"target":"random"})_

## EVT-031 — Angry Caller

*Customer Service · repeatable*

- **Have Marketing spin it** — needs MARKETING
  - 85%: The caller hangs up convinced it was their fault. Masterful. _(+$15)_
  - 15%: The caller records it. It goes semi-viral. _(damage −4% for 1 fight(s))_
- **Offer a goodwill refund** ($15)
  - 100%: They take the money and still leave a two-star review.
- **Put them on hold forever**
  - 50%: They give up. Hold music wins again.
  - 50%: They call back. And back. Someone snaps. _(strike {"target":"random"})_

## EVT-032 — Complaint Spike

*Customer Service · repeatable*

- **Pay for overtime support** ($30)
  - 100%: The queue is cleared by caffeine and despair.
- **Ride it out**
  - 55%: The spike passes. Nobody cried. Officially.
  - 45%: The team is fried for the next meeting. _(HP −12% (all); attackSpeed −6% for 1 fight(s))_

## EVT-033 — Service Award

*Customer Service · once per run*

- **Celebrate with a training day**
  - 100%: The plaque is laminated. The lessons are real. _(xp {"amount":100,"target":"all"})_
- **Cash the award voucher**
  - 100%: It's a gift card. To a store that closed. You sell it anyway. _(+$45)_

## EVT-034 — Escalation Training

*Customer Service · once per run*

- **Book escalation training** ($30)
  - 80%: Someone learns to say 'I understand your frustration' and mean it. _(replaceNegativeTrait {"target":"random"})_
  - 20%: The trainer quits halfway. You still pay.
- **Skip it**
  - 100%: Escalations remain an extreme sport.

## EVT-035 — Viral Complaint

*Customer Service · once per run*

- **Marketing drops a meme apology** — needs MARKETING
  - 80%: The meme apology outperforms the complaint. You're trending — positively. _(+$30; damage +6% for 1 fight(s))_
  - 20%: The meme lands badly. Nobody laughs, but nobody remembers either.
- **Pay a crisis PR firm** ($45)
  - 100%: They fix it with a press release and a tasteful font.
- **Pretend you didn't see it**
  - 40%: The internet forgets. Miraculously.
  - 60%: The internet does not forget. Brand damage hits in two floors. _(in 2 floors: −$40)_

## EVT-036 — Broken Headsets

*Customer Service · repeatable*

- **Buy new headsets** ($25)
  - 100%: Crystal-clear audio. Now everyone hears the complaints perfectly. _(gear {"rarity":"common"})_
- **Duct tape the old ones**
  - 100%: Crackly, but functional. Like most of the staff.

## EVT-037 — Customer Survey

*Customer Service · once per run*

- **Invest in a 'customer happiness' program** ($40)
  - 100%: A smiling mascot appears in the lobby. It is unsettling. It works. _(asset {"rarity":"any"})_
- **Sell the survey data**
  - 100%: Ethically gray. Financially green. _(+$40)_

## EVT-038 — Schedule Mix-Up

*Customer Service · repeatable*

- **Fix the schedule** ($10)
  - 100%: Shifts realigned. Someone finally gets a lunch break. _(HP +8% (all))_
- **Let them sort it out**
  - 60%: They sort it out. Mostly by yelling.
  - 40%: Double-booked and exhausted. _(HP −10% (random))_

## EVT-039 — High-Value Client

*Customer Service · once per run*

- **Send your best closer** — needs SALES
  - 65%: Closed! Champagne for everyone (it's sparkling cider). _(+$110)_
  - 35%: The client 'needs to think about it.' Forever.
- **Pass — they seem high-maintenance**
  - 100%: They were. A competitor learns this the hard way.

## EVT-040 — Call Center Recruit

*Customer Service · once per run*

- **Interview the star of the call center**
  - 35%: Wait — it's a legend. A unique candidate wants in. _(candidate (chance of a unique))_
  - 65%: A solid candidate with phone-hardened nerves. _(candidate)_
- **Not hiring right now**
  - 100%: They leave a voicemail. You never listen to it.

## EVT-041 — Unexpected Tax Bill

*Financial · once per run*

- **Pay the tax bill**
  - 100%: Paid. The government thanks you with a form letter. _(−$45)_
- **Accounting disputes it** — needs ACCOUNTING
  - 65%: Accounting finds a loophole the size of a yacht. _(+$15)_
  - 35%: The IRS finds Accounting. Penalties apply. _(−$70)_
- **Defer payment (with interest)**
  - 100%: Deferred. The bill comes back with friends in three floors. _(in 3 floors: −$65)_

## EVT-042 — Budget Review

*Financial · once per run*

- **Approve a payroll expansion** ($60)
  - 100%: The budget committee blinks first. Payroll capacity +10%. _(capacity {"bp":1000})_
- **Take the leftover budget as cash**
  - 100%: Use it or lose it. You used it. _(+$40)_

## EVT-043 — Emergency Loan

*Financial · once per run*

- **Accept the emergency loan**
  - 100%: Funds received. Repayment is due on the stated floor. _(loanOffer)_
- **Decline**
  - 100%: No debt taken.

## EVT-044 — Investment Proposal

*Financial · once per run*

- **Invest in the 'can't-miss' opportunity** ($50)
  - 55%: It didn't miss. Returns land in two floors. _(in 2 floors: +$110)_
  - 45%: It missed. Spectacularly.
- **Keep the cash under the mattress**
  - 100%: Boring. Safe. Your accountant nods approvingly.

## EVT-045 — Vendor Negotiation

*Financial · repeatable*

- **Accounting negotiates** — needs ACCOUNTING
  - 85%: Accounting reads the contract back to them slowly. They fold. _(+$35)_
  - 15%: Stalemate. Nobody wins, everybody bills hours.
- **Sales negotiates** — needs SALES
  - 70%: Sales charms them into a discount and a fruit basket. _(+$30)_
  - 30%: Sales accidentally agrees to buy more. _(−$20)_
- **Pay full price**
  - 100%: Full price paid. The vendor sends a thank-you card. Smugly.

## EVT-046 — Payroll Audit

*Financial · once per run*

- **Pay the audit adjustment**
  - 100%: The auditors leave satisfied, which is terrifying. _(−$40)_
- **Contest the findings**
  - 50%: Clerical error on their end. You're clean. _(+$10)_
  - 50%: It was not a clerical error. Penalty plus a write-up. _(−$60; strike {"target":"random"})_

## EVT-047 — Insurance Renewal

*Financial · once per run*

- **Switch health plans (authorized replacement)**
  - 100%: New plan signed. Your old plan is gone — that's the deal. _(replacePlan)_
- **Keep your current plan**
  - 100%: Same plan, same copay, same paperwork.

## EVT-048 — Office Auction

*Financial · repeatable*

- **Bid on a mystery lot** ($40)
  - 100%: You won… something useful, actually. _(gear {"rarity":"uncommon"})_
- **Pass**
  - 100%: Someone else wins a framed photo of a CEO's boat.

## EVT-049 — Expense Fraud

*Financial · once per run*

- **Investigate quietly**
  - 60%: Found it: someone expensed a jet ski. Money recovered. _(+$50)_
  - 40%: The investigation upsets everyone. Someone gets written up anyway. _(strike {"target":"random"})_
- **Pay the settlement and move on**
  - 100%: Settled. The jet ski stays a mystery. _(−$30)_

## EVT-050 — Quarterly Bonus

*Financial · once per run*

- **Spend it on development**
  - 100%: Bonus spent on 'growth.' Everyone grows. Slightly. _(xp {"amount":120,"target":"all"})_
- **Keep it as company funds**
  - 100%: The bonus is now 'reinvested in the business.' The staff noticed. _(+$60)_

## EVT-051 — Corporate Merger

*Headquarters · once per run*

- **Absorb their best employee**
  - 30%: A legend from the acquired company joins you. _(candidate (chance of a unique))_
  - 70%: A seasoned employee joins the merger fallout. _(candidate)_
- **Take their office furniture instead**
  - 100%: You get their best asset. They get your printer. _(asset {"rarity":"any"})_

## EVT-052 — Board Visit

*Headquarters · once per run*

- **Prepare a flawless presentation** ($35)
  - 100%: The board is impressed. Your team feels unstoppable. _(damage +8% for 2 fight(s))_
- **Wing it**
  - 50%: Nobody noticed. The board was on their phones.
  - 50%: The board noticed. Someone takes the blame. _(strike {"target":"random"})_

## EVT-053 — Policy Review

*Headquarters · once per run*

- **Replace a policy (authorized)**
  - 100%: One of your policies is swapped for a fresh compatible one. _(replacePolicy)_
- **Keep current policies**
  - 100%: The binder stays the same thickness.

## EVT-054 — Leadership Workshop

*Headquarters · repeatable*

- **Send someone to leadership camp** ($25)
  - 100%: They came back with a lanyard and real confidence. _(xp {"amount":140,"target":"random"})_
- **Conserve funds**
  - 100%: Leadership remains self-taught.

## EVT-055 — Safety Inspection

*Headquarters · repeatable*

- **Buy proper safety equipment** ($45)
  - 100%: Hard hats for everyone. Even accounting. _(asset {"rarity":"any"})_
- **Accept the penalty risk**
  - 50%: The inspector forgot his clipboard. Lucky.
  - 50%: Violation fine incoming in one floor. _(in 1 floors: −$45)_

## EVT-056 — Department Rivalry

*Headquarters · once per run*

- **Mediate (HR)** — needs HR
  - 90%: Both departments agree to hate a third department instead. _(xp {"amount":60,"target":"all"})_
  - 10%: Truce, barely.
- **Pick a winning department**
  - 100%: The winners are pumped; the losers are not. _(damage +10% for 1 fight(s); strike {"target":"random"})_
- **Let them compete**
  - 60%: Healthy competition! Productivity up. _(attackSpeed +5% for 1 fight(s))_
  - 40%: Unhealthy competition. Someone sabotaged the printer. _(HP −8% (all))_

## EVT-057 — Employee Referral

*Headquarters · repeatable*

- **Meet the referral**
  - 100%: Your employee's cousin interviews. Surprisingly good. _(candidate)_
- **Decline**
  - 100%: The cousin goes to a competitor. Thanksgiving will be awkward.

## EVT-058 — Corporate Retreat

*Headquarters · once per run*

- **Book a recovery retreat** ($60)
  - 100%: Trust falls, a sauna and a buffet. Everyone recovers. _(HP +30% (all); removeStrike {"target":"mostStrikes"})_
- **Pass**
  - 100%: The retreat budget becomes a pizza Friday.

## EVT-059 — Recognition Ceremony

*Headquarters · once per run*

- **Fund an award with real training** ($30)
  - 100%: The winner gets better and won't shut up about it. _(xp {"amount":160,"target":"random"}; replaceNegativeTrait {"target":"random"})_
- **Make the award a gift card**
  - 100%: $25 to a sandwich chain. Morale: stable. _(+$20)_

## EVT-060 — Procurement Deal

*Headquarters · repeatable*

- **Buy from the procurement catalog** ($45)
  - 100%: A respectable item arrives in only six weeks (instantly). _(gear {"rarity":"uncommon"})_
- **Pass**
  - 100%: The catalog goes back in the drawer with the others.

## EVT-061 — Prototype Demo

*R&D · once per run*

- **Buy the experimental prototype** ($70)
  - 70%: It works! Powerful and mostly stable. _(gear {"rarity":"rare"})_
  - 30%: It works… and briefly zaps whoever holds it. _(gear {"rarity":"rare"}; HP −15% (random))_
- **Refuse — you've seen this movie**
  - 100%: The prototype later explodes in someone else's office.

## EVT-062 — Lab Accident

*R&D · repeatable*

- **Pay for proper treatment** ($20)
  - 100%: Treated, bandaged, back at work by lunch. _(HP +15% (mostInjured))_
- **Walk it off**
  - 60%: It's fine. It's probably fine.
  - 40%: It was not fine. _(HP −20% (random))_

## EVT-063 — Testing Request

*R&D · once per run*

- **Volunteer for a combat trial (elite fight)**
  - 100%: A test squad wants to field-test on you. Win for premium rewards; losing ends the run. _(eliteOffer)_
- **Pass**
  - 100%: The lab finds other volunteers. And more waivers.

## EVT-064 — Alien Delivery

*R&D · once per run*

- **Sign for the package** ($40)
  - 70%: It's glowing. It's yours now. _(gear {"rarity":"rare"})_
  - 30%: It's a very confused houseplant from space. Morale +1. _(xp {"amount":40,"target":"all"})_
- **Refuse delivery**
  - 100%: The courier shrugs and floats away.

## EVT-065 — Research Grant

*R&D · once per run*

- **Take the grant money**
  - 100%: Grant secured. Paperwork: 140 pages. _(+$80)_
- **Take the lab equipment instead**
  - 100%: A shiny lab asset, no strings attached (some strings). _(asset {"rarity":"any"})_

## EVT-066 — Software Patch

*R&D · once per run*

- **Install the patch** ($25)
  - 85%: Everything runs faster. Suspiciously faster. _(cooldown +20% for 2 fight(s); upgradeGear)_
  - 15%: The patch bricks the coffee machine. Morale tanks. _(attackSpeed −8% for 1 fight(s))_
- **Never install updates**
  - 100%: Version 1.0 forever. Bold.

## EVT-067 — Equipment Recall

*R&D · once per run*

- **Return a recalled item for store credit**
  - 100%: The manufacturer refunds you generously to avoid lawsuits. _(+$50)_
- **Keep using it**
  - 70%: It's fine. Recalls are just suggestions.
  - 30%: It was recalled for a reason. _(HP −15% (random))_

## EVT-068 — Safety Experiment

*R&D · once per run*

- **Run the bold experiment**
  - 50%: Breakthrough! The whole team is supercharged. _(damage +15% for 2 fight(s))_
  - 50%: Eyebrows lost. Dignity lost. _(HP −15% (all))_
- **Run the safe control experiment**
  - 100%: Nothing interesting happens. Science. _(xp {"amount":40,"target":"all"})_

## EVT-069 — Robotics Fair

*R&D · once per run*

- **Recruit at the robotics fair**
  - 100%: An IT prodigy hands you a resume (on a USB stick). _(candidate)_
- **Buy a gadget** ($40)
  - 100%: It beeps. It's useful. _(gear {"rarity":"uncommon"})_

## EVT-070 — Cooling Failure

*R&D · repeatable*

- **Pay for emergency cooling** ($25)
  - 100%: The servers stop screaming.
- **Work in the heat**
  - 100%: It's 95 degrees in here. Everyone is sluggish next fight. _(attackSpeed −10% for 1 fight(s))_

## EVT-071 — Contract Negotiation

*Legal · once per run*

- **Accept the favorable-looking terms**
  - 65%: The terms were actually favorable. Cash now. _(+$70)_
  - 35%: Page 47 had a surprise. It costs you in three floors. _(+$70; in 3 floors: −$100)_
- **Decline the contract**
  - 100%: Nothing signed. Nothing gained. Nothing lost.

## EVT-072 — Lawsuit Threat

*Legal · once per run*

- **Settle out of court**
  - 100%: Settled. The NDA is longer than the lawsuit. _(−$50)_
- **Contest it in court**
  - 55%: Case dismissed! Legal fees reimbursed. _(+$20)_
  - 45%: You lose. Damages plus a scapegoat. _(−$90; strike {"target":"random"})_

## EVT-073 — Compliance Training

*Legal · repeatable*

- **Book compliance training** ($30)
  - 100%: Everyone learns what not to put in writing. _(removeStrike {"target":"mostStrikes"}; xp {"amount":30,"target":"all"})_
- **Skip it**
  - 100%: Compliance remains vibes-based.

## EVT-074 — Policy Loophole

*Legal · once per run*

- **Use the loophole (authorized policy swap)**
  - 100%: Legal found a way to swap a policy. Technically allowed. _(replacePolicy)_
- **Keep your current policies**
  - 100%: The loophole is noted for later. It is never used.

## EVT-075 — Confidentiality Dispute

*Legal · once per run*

- **HR handles it discreetly** — needs HR
  - 90%: Resolved with a strongly worded memo. _(xp {"amount":40,"target":"all"})_
  - 10%: The memo leaked. Of course it did.
- **Pay the confidentiality fee** ($35)
  - 100%: Money changes hands. Lips stay sealed.
- **Ignore it**
  - 50%: It blows over.
  - 50%: It does not blow over. _(strike {"target":"random"})_

## EVT-076 — Employment Hearing

*Legal · once per run*

- **Pay for representation** ($40)
  - 100%: The hearing goes your way. One strike is expunged. _(removeStrike {"target":"mostStrikes"})_
- **Accept the outcome**
  - 60%: The hearing is postponed indefinitely.
  - 40%: The hearing finds against you. _(strike {"target":"random"})_

## EVT-077 — Legal Retainer

*Legal · once per run*

- **Put a lawyer on retainer (new policy)** ($65)
  - 100%: A lawyer now answers your calls. Mostly to bill you. _(policy)_
- **Pass**
  - 100%: You'll call one when you need one. Famous last words.

## EVT-078 — Fine Print

*Legal · once per run*

- **Accept the loan (terms disclosed)**
  - 100%: Funds received. Repayment is due on the stated floor. Default means bankruptcy. _(loanOffer)_
- **Reject the fine print**
  - 100%: You read it all. You said no. Legend.

## EVT-079 — Vendor Dispute

*Legal · repeatable*

- **Demand the refund**
  - 70%: Refund granted with a passive-aggressive email. _(+$35)_
  - 30%: Refund denied. You keep the faulty goods.
- **Keep the original deal**
  - 100%: A deal's a deal.

## EVT-080 — Whistleblower

*Legal · once per run*

- **Investigate the tip**
  - 55%: You find the embezzler and recover funds. _(+$60)_
  - 45%: The investigation turns messy. Someone innocent gets written up. _(strike {"target":"random"})_
- **Thank them and do nothing**
  - 100%: The whistle stops blowing.

## EVT-081 — Executive Lunch

*Executive · once per run*

- **Pick up the check for a power lunch** ($45)
  - 40%: Over oysters, a legend agrees to join you. _(candidate (chance of a unique))_
  - 60%: A well-connected candidate is interested. _(candidate)_
- **Eat at your desk**
  - 100%: Sad desk salad. Networking: zero.

## EVT-082 — Leadership Crisis

*Executive · once per run*

- **Adopt a crisis policy**
  - 100%: A new policy steadies the ship. _(policy)_
- **Buy a crisis asset**
  - 100%: A shiny asset for a shiny crisis. _(asset {"rarity":"any"})_
- **Take the emergency budget**
  - 100%: You keep the cash. The crisis resolves itself (this time). _(+$70)_

## EVT-083 — Luxury Purchase

*Executive · repeatable*

- **Buy the extremely expensive item** ($110)
  - 100%: It's gold-plated. It's also very good. _(gear {"rarity":"rare"})_
- **Pass**
  - 100%: You admire it through the glass like a peasant.

## EVT-084 — Board Presentation

*Executive · once per run*

- **Marketing presents** — needs MARKETING
  - 65%: Standing ovation. The board approves a bonus. _(+$100)_
  - 35%: The slides had typos. The board is unimpressed.
- **Send a memo instead**
  - 100%: The memo is filed under 'later.'

## EVT-085 — Director’s Recommendation

*Executive · once per run*

- **Hire the recommended candidate**
  - 100%: A developed candidate with glowing references. _(candidate)_
- **Decline the recommendation**
  - 100%: The director is mildly offended.

## EVT-086 — Cost-Cutting Memo

*Executive · once per run*

- **Implement the cost-cutting memo**
  - 100%: Cheaper toilet paper, smaller cups. Cash now; morale later. _(+$80; damage −6% for 2 fight(s))_
- **Refuse**
  - 100%: The memo is shredded. Ceremonially.

## EVT-087 — Private Consultant

*Executive · once per run*

- **Restructure management (refund all skills)**
  - 100%: Every skill is unlearned and the MP refunded. Rebuild as you like. _(refundSkills)_
- **Keep your current structure**
  - 100%: The consultant leaves a $900 invoice. You don't pay it.

## EVT-088 — Executive Health Review

*Executive · once per run*

- **Upgrade the executive health plan (authorized replacement)**
  - 100%: New primary plan signed. The old one is gone. _(replacePlan)_
- **Retain the current plan**
  - 100%: Same plan. Same deductible.

## EVT-089 — Golden Opportunity

*Executive · once per run*

- **Take the rare item**
  - 100%: A rare piece of equipment, gift-wrapped. _(gear {"rarity":"rare"})_
- **Take the cash**
  - 100%: Cash is king. _(+$90)_

## EVT-090 — Hostile Memo

*Executive · repeatable*

- **Pay for damage control** ($35)
  - 100%: The memo is retracted. Mostly.
- **Accept the conflict**
  - 55%: People grumble but get over it.
  - 45%: The memo starts a feud. _(strike {"target":"random"}; HP −8% (all))_

## EVT-091 — VIP Invitation

*Penthouse / Boardroom · once per run*

- **Accept the VIP invitation (elite fight)**
  - 100%: A dangerous elite opponent awaits. Lose and the run ends. _(eliteOffer)_
- **Politely decline**
  - 100%: Safe and boring.

## EVT-092 — Luxury Auction

*Penthouse / Boardroom · repeatable*

- **Bid on the rare lot** ($95)
  - 100%: Sold, to the company with the most audacity. _(gear {"rarity":"rare"})_
- **Pass**
  - 100%: A billionaire buys it to put in a vault.

## EVT-093 — Boardroom Leak

*Penthouse / Boardroom · once per run*

- **Plug the leak**
  - 60%: Found the leaker. Information is power. _(damage +10% for 2 fight(s))_
  - 40%: The leak was you. Embarrassing. _(−$40)_
- **Ignore the leak**
  - 100%: Leaks are just aggressive transparency.

## EVT-094 — Final Contract

*Penthouse / Boardroom · once per run*

- **Sign the final contract**
  - 100%: Big money now; a big bill in three floors. _(+$150; in 3 floors: −$120)_
- **Decline**
  - 100%: You walk away from the table. Coolly.

## EVT-095 — Shareholder Pressure

*Penthouse / Boardroom · once per run*

- **Promise growth: expand payroll capacity** ($80)
  - 100%: Shareholders calm down. Payroll capacity +15%, at a cost. _(capacity {"bp":1500})_
- **Cut costs: take cash, lose morale**
  - 100%: The stock pops. The staff deflates. _(+$80; attackSpeed −7% for 2 fight(s))_
- **Refuse to engage**
  - 100%: Shareholders send angry emails. You archive them.

## EVT-096 — Chairman’s Dinner

*Penthouse / Boardroom · once per run*

- **Network at the chairman's table**
  - 45%: A legend at the table wants in. _(candidate (chance of a unique))_
  - 55%: A strong candidate gives you their card. _(candidate)_
- **Toast your team instead**
  - 100%: The chairman is moved. Everyone recovers and feels appreciated. _(HP +20% (all); xp {"amount":60,"target":"all"})_

## EVT-097 — Executive Exit

*Penthouse / Boardroom · once per run*

- **Offer your highest earner a golden handshake**
  - 100%: They take the deal and leave with half severance and a smile. Their gear stays. _(dismissTopSalary {"severanceBp":5000})_
- **Keep everyone**
  - 100%: Nobody leaves. Payroll remains heroic.

## EVT-098 — Last-Minute Funding

*Penthouse / Boardroom · once per run*

- **Accept last-minute funding (loan)**
  - 100%: Funds received. Repayment is due on the stated floor. Default means bankruptcy. _(loanOffer)_
- **Decline**
  - 100%: You finish on your own money.

## EVT-099 — Corporate Legacy

*Penthouse / Boardroom · once per run*

- **Invest in your people's legacy** ($40)
  - 100%: Everyone grows. The portrait wall gets a new frame. _(xp {"amount":150,"target":"all"})_
- **Commission a company portrait**
  - 100%: The portrait is magnificent. It changes nothing. It is perfect. _(mp {"amount":1})_

## EVT-100 — Final Performance Review

*Penthouse / Boardroom · once per run*

- **Prepare for the final review** ($60)
  - 100%: Rested, rehearsed, ready. _(HP +25% (all); damage +10% for 1 fight(s))_
- **Wing the final review**
  - 100%: Confidence is a strategy.

