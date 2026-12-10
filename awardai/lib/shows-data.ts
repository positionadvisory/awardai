/**
 * shows-data.ts — Shortlist Master Shows Database
 * =============================================================================
 * All award show deadlines, win rates, and entry fees.
 *
 * ⚠️  ACCURACY RULES:
 *     1. Never change a `confidence` value to 'verified' without checking the
 *        official show website yourself. Dates change every year.
 *     2. `lastVerified` must be the ISO date you personally confirmed the data.
 *     3. The agent Full Prep mode will ONLY operate on shows where
 *        confidence === 'verified' AND the deadline is in the future.
 *        All other shows require manual operation via the standard UI.
 *
 * Last verified pass: 14 June 2026 (Ben Royalcondit) — SABRE Awards EMEA + North America added
 * =============================================================================
 */

// ── Types ──────────────────────────────────────────────────────────────────────

export type ShowConfidence = 'verified' | 'partial' | 'needs_check'

/**
 * WHICH RULE an eligibility window expresses. Added 7 Aug 2026: the window used
 * to be implicitly first-publication-only, so storing any other kind of window in
 * it would have made the planner confidently call eligible work INELIGIBLE, which
 * is strictly worse than "not checked". Only FIRST_PUBLICATION is evaluable
 * against the single first-aired date the planner collects; every other rule needs
 * data we do not hold, and the engine refuses to render a verdict for those (see
 * resolveEligibility in lib/planner-v3-engine.ts).
 *
 *  FIRST_PUBLICATION  the work must have FIRST run/published inside the window.
 *                     Evaluable against a first-aired date.
 *  RAN_DURING         the work must have run AT ANY POINT inside the window. A
 *                     campaign that first aired before window.start can still
 *                     qualify, so a first-aired comparison would wrongly reject it.
 *  RESULTS_PERIOD     the RESULTS/effectiveness must fall inside the window
 *                     (Effie-class). Unrelated to when the work first ran.
 *  PERFORMANCE_YEAR   an agency-performance year (AOY-class). There is no campaign
 *                     date at all; see the not_applicable path in the engine.
 *  UNCLASSIFIED       we hold dates but the show's own wording does not state
 *                     which rule they express. NEVER infer one: leave it here and
 *                     the engine reports "cannot be checked" rather than guessing.
 */
export type EligibilityRule =
  | 'FIRST_PUBLICATION'
  | 'RAN_DURING'
  | 'RESULTS_PERIOD'
  | 'PERFORMANCE_YEAR'
  | 'UNCLASSIFIED'

/**
 * Official entry-eligibility window: the earliest and latest dates bounding the
 * work that qualifies for the 2026 cycle, per the show's own entry rules.
 * DISTINCT from the entry DEADLINE (finalDate): the deadline is when entries
 * close; this window bounds the WORK.
 * Populate ONLY from a one-click primary source (the show's rules / entry kit).
 * Absent = NO eligibility claim for that show (never guessed).
 *
 * `rule` is REQUIRED on purpose. It is the whole guard: a new window row cannot be
 * added without stating what kind of window it is, so the compiler blocks the
 * failure mode this field exists to prevent. If the source does not say, the
 * answer is 'UNCLASSIFIED', not the most likely-looking value.
 */
export type EligibilityWindow = {
  start: string   // ISO date: earliest qualifying date under `rule`
  end: string     // ISO date: latest qualifying date under `rule`
  rule: EligibilityRule  // REQUIRED. Which rule start/end express. See EligibilityRule.
  source: string  // primary source + date checked (quote the rule wording verbatim)
}

export type ShowDeadline = {
  show: string
  region: 'Global' | 'APAC' | 'MENA' | 'China' | 'Europe' | 'Australia' | 'North America'
  finalDate: string       // ISO date string: submission deadline (hard cutoff). Empty string = unknown.
  juryDate: string        // ISO date string: jury convenes / results begin
  ceremonyDate: string    // ISO date string: awards ceremony / winners announced
  earlyBird: string       // Human-readable e.g. "Jan 2026"
  standard: string
  final: string
  ceremony: string
  note: string            // Practical notes for the entry team
  confidence: ShowConfidence  // Agent gate: only 'verified' shows proceed in Full Prep
  lastVerified: string    // ISO date this row was last confirmed against official source
  /** Optional. Official entry-eligibility window, whose rule type it carries with it (see EligibilityWindow). Absent = no claim. */
  eligibilityWindow?: EligibilityWindow
}

export type EntryFeeData = {
  base: number
  range: string
  note: string
}

/**
 * 29 Aug 2026: 'unknown' and 'no_published_close' added.
 *
 * getDeadlineUrgency used to return 'ok' with a null date and an empty message
 * for THREE different situations: a show with plenty of time, a show this file
 * has never heard of, and a show whose entry close is genuinely not published.
 * Rendering the last two as 'ok' is an unearned assurance -- "no data" painted
 * identically to "plenty of time" -- and it is the same defect the planner's
 * eligibility roll-up learned twice. Splitting them lets a caller tell the
 * difference; 'ok' now means only what it says.
 */
export type UrgencyLevel =
  | 'critical'
  | 'tight'
  | 'prepare'
  | 'ok'
  | 'past'
  | 'unknown'             // no row in DEADLINES_2026 for this show name
  | 'no_published_close'  // row exists; the show publishes no entry deadline
  | 'last_cycle'          // row exists; finalDate is more than LAST_CYCLE_GRACE_DAYS in the past and no next-cycle dates are published; customers may prepare against last cycle's categories and judging notes

export type DeadlineUrgency = {
  level: UrgencyLevel
  daysLeft: number | null
  deadlineDate: string | null
  message: string
}

export type PrepPhase = {
  label: string
  dStart: number  // Days before deadline (negative)
  dEnd: number    // Days before deadline (negative, 0 = deadline day)
}

// A past finalDate does not lock a show. See getDeadlineUrgency 'last_cycle' and the DEADLINES_2026 header note.

// ── Urgency thresholds ────────────────────────────────────────────────────────

export const URGENCY_THRESHOLDS = {
  CRITICAL: 14,
  TIGHT: 35,
  PREPARE: 56,
} as const

/**
 * Ben's decision, 14 Sep 2026: how many days after a published entry deadline
 * closes before the show flips from 'past' (deadline passed, this cycle is
 * still what customers were targeting) to 'last_cycle' (next cycle not yet
 * published; customers may prepare against last cycle's categories and
 * judging notes). Changing this one number moves the boundary for every show.
 */
export const LAST_CYCLE_GRACE_DAYS = 30

// ── PREP_PHASES ───────────────────────────────────────────────────────────────

export const PREP_PHASES: PrepPhase[] = [
  { label: 'Shortlisting', dStart: -56, dEnd: -42 },
  { label: 'Selection',    dStart: -42, dEnd: -35 },
  { label: 'Writing',      dStart: -35, dEnd: -21 },
  { label: 'Production',   dStart: -21, dEnd: -7  },
  { label: 'Polish',       dStart: -7,  dEnd: 0   },
]

// ── DEADLINES_2026 ────────────────────────────────────────────────────────────
//
// confidence values:
//   'verified'    — Ben confirmed against official source; safe for all agent actions
//   'partial'     — data exists and is likely correct but ceremony/fee details incomplete;
//                   agent will pause and ask user to operate manually
//   'needs_check' — no reliable 2026 data found, show structure changed, or cycle already
//                   closed; agent will pause and ask user to operate manually
//
// A row whose finalDate (published entry deadline) is in the past is not stale
// data. It means: last cycle, next not yet published. Never delete or blank the
// row for that reason alone -- getDeadlineUrgency reads daysLeft against
// LAST_CYCLE_GRACE_DAYS and returns 'last_cycle' once the grace window has
// passed, and customers may prepare against last cycle's categories and
// judging notes until the organizer publishes the next cycle's dates. When
// they do, a session replaces finalDate (published entry deadline), juryDate
// (shortlist), and ceremonyDate (ceremony) -- and any fee-tier boundary or
// eligibility window dates carried in earlyBird/standard/final/note or
// eligibilityWindow -- with the new cycle's own dates, keeps one sentence of
// prior-cycle history in `note`, and stamps `lastVerified`. Name the field on
// every date: published entry deadline, fee-tier boundary, eligibility window,
// shortlist, and ceremony are different fields and do not share a date.

export const DEADLINES_2026: ShowDeadline[] = [

  // ── FULLY VERIFIED ──────────────────────────────────────────────────────────

  {
    show: 'Cannes Lions', region: 'Global',
    finalDate: '2027-04-08', juryDate: '', ceremonyDate: '2027-06-21',
    earlyBird: '4 Mar 2027 (fee-tier boundary: first late fee applies after this date)', standard: '18 Mar 2027 and 1 Apr 2027 (second and third late-fee boundaries)', final: '8 Apr 2027 (Deadline, the published entry deadline)', ceremony: '21-25 Jun 2027 (Festival and Awards Ceremonies)',
    note: '2027 cycle, canneslions.com/awards/awards-support/dates-and-fees, checked 17 Nov 2026: entries open 14 Jan 2027; first late fee after 4 Mar, second after 18 Mar, third after 1 Apr 2027 (fee-tier boundaries); Deadline 8 Apr 2027 (finalDate); Festival and Awards Ceremonies 21-25 Jun 2027 (ceremonyDate holds the first day). Shortlist dates for 2027 are not on the page, so juryDate is blank. Eligibility period 1 Feb 2026 to 8 Apr 2027 (rule type not stated; not set as eligibilityWindow because its end equals the entry deadline, which the deadline fixture rejects as a likely copy). Refund on withdrawal on or before 4 Mar 2027, minus EUR 280. Fees per entry by Lion and tier, EUR 705 (Audio & Radio, until 4 Mar) to EUR 2,895 (Titanium, after 1 Apr); ENTRY_FEES not changed this pass. Prior (2026) cycle: deadline 9 Apr 2026, festival 22-26 Jun 2026. Prior note follows. EUR pricing: Early Bird €690/€1,150 (single/campaign), Standard €1,100/€1,830, Late €1,695/€2,825. Late-fee tiers after 5 Mar, 19 Mar, 2 Apr; final 9 Apr. AI/source disclosure and CEO/CMO sign-off are official entry requirements. NEW for 2026: "proof of impact" required -- any stats/results claimed in an entry must be backed by verifiable third-party evidence (analytics, press coverage, certified measurement, client confirmation), part of the Global Integrity Standards introduced after the 2025 DM9 Grand Prix revocation (AI-doctored proof footage, 3 campaigns/12 awards pulled). Entries reportedly fell ~25% in 2026 under the tightened rules. Festival runs 22–26 Jun 2026. 2027 festival dates confirmed 21-25 Jun 2027; entry-open date not yet announced (site offers "register your interest" only, checked 8 Jul 2026).',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'D&AD', region: 'Global',
    finalDate: '2027-04-14', juryDate: '2027-05-26', ceremonyDate: '2027-06-28',
    earlyBird: '16 Dec 2026 (30% deadline, finalise submission; payment 9 Dec 2026)', standard: '17 Feb 2027 (20% deadline, finalise; payment 10 Feb); 17 Mar 2027 (10% deadline, finalise; payment 10 Mar)', final: '14 Apr 2027 (Final deadline, finalise submission; payment 7 Apr 2027; physical shipment 21 Apr 2027)', ceremony: '28 Jun 2027 (D&AD Awards Ceremony; Pencils announced the same day)',
    note: '2027 cycle, dandad.org/awards/d-ad-awards (Key dates), checked 17 Nov 2026: open for entry 4 Nov 2026. Each deadline has a payment date, a finalise-submission date and a physical shipment date: 30% deadline payment 9 Dec, finalise 16 Dec 2026, shipment 13 Jan 2027; 20% deadline 10 Feb / 17 Feb / 24 Feb 2027; 10% deadline 10 Mar / 17 Mar / 24 Mar 2027; Final deadline payment 7 Apr, finalise 14 Apr, shipment 21 Apr 2027. finalDate is the final finalise-submission date, the same field the 2026 row used. Shortlist announced 26 May 2027 (juryDate). Pencils announced and Awards Ceremony 28 Jun 2027; D&AD Alive festival 28-30 Jun 2027. The 30/20/10% labels are the organizer\'s own names for the tiers; the page does not say what the percentage refers to, so it is not interpreted here. Prior (2026) cycle: finalise 26 Mar 2026, ceremony 14 May 2026. Prior note follows. GBP fees: Design £25–£250, Advertising £290–£390, Crafts campaigns up to £980 (VAT excluded). Payment deadline 19 Mar; finalise-submission deadline 26 Mar; physical shipment due 8 Apr. Craft categories: execution judged before idea.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'One Show', region: 'Global',
    finalDate: '2027-03-05', juryDate: '2027-04-28', ceremonyDate: '2027-05-20',
    earlyBird: '11 Dec 2026 (Advance Deadline, fee-tier boundary)', standard: '22 Jan 2027 (Early Deadline); 12 Feb 2027 (Standard Deadline); both fee-tier boundaries', final: '5 Mar 2027 (Final Deadline, the published entry deadline); late entries with a late fee to 12 Mar 2027, 11:59pm PT', ceremony: '20 May 2027, New York City (The One Show Awards Ceremony, during Creative Week 17-21 May 2027)',
    note: 'Updated from oneshow.org/dates/, checked 17 Nov 2026, which now carries the 2027 schedule. The tiers are renamed against the 7 Oct read of the homepage: Advance 11 Dec 2026, Early 22 Jan 2027, Standard 12 Feb 2027, Final 5 Mar 2027 (same dates). A late fee applies after the Final Deadline and no submissions are accepted after 11:59pm PT Fri 12 Mar 2027. Judging: Round 1 Jan-Mar 2027, Round 2 Mar 2027, discussion round Apr 2027. Finalists notified 27 Apr, announced 28 Apr 2027 (juryDate; organizer says subject to change). Ceremony Thu 20 May 2027, NYC, during Creative Week 17-21 May 2027. Fees not re-read this pass. Prior note follows. 2027 cycle (oneshow.org homepage, "Save the Dates: 2027 One Show"): open for entries 27 Oct 2026; Early Deadline 11 Dec 2026; Regular Deadline 22 Jan 2027; Extended Deadline 12 Feb 2027; Final Deadline 5 Mar 2027. Early, Regular and Extended are fee-tier boundaries; Final is the published entry deadline (finalDate). juryDate and ceremonyDate are blank: oneshow.org/dates/ still shows the 2026 schedule, so no 2027 finalist or ceremony date is published. Fees: oneshow.org/fees/ still shows the 2026 ladder ($400-$1,500 by discipline and deadline), so ENTRY_FEES carries 2026 pricing and 2027 fees are unpublished. Prior (2026) cycle for history: final deadline 20 Feb 2026, finalists announced 16 Apr, ceremony 15 May 2026 NYC. Source: oneshow.org homepage, read 7 Oct 2026.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'Clio Awards', region: 'Global',
    finalDate: '2027-02-19', juryDate: '2027-04-15', ceremonyDate: '',
    earlyBird: '23 Oct 2026 (Deadline 1 fee-tier boundary; Film single $675)', standard: '11 Dec 2026 (Deadline 2, $775); 15 Jan 2027 (Deadline 3, $900)', final: '19 Feb 2027 (final deadline, Deadline 4 tier, $950)', ceremony: 'May 2027, NYC (day not published)',
    note: '2027 cycle: call for entries 14 Sep 2026. Fee-tier boundaries (prices rise after each): Deadline 1 Fri 23 Oct 2026, Deadline 2 Fri 11 Dec 2026, Deadline 3 Fri 15 Jan 2027. Published entry deadline (final): Fri 19 Feb 2027, all deadlines 11:59pm EST; physical components must arrive by 19 Feb 2027. Shortlist 15 Apr 2027 (used as juryDate); Bronze/Silver/Gold 19 Apr 2027; Grand and Of The Year at the ceremony, May 2027 NYC, day not published (ceremonyDate left blank). Fees USD per entry, $525 to $1,400 single by medium and deadline; Film single $675/$775/$900/$950 across Deadlines 1-4; Student $50/$75 single/campaign; The Clios and Meta Next Generation AI Creative Award $5 to $20. New mediums for 2027: Creative Disruption (formerly Innovation), Creative Strategy, Culture & Influence, Use of Influencers. Prior (2026) cycle for history: final deadline 6 Feb 2026, shortlist 9 Apr, ceremony 12 May 2026 at Cipriani 25 Broadway, NYC. Source: clios.com/the-clio-awards/entry-information/ key-dates (modified 14 Sep 2026), entry-fees (modified 29 Sep 2026), whats-new and mediums, read 6 Oct 2026.',
    confidence: 'verified', lastVerified: '2026-10-06',
  },
  {
    show: 'Effie APAC', region: 'APAC',
    finalDate: '2027-03-15', juryDate: '', ceremonyDate: '',
    earlyBird: '18 Jan 2027 (1st entry application deadline, SGD 1,290; materials 29 Jan)', standard: '1 Feb (SGD 1,690), 15 Feb (SGD 2,090), 1 Mar 2027 (SGD 2,490): 2nd-4th application deadlines, materials 12 days later', final: '15 Mar 2027 (5th and last entry application deadline, SGD 2,890; material submission 26 Mar 2027)', ceremony: 'Sep 2027 (Awards Gala; day not published)',
    note: '2027 cycle, apaceffie.com/competition/competition-calendar, checked 17 Nov 2026: five deadlines, each an entry application deadline plus a later material submission deadline, all 2100 Singapore time. 1st 18 Jan / 29 Jan 2027 SGD 1,290; 2nd 1 Feb / 12 Feb SGD 1,690; 3rd 15 Feb / 26 Feb SGD 2,090; 4th 1 Mar / 12 Mar SGD 2,490; 5th 15 Mar / 26 Mar 2027 SGD 2,890. finalDate is the last application deadline, 15 Mar 2027; materials are due 26 Mar 2027. Round 1 judging Apr 2027, Round 2 May/Jun 2027, Awards Gala Sep 2027: month only, so juryDate and ceremonyDate are blank. 2027 Entry Kit due Dec 2026. Prior (2026) cycle: last deadline 9 Mar 2026, gala 25 Sep 2026, Singapore. Prior note follows. Last-chance deadline 9 Mar 2026. Round 1 judging Apr, Round 2 judging May. Awards Gala 25 Sep 2026, Singapore (corrected from 12 Sep; source: apaceffie.com calendar widget, checked 8 Jul 2026). Fees SGD 1,090–2,690. Most rigorous data requirements of any show — allow 4–6 weeks for entry writing. 2026 Heads of Jury named (Kenneth Lim, STB; Natalie Lockwood, NAB); full roster still rolling out.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'Festival of Media APAC', region: 'APAC',
    finalDate: '2027-01-29', juryDate: '2027-03-18', ceremonyDate: '2027-05-06',
    earlyBird: '4 Dec 2026, GBP 349 per entry per category', standard: '1 Jan 2027, GBP 389', final: '29 Jan 2027, GBP 440 (extended tier; the last published close)', ceremony: '6 May 2027',
    note: 'Asia-Pacific Media Campaign Awards (C Squared / Festival of Media). 2027 cycle: open for entries 6 Nov 2026; Early Deadline 4 Dec 2026 GBP 349; Standard Deadline 1 Jan 2027 GBP 389; Extended Deadline 29 Jan 2027 GBP 440 (all fees per entry per category, GBP); Shortlist Announcement 18 Mar 2027 (used as juryDate, the closest analog to a jury/results date this show publishes); Awards Ceremony 6 May 2027. Prior (2026) cycle for history: open 7 Nov 2025; early 5 Dec; standard 2 Jan; extended 30 Jan 2026; shortlist 19 Mar; ceremony 7 May 2026. Jury ~80-85% client-side brand marketers. Source: festivalofmedia.com/asia-pacific-media-awards/, \"Key Dates & Fees\" section, read 13 Sep 2026. The page\'s animated stat counters read \"0%\" and \"0 yrs\" in a text-only read, so those numbers are not quoted here.',
    confidence: 'verified', lastVerified: '2026-09-13',
  },
  {
    show: 'Campaign Asia Women Leading Change', region: 'APAC',
    finalDate: '2026-03-25', juryDate: '2026-04-27', ceremonyDate: '2026-05-19',
    earlyBird: 'Feb 2026', standard: 'Mar 2026', final: '25 Mar 2026', ceremony: '19 May 2026',
    note: 'Campaign Asia 2026 schedule: early 13 Feb, standard 12 Mar, final 25 Mar (6pm HKT). Shortlist 27 Apr, winners 19 May. Fees HKD 2,990/3,300/3,950 per entry by tier. Individual and company categories.',
    confidence: 'verified', lastVerified: '2026-04-26',
  },
  {
    show: 'MMA Smarties APAC', region: 'APAC',
    finalDate: '2026-07-21', juryDate: '2026-08-21', ceremonyDate: '2026-11-20',
    earlyBird: '25 May 2026', standard: '9 Jul 2026', final: '21 Jul 2026', ceremony: '20 Nov 2026 (JW Marriott Singapore South Beach)',
    note: 'APAC per-entry fees USD: member $365 / $405 / $480, non-member $410 / $450 / $525 (early bird 25 May / on-time 9 Jul / extended 21 Jul). Country programs cheaper (Vietnam/Indonesia/Philippines/Thailand/India ~$240–$350; Cambodia $140–$240). Volume discounts 5–20%. Online screening jury 1–21 Aug; gala 20 Nov, Singapore. APAC and Global cycles are distinct. Verified mmaglobal.com 23 Jun 2026.',
    confidence: 'verified', lastVerified: '2026-06-23',
  },
  {
    show: 'MMA Smarties Global', region: 'Global',
    finalDate: '2026-08-06', juryDate: '2026-09-01', ceremonyDate: '',
    earlyBird: '22 May 2026', standard: '23 Jul 2026', final: '6 Aug 2026', ceremony: 'TBC 2026 (2025 was online, 18 Dec)',
    note: 'SMARTIES X Global per-entry fees USD: member $435 / $495 / $570, non-member $490 / $550 / $625 (early bird 22 May / on-time 23 Jul / extended 6 Aug). Online screening jury 1 Aug–1 Sep. 2026 ceremony date not yet published (2025 was online, 18 Dec). Distinct from APAC regional; separate submission required. Verified mmaglobal.com / 2026 submission guide 23 Jun 2026.',
    confidence: 'verified', lastVerified: '2026-06-23',
  },

  // ── PARTIAL — agent will pause, user must operate manually ──────────────────

  {
    show: 'Clio Entertainment', region: 'Global',
    finalDate: '2026-08-07', juryDate: '2026-09-01', ceremonyDate: '',
    earlyBird: 'Apr 2026', standard: 'Jun 2026', final: '7 Aug 2026', ceremony: 'TBC',
    note: 'Entries open 15 Apr; first deadline 12 Jun; second 10 Jul; final 7 Aug 2026. Results release and ceremony dates listed as "coming soon" — do not schedule against ceremony until confirmed. Fees $400–$1,300 by category/deadline; student $50.',
    confidence: 'partial', lastVerified: '2026-04-26',
  },
  {
    show: 'Clio Sports', region: 'Global',
    finalDate: '2026-09-04', juryDate: '2026-11-15', ceremonyDate: '2026-12-08',
    earlyBird: 'Jun 2026', standard: 'Jul 2026', final: '4 Sep 2026', ceremony: '8 Dec 2026 (NYC)',
    note: 'Entry opened 21 Apr 2026. First deadline 5 Jun, second 17 Jul, third 14 Aug, final 4 Sep. Gold/Silver/Bronze/Shortlist mid-Nov. Ceremony 8 Dec at Edison Ballroom NYC. Fees $300–$1,075 by category; student $50–$75. Fee page carries older date labels — recheck before budget lock.',
    confidence: 'partial', lastVerified: '2026-04-26',
  },
  {
    show: 'Clio Creators', region: 'Global',
    finalDate: '2026-08-21', juryDate: '2026-10-01', ceremonyDate: '2026-11-01',
    earlyBird: 'May 2026', standard: 'Jul 2026', final: '21 Aug 2026', ceremony: 'Nov 2026 (LA)',
    note: 'Inaugural 2026 program. Call for entries 26 Mar; 1st deadline 29 May; 2nd 17 Jul; final 21 Aug. Winners Oct, awards show Nov in LA. Fees $100–$600 by medium/deadline. Fee page has a conflicting earlier deadline table — verify before committing budget. Creator Track $100, Brand Track $500, Student free.',
    confidence: 'partial', lastVerified: '2026-04-26',
  },
  {
    show: 'ANDY Awards', region: 'Global',
    finalDate: '2027-03-09', juryDate: '', ceremonyDate: '',
    earlyBird: '1 Dec 2026 (Regional Competition Deadline)', standard: '2 Feb 2027 (Last Chance To Save on Entries, fee-tier boundary)', final: '9 Mar 2027 (Final Global Deadline)', ceremony: 'May 2027 (Winners Celebration Dinner; day not published)',
    note: '2027 cycle, andyawards.com/enter-now/ (ANDY AWARDS 2027 KEY DATES), checked 17 Nov 2026: regional competitions open 21 Sep 2026; Regional Competition Deadline 1 Dec 2026; regional shortlists Jan 2027; Last Chance To Save on Entries 2 Feb 2027; Final Global Deadline 9 Mar 2027 (finalDate); global shortlist and winners Apr 2027; Winners Celebration Dinner May 2027. Shortlist and dinner are month-only, so juryDate and ceremonyDate are blank. Promoted partial to verified on the organizer\'s own date ladder; fees and win rates not re-read. Prior (2026) cycle: final deadline 17 Mar 2026, celebration 20 May 2026. Prior note follows. Opened 1 Dec 2025; early deadline 11 Feb; final deadline 17 Mar. Winners announced 20 Apr. Best in Show/special recognition celebration 20 May 2026 NYC. Fees $1,250–$2,000+ by fee type/distinction; +8% processing. Categories: IDEA, CRAFT, BRAVERY, RESET, PSA/SOCIAL GOOD, STUDENT. 2025 GRANDY (Best in Show): "Meet Marina Prieto" by DAVID Madrid for JCDecaux. ⚠️ Win rate benchmarks NOT AVAILABLE — ANDY Awards does not publish aggregate entry totals, shortlist counts, or win rates on any official channel. Win-rate benchmarks are estimates only — do not use in client-facing materials without caveat.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'New York Festivals Advertising Awards', region: 'Global',
    finalDate: '2027-05-07', juryDate: '', ceremonyDate: '',
    earlyBird: '27 Feb 2027 (Early Bird Deadline, fee-tier boundary)', standard: '24 Apr 2027 (Official Deadline, fee-tier boundary)', final: '7 May 2027 (Final Deadline); later entries may carry a 10% late processing fee', ceremony: 'Not yet published for 2027',
    note: '2027 cycle, home.nyfadvertising.com/entry-guide-2027 (Rules & Regulations, deadlines & entry fees), checked 17 Nov 2026: open for entries 30 Oct 2026; Early Bird Deadline 27 Feb 2027; Official Deadline 24 Apr 2027; Final Deadline 7 May 2027 (finalDate); entries after the Final Deadline may be subject to a 10% late processing fee. Shortlist and winner dates for 2027 not published. Fees USD single/campaign: $600/$1,200 at open, $650/$1,300 after 27 Feb, $700/$1,400 after 24 Apr, $750/$1,500 to 7 May; Small Agency (under 50 employees) $395 throughout; student $200. New for 2027: a Small Agency category group. Promoted partial to verified on the deadline ladder only. Prior (2026) cycle: final 8 May 2026, winners 15 Jun 2026. Prior note follows. Live URL: nyfadvertising.com (newyorkfestivals.com/advertising returns 404 — do not use). Entries open 13 Jan; early 27 Feb; official 23 Apr; final 8 May; last extended 15 May. Shortlists 8 Jun, winners 15 Jun 2026. Single/Single Plus/Campaign fees $600–$1,500. Jury: 350+ members (Shortlist + Executive + specialty juries). 2025 trophy counts: 1 Best of Show, 8 Grand Awards, 57 Gold, 68 Silver, 114 Bronze (248 total). Geographic reach: 40+ countries shortlisted in 2025; Germany top, then USA, Canada, South Korea. NYF Cristal Village Award runs as a sub-category within NYFA (2026 status unconfirmed — verify with NYF). ⚠️ Entry totals not published — win-rate benchmarks are estimates; do not use in client-facing materials without caveat.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'Dubai Lynx', region: 'MENA',
    finalDate: '2026-01-22', juryDate: '2026-10-07', ceremonyDate: '2026-10-08',
    earlyBird: 'Dec 2025', standard: 'Jan 2026', final: '22 Jan 2026', ceremony: '8 Oct 2026, Emirates Golf Club, Dubai',
    note: 'Re-checked dubailynx.com/awards/awards-support/dates-and-fees, checked 17 Nov 2026: the page still shows the 2026 cycle (deadline 22 Jan 2026, ceremony 8 Oct 2026); no 2027 dates published. Row unchanged apart from this stamp. Prior note follows. MENA\'s premier show; Cannes Lions affiliate (Lions by Informa). Entries opened 9 Oct 2025; late fee after 11 Dec; second fee tier after 15 Jan; final deadline 22 Jan. ⚠️ CEREMONY DATE CORRECTED: original Apr 1 date was wrong — ceremony officially moved to 8 Oct 2026, Emirates Golf Club, Dubai (announced 28 Apr 2026; source: communicateonline.me + dubailynx.com homepage). ⚠️ JURY DATE CORRECTED (checked 8 Jul 2026): no source supports a 1 Sep judging date; the official key-dates page lists only the 8 Oct ceremony, with a global jury dinner 7 Oct and Young Creatives competition 4-6 Oct — juryDate set to 7 Oct (week-of-ceremony) as the closest supportable date. No 2026 winner statistics exist yet — awards have not happened. ⚠️ Re-pull all win rate benchmarks after 8 Oct 2026. Fees $575–$1,170 by Lynx/category/deadline. Jury 2026: 10 of 11 category-group Jury Presidents publicly named as of 26 Nov 2025 (Judy John, Marco Venturelli, Josefina Casellas, Yasuharu Sasaki, Guilherme Machado, Laurence Thomson, Zia Mandviwalla, Tash Beecher, Chrissie Hanson, Lerato Songelwa); the 11th (Luxury Lynx) does not appear on the official site — leave unconfirmed, do not use the secondary-press name. First-time representation from Costa Rica, Uganda, Uzbekistan; 20+ markets total. Prior year benchmarks: 2024: 1,676 entries → 361 shortlisted (~21.6%); 2023: 1,862 entries → 404 shortlisted (~21.7%). The ~22% shortlist estimate aligns with prior year data.',
    confidence: 'partial', lastVerified: '2026-11-17',
  },
  {
    show: 'Gerety Awards', region: 'Global',
    finalDate: '2026-05-15', juryDate: '2026-06-16', ceremonyDate: '',
    earlyBird: 'Mar 2026', standard: 'Apr 2026', final: '15 May 2026', ceremony: 'Sep 2026, Paris (exact date TBC)',
    note: 'Full 2026 key dates: open 5 Jan; early bird 13 Mar; standard 17 Apr; final 15 May. Shortlist announced 16 Jun 2026. Winners cocktail September 2026, Paris — exact date TBC (revisit Jul/Aug 2026). Single/campaign fees €340–€750 by deadline. Judged exclusively by female-identifying jury (all 2026 Grand Jury members are women — founding premise of award). Official organiser name: The Gerety Awards (registered: 13 rue Ernest Lefevre, 75020 Paris, France). Win rates and PR values require benchmarking.',
    confidence: 'partial', lastVerified: '2026-06-03',
  },
  {
    show: 'Epica Awards', region: 'Global',
    finalDate: '2026-10-30', juryDate: '2026-11-25', ceremonyDate: '2026-12-15',
    eligibilityWindow: { start: '2024-07-01', end: '2026-11-15', rule: 'UNCLASSIFIED', source: 'epica-awards.com/enter rule 1, checked 17 Jul 2026: work used/published/broadcast 1 Jul 2024-15 Nov 2026. RULE UNCLASSIFIED 7 Aug 2026: the quoted wording says "used/published/broadcast", NOT "first" (contrast LIA below, which does say "first"), and the span is 28 months, both consistent with RAN_DURING rather than FIRST_PUBLICATION. Re-source rule 1 verbatim from epica-awards.com/enter and set the rule; until then the engine refuses a verdict rather than comparing a first-aired date against a window that may not be a first-publication window.' },
    earlyBird: '1 Sep 2026', standard: '4 Oct 2026', final: '30 Oct 2026 (late entry +10%, 19-30 Oct)', ceremony: '15 Dec 2026 (final results 16 Dec)',
    note: 'Added 17 Jul 2026 (surfaced prepping the Lorenz Langgartner/Serviceplan sales call — Eurobest + Epica had show_profiles but no deadline row, blocking Full Prep). Official "Key dates 2026" section live-checked 17 Jul 2026 at epica-awards.com/enter (source of every date above): early bird period ends 1 Sep; normal entry period ends 4 Oct; late entry (+10% surcharge, no separate later fee tier) runs 19–30 Oct — 30 Oct is the hard final cutoff, used as finalDate; shortlist publication 25 Nov (used as juryDate, the closest analog to a jury/results date this show publishes); ceremony 15 Dec; final results 16 Dec. ⚠️ CORRECTION vs the sales-prep session\'s working note: a "deadline extended until November 2" article surfaced in search is a 2020-dated historical Epica news post (byline Mark Tungate, 2020-10-16), not a 2026 notice — do not carry that November date forward. Judged exclusively by press/journalists (Epica\'s founding distinction vs peer-judged shows); organiser Maydream/Epica, Paris; entries accepted worldwide. Eligibility window per official rules: work used/published/broadcast 1 Jul 2024–15 Nov 2026 (an eligibility bound, not the entry deadline — do not confuse with finalDate). Canonical platform name is "Epica Awards" (confirmed live 17 Jul 2026: show_profiles id 58, SHOW_CATEGORIES key, SHOW_KEYWORD_MAP target all agree); the bare "Epica" string is only a legacy non-canonical show_rate_facts label (ids 27-28, ledger-flagged separately, unrelated to this row). show_rate_facts ids 27-28 = NONE_PUBLISHED (ledger §L11), so no win-rate/shortlist-rate figure is added here. Official Pricing section (same page) also gives sourced 2026 entry fees — flat company registration €200 (early-bird period figure not separately stated) + per-entry Print €339 / Film & Radio €390 / Alternative & Digital €439 / Integrated €649 — NOT added to ENTRY_FEES this pass: the fee is entry-type-based, not deadline-tiered, so a single canonical "base" needs a product call on which type to anchor; flagged as a follow-up, full sourced figures kept here for whoever does that pass.',
    confidence: 'verified', lastVerified: '2026-07-17',
  },
  {
    show: 'Eurobest', region: 'Europe',
    finalDate: '2026-10-15', juryDate: '', ceremonyDate: '',
    earlyBird: 'No tier is named early bird. Fee until 17 Sep 2026', standard: 'Fee after 17 Sep 2026; third tier after 1 Oct 2026', final: '15 Oct 2026', ceremony: 'No 2026 ceremony date published',
    note: 'DATES FILLED 29 Aug 2026 from dynamic_shows row 1, verified 24 Aug 2026 against eurobest.com/support/dates-and-fees (ledger O1a + O2e). Entries OPENED 20 Aug 2026. ENTRY DEADLINE Thu 15 Oct 2026, the only entry deadline on the page. The 17 Sep and 1 Oct dates are FEE-TIER BOUNDARIES printed as the fee table column headers, not deadlines. Withdrawal/refund date 18 Sep 2026, after which no refund; withdrawing on or before refunds the fee minus a EUR165 processing fee. The 5-19 Nov 2026 "authorisation to submit" window is an approvals process, not a materials deadline. Eligibility 1 Aug 2025-30 Sep 2026, which ENDS FIFTEEN DAYS BEFORE entry closes, so work first running in early October is ineligible while entry is still open; not added as an eligibilityWindow here because the source wording for the rule type was not re-read this pass and this file refuses to infer one. Fees per entry across 24 tracks: tier 1 EUR500-700, tier 2 EUR605-805, tier 3 EUR665-865. Organiser page defect, recorded not acted on: the page title still reads "Eurobest 2025 key dates and fees" while every body date is 2026. Prior note follows. Added 17 Jul 2026 (surfaced prepping the Lorenz Langgartner/Serviceplan sales call — Eurobest + Epica had show_profiles but no deadline row, blocking Full Prep). Live-checked eurobest.com/support/dates-and-fees 17 Jul 2026: page still serves "Eurobest 2025 key dates and fees" (entries opened 14 Aug 2025; late fee after 18 Sep; second late fee after 2 Oct; deadline 16 Oct 2025; ceremony 4 Dec 2025) — 2026 dates NOT yet posted, so finalDate/juryDate/ceremonyDate are left blank (empty string = unknown, per file convention) rather than guessed. The month-level framing above is the 2025 cadence only, for planning context — re-check eurobest.com before running Full Prep on this show. Cannes Lions affiliate (Lions by Informa), Europe\'s regional edition. Canonical platform name is "Eurobest" (confirmed live 17 Jul 2026: show_profiles id 57, SHOW_CATEGORIES key, SHOW_KEYWORD_MAP target all agree — no name-drift issue on this show). ⚠️ show_rate_facts ids 29-31 already hold sourced win/shortlist rates (ledger §L11): shortlist_rate 20.00% FESTIVAL_STATED standing, win_rate 9.10%/9.02% SOURCED 2023/2024 — a WIN_RATES-style "Eurobest: 9" figure anywhere in this file would be the known metric-confusion flag (the 9 matches the real win rate, mislabeled as the shortlist rate); confirmed none present in this file as of this edit. No 2026 entry fee published yet either (2025 fee table was per-award, €490–€845 depending on category and deadline tier) — leaving ENTRY_FEES unset until 2026 figures post.',
    confidence: 'verified', lastVerified: '2026-08-24',
  },

  {
    show: 'AdNews Agency of the Year', region: 'Australia',
    finalDate: '2026-09-24', juryDate: '', ceremonyDate: '2027-02-19',
    eligibilityWindow: { start: '2025-07-01', end: '2026-06-30', rule: 'UNCLASSIFIED', source: 'adnews.com.au/news/adnews-agency-of-the-year-2026-entries-now-open, 27 Jul 2026, checked 7 Sep 2026: "The eligibility period for entries is July 1, 2025, to June 30, 2026." RULE UNCLASSIFIED: the wording says neither "first published" nor "ran during", so the rule type is not stated and this file does not infer one. SEPARATE WINDOW ON ONE CATEGORY, which this type cannot express: category V, The AdNews Effectiveness Award, states "The entry period for this category is three years. Work must have launched since 1 January 2022." That 2022 date is IDENTICAL to the 2025 entry kit, so it has not rolled forward and may be an organiser oversight - carry it as published and have the entrant confirm with events@twodeforce.com.au before relying on it.' },
    earlyBird: 'No tiers. Flat AUD 405 + GST throughout', standard: 'No tiers. Flat AUD 405 + GST throughout', final: '24 Sep 2026', ceremony: '19 Feb 2027, Doltone House, Jones Bay Wharf, Sydney',
    note: 'Added 7 Sep 2026 (SHORTLIST-AU-SHOWS). FIRST AUSTRALIAN SHOW ON THIS SURFACE: before this entry none of the 37 rows here was Australian, including the Australian Effie which has been in dynamic_shows since Aug 2026 - so the product showed Australian entrants no deadline at all while the marketing said "30+ shows". CANONICAL NAME IS THE SHORT FORM. Official name is "AdNews Agency of the Year Awards"; the short form is used because generate-entry-draft.ts requires show_profiles.show_name to be a PREFIX of the direction best_show and 409s otherwise, and the short form prefix-matches both. dynamic_shows and SHOW_CATEGORIES use the same string. DEADLINE IS DATE-ONLY BY DECISION (Ben, 7 Sep 2026): both AdNews articles say "midnight, September 24, 2026" and NEITHER states a timezone, so no time is surfaced anywhere; an entrant needing the cutoff hour asks events@twodeforce.com.au. NO FEE TIERS: flat AUD 405 + GST, unchanged across the 2023, 2024, 2025 and 2026 kits, so there is no cheaper date to aim for and earlyBird/standard carry the same string deliberately. Fee verified by Ben off the login-walled entry portal 7 Sep 2026 - primary-sourced but not publicly tappable. juryDate blank because judging dates are NOT PUBLISHED, the show says only "judged across multiple rounds"; shortlist/finalist announcement date also NOT PUBLISHED. CEREMONY IS IN THE FOLLOWING CALENDAR YEAR: the 2026 cycle is awarded 19 Feb 2027, so a Feb 2027 date is not a 2027-cycle event. THE JURY IS ENTIRELY CLIENT-SIDE - "senior marketers and CMOs from more than 50 companies", no agency person at any stage - which is the most important fact about this show and why craft framing scores nothing here. INDEPENDENCE IS NOT DEFINED: category C, Independent Agency of the Year, carries criteria text word-for-word identical to A, B and E, with no ownership test or percentage anywhere in the entry form. CLIENT ENDORSEMENT IS MANDATORY ON CATEGORIES I-V (14 of 26) and not required on A-H or W-Z, which is the real planning constraint. STALE ORGANISER PAGE, verified 7 Sep 2026: adnews.live/aoty/categories/ still lists the 2025 24-category set including "Best Transformation Strategy", retired for 2026, and the 2026 entry kit PDF has never been posted - our 26 categories, criteria text and weightings come from the entry portal field configuration read while logged in, the only 2026 source that exists. confidence: partial NOT verified - dates and fee are solid, the category V eligibility date is not, and Full Prep is off for this show by decision (Ben, 7 Sep 2026). show_profiles: 1 show-level row plus 26 per-category rows, 15 distinct weighting profiles.',
    confidence: 'partial', lastVerified: '2026-09-07',
  },

  // ── NEEDS CHECK — agent will pause, user must operate manually ──────────────

  {
    show: 'PRCA UK Awards', region: 'Global',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'Typically ~16 Jun (based on 2025)', standard: 'Typically ~14 Jul', final: 'Typically ~14 Jul — 2026 date not yet published', ceremony: 'Typically ~Nov (London); 2026 date TBC',
    note: 'PRCA UK Awards (National Awards) — flagship programme of the Public Relations and Communications Association, the world\'s largest PR professional body. 2026 entries confirmed open May 2026; specific deadlines and ceremony not yet published. 2025 pattern: early bird 16 Jun, final 14 Jul, finalists 22 Sep, individual interviews 27 Sep, ceremony 15 Nov (London). Entry fees not published on official pages — DARE regional proxy ~£150-285+VAT is directional only; UK flagship likely higher. Verify fees at prca.global before budgeting. ~26 categories (2025): campaign awards (19) + individual + team/consultancy (banded by fee income: Small 2m or under, Medium 2.01-7.5m, Large over 7.5m). PRCA runs a portfolio of programmes — also see PRCA APAC Awards, Digital Awards, DARE (regional), Public Affairs Awards, Platinum Awards.',
    confidence: 'needs_check', lastVerified: '2026-06-04',
  },
  {
    show: 'SABRE Awards Asia-Pacific', region: 'APAC',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'Closed — was 8 May 2026 (2026 cycle)', standard: '', final: 'Closed — late deadline was 1 Jun 2026 (2026 cycle)', ceremony: 'APAC ceremony date/city not confirmed; 2027 dates TBC',
    note: 'SABRE Awards Asia-Pacific — APAC regional edition of the SABRE Awards (Superior Achievement in Branding, Reputation & Engagement), run by PRovoke Media (formerly The Holmes Report). 13th edition in 2026. Part of the global SABRE family; APAC winners are eligible for elevation to the Global SABRE (top 40 campaigns worldwide from 5,000+ total entries). 2026 cycle: CLOSED — early deadline 8 May 2026, late deadline 1 Jun 2026. 2027 dates not yet published. Entry fees: ~US$475–650+ (basic entry includes 3 category selections; each additional category US$125; late fees apply). Category architecture is matrixed: select Practice Area + Industry Sector + Geographic simultaneously. Industry Sector = client\'s sector, not campaign topic — e.g., a sustainability campaign for a tech company enters Technology. IN2 SABRE sub-competition requires a single genuine piece of earned coverage as anchor (paid content excluded). Diamond SABRE rewards long-term reputation programmes. Budget disclosure optional but valued. No membership requirement. WARC partnership: SABRE case studies published as effectiveness exemplars.',
    confidence: 'needs_check', lastVerified: '2026-06-05',
  },
  {
    show: 'Global SABRE Awards', region: 'Global',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'No direct entry — qualify via regional SABRE (e.g., SABRE Awards Asia-Pacific)', standard: '', final: 'No direct entry deadline', ceremony: '2026 ceremony date/city TBC — 2025 was 3 Nov, Chicago (at PRovoke Global Summit)',
    note: 'Global SABRE Awards — worldwide capstone of the SABRE Awards programme by PRovoke Media. Honours the top 40 PR campaigns globally, selected from all regional SABRE competitions (EMEA, North America, APAC, South Asia, LatAm, Africa). No direct entry — qualification is via regional competition performance; PRovoke editorial leadership selects the global 40. 5,000+ total regional entries in 2025 produced 40 Global SABRE winners. Widely regarded as the single most prestigious PR-campaign honour in the world. WARC partnership publishes winning case studies as effectiveness benchmarks. Ceremony held at the annual PRovoke Global Summit (city rotates; 2025 was Chicago, 3 Nov). Global Agencies of the Year also recognised. For APAC-based agencies, the pathway is: enter SABRE Awards Asia-Pacific → perform strongly → PRovoke considers elevation to Global 40.',
    confidence: 'needs_check', lastVerified: '2026-06-05',
  },
  {
    show: 'SABRE Awards EMEA', region: 'Europe',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'Closed — was 19 Dec 2025 (midnight GMT, 2026 cycle)', standard: '', final: 'Closed — extended deadline was 20 Feb 2026 (midnight GMT, 2026 cycle)', ceremony: 'Ceremony complete — 21 May 2026, The Brewery, London; 2027 dates TBC',
    note: 'SABRE Awards EMEA — PRovoke Media\'s premier regional PR awards for Europe, Middle East and Africa (Superior Achievement in Branding, Reputation and Engagement). The largest dedicated PR awards programme in EMEA by entry volume: 2,000+ entries, ~400 finalists (~20% shortlist rate — festival-stated). 141 categories: 22 geographic/country sub-regions, 26 industry sectors, 33 practice areas, 6 Diamond SABRE, 54 IN2 SABRE. Paul Holmes (PRovoke Media founder) chairs the jury; 75 jurors: genuinely pan-European with strong Africa representation — approximately 20–25% UK, with Nordics, DACH, Eastern Europe, and Africa collectively outweighing UK representation. Jury announced after entries close. Entry fees: $475 basic (1 practice area + 1 industry sector + 1 international category); $125 per additional selection; $250 late surcharge. 2026 cycle CLOSED — early 19 Dec 2025, final 20 Feb 2026, ceremony 21 May 2026 (The Brewery, London). 2027 dates not yet published. Judging criteria (festival-stated): Impact, Creative Problem-Solving, Strategic Insight, Innovative Approaches, Executional Excellence. What wins: business impact first — results hierarchy runs media coverage (floor) → engagement → attitudinal change → behavioural change + commercial outcomes (ceiling). AVE and impressions-only reporting explicitly penalised. Misaligned objectives and results is the most common failure mode. Diamond SABRE (CEO, Company, Brand-Building, Measurement) and IN2 SABRE (single earned coverage anchor required) carry specific bar. WARC partnership: winning case studies published on warc.com. Independent agencies win regularly.',
    confidence: 'needs_check', lastVerified: '2026-06-14',
  },
  {
    show: 'SABRE Awards North America', region: 'North America',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'Closed — was 19 Dec 2025 (midnight PST, 2026 cycle)', standard: '', final: 'Closed — deadline was 13 Feb 2026 (midnight PST, 2026 cycle)', ceremony: 'Ceremony complete — 5 May 2026, Cipriani 42nd Street, New York; 2027 dates TBC',
    note: 'SABRE Awards North America — PRovoke Media\'s flagship North American PR awards (Superior Achievement in Branding, Reputation and Engagement). Widely regarded as the de facto prestige benchmark for the US PR industry. 2,000+ entries annually. 67 categories: 3 international, 29 practice areas, 26 industry sectors, 6 Diamond SABRE, 4 Silver SABRE. Paul Holmes chairs; 45 jurors (~85–90% US-based): agency leaders from FleishmanHillard, Golin, Weber Shandwick, Ketchum, MSL, Burson, Praytell, Bospar, M Booth; in-house executives from Honda, Walmart, L\'Oréal, PepsiCo, JetBlue, Intuit, Mondelez, Abbott. PR Council represented. Jury published ~3 weeks before entry deadline. 2026 Best in Show: MSL for Always × Tampax ("The Flow Must Go On"). Entry fees: $525 basic (1 practice area + 1 industry sector + 1 international category); $125 per additional selection; $250 late surcharge. 2026 cycle CLOSED — early 19 Dec 2025, final 13 Feb 2026, ceremony 5 May 2026 (Cipriani 42nd Street, New York). 2027 dates not yet published. Judging framework identical to SABRE EMEA: business impact over media reach, behavioural and commercial outcomes at top of results hierarchy, AVE and impressions-only reporting discouraged. Diamond and Silver SABRE categories carry a higher bar. International categories: Global Campaign (10+ markets), Multimarket Campaign, Canadian Campaign. WARC partnership publishes winning case studies on warc.com.',
    confidence: 'needs_check', lastVerified: '2026-06-14',
  },
  {
    show: 'ICCO Global Awards', region: 'Global',
    finalDate: '2026-08-28', juryDate: '2026-09-15', ceremonyDate: '2026-11-12',
    earlyBird: '15 Jun 2026 (PASSED) — EUR250 member / EUR350 non-member', standard: 'No middle tier; two tiers only', final: '28 Aug 2026 — EUR300 member / EUR400 non-member', ceremony: '12 Nov 2026, Milan',
    note: 'DATES FILLED 29 Aug 2026 from dynamic_shows row 16, verified 28 Aug 2026 by both raw fetch and a rendered browser read of iccoglobal.com/global-awards/. The 2026 cycle CLOSED Fri 28 Aug 2026, so this row is deliberately past-dated rather than blank: a closed cycle with a real date is honest, a blank one reads as no information. Jury evaluation 15-25 Sep 2026 (juryDate holds the phase start). Shortlist 1 Oct 2026. Ceremony 12 Nov 2026, Milan. Fees are TWO tiers only, EUR250-400; the 2024 three-tier table with a EUR400/500 top tier DOES NOT EXIST in 2026. DOMAIN: the canonical page is iccoglobal.com/global-awards/; the old awards.iccopr.com microsite is frozen on the 2024 cycle and still serves 2024 fees, so any scraper keyed on it returns two-cycle-old figures forever. Eligibility Jan 2025-Apr 2026, which ends FOUR MONTHS BEFORE entry closed; not added as an eligibilityWindow because the rule type was not established. Prior note follows. ICCO Global Awards — annual global PR awards run by ICCO (International Communications Consultancy Organisation), the umbrella federation of 30+ national PR associations. Active since 2015. Open globally — PR consultancies, freelancers, in-house teams, digital agencies, and media owners; ICCO membership not required. Judged purely on effectiveness and results (founding charter). Ceremony held at the ICCO Global Summit (city rotates; 2025 was Mumbai). 30+ categories across campaign, specialist, industry, geographic (Europe / APAC+MEA), and consultancy-performance tracks. Entry fees (2024): €250–500 EUR depending on membership status and deadline tier (early bird €250 member / €350 non-member; final €400 / €500); 2025/2026 fees unconfirmed. Jury: ~20 senior global leaders (2025), diverse EMEA/APAC/LATAM representation. Winner patterns: independent and mid-size consultancies from non-Anglo markets dominate — Lounge Group (Europe), Gambit (AMEA), Netprofile Finland, Kurio. Holding companies do not dominate. Date volatility warning: 2025 entry window moved ~2 months earlier vs 2024 — monitor iccopr.com/global-awards/ for 2026 announcement.',
    confidence: 'needs_check', lastVerified: '2026-06-05',
  },
  {
    show: 'PRCA APAC Awards', region: 'APAC',
    finalDate: '', juryDate: '', ceremonyDate: '2026-04-23',
    earlyBird: 'Early bird closed 5 Dec 2025 (2026 cycle)', standard: '', final: 'Closed — 6 Feb 2026 (2026 cycle complete)', ceremony: '~23 Apr 2026 (location unconfirmed; likely Singapore)',
    note: 'PRCA APAC Awards — Asia-Pacific arm of the PRCA awards portfolio. 2026 cycle: early bird closed 5 Dec 2025; entry deadline 6 Feb 2026; judging panel announced ~25 Feb 2026; ceremony ~23 Apr 2026 (inferred from winner social post — location unconfirmed). 2027 cycle dates not yet published. Entry fees not publicly available — contact PRCA APAC chapter. Category list not confirmed from primary source; approximate list in platform is based on PRCA programme structure. Small Consultancy of the Year and individual tracks confirmed. Most relevant PRCA programme for Asia-based agencies.',
    confidence: 'needs_check', lastVerified: '2026-06-04',
  },
  {
    show: 'Loeries', region: 'MENA',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: 'Typically ~March (15% off)', standard: 'Through ~June', final: 'Typically early July — 2026 dates TBC', ceremony: 'Typically late Sep / early Oct (Creative Week)',
    note: 'The Loerie Awards — premier creative award for Africa and the Middle East (including Türkiye and island territories). Founded 1978; not-for-profit; CEO Preetesh Sewraj. Loeries 2025 completed Creative Week 5–10 Oct 2025, Cape Town (theme: "The Great Hunger"). 2,784 entries from 13 countries. Loeries 2026 entries open as of Jun 2026 — full calendar and fees NOT YET PUBLISHED here. Based on 2025 pattern: early bird (15% off) ~Mar–Apr; standard through ~Jun; late fee (+10%) through ~Jul; Creative Week late Sep / early Oct. 2025 standard fees: $294 single / $444.50 campaign / $219.50 craft (ZAR R4,700/R7,105/R3,505); R500 of each fee is annual membership. Geographic eligibility: work created FOR the Africa/MENA region (Sub-Saharan Africa, MENA, Türkiye, island territories) OR FROM regionally-based companies. Global campaigns merely airing in the region are NOT eligible. WARC Report and World Creative Ranking inclusion. Anonymous audited judging; self-promo capped at Silver. Included in independent rankings: The Odd Number #1 independent agency 2025.',
    confidence: 'needs_check', lastVerified: '2026-06-04',
  },
  {
    show: 'London International Awards', region: 'Global',
    finalDate: '', juryDate: '2026-09-25', ceremonyDate: '',
    eligibilityWindow: { start: '2026-07-01', end: '2027-08-31', rule: 'UNCLASSIFIED', source: 'liaawards.com homepage, Key Dates for 2027, checked 17 Nov 2026: "Work released, published or broadcast in a commerical environment with client approval beginning 1st July 2026 through 31st August 2027" (organizer typo kept). RULE UNCLASSIFIED: unlike the 2026 rules page, this wording does not say "first", so FIRST_PUBLICATION is not carried forward.' },
    earlyBird: '30 Apr 2027 (25% early bird discount on entries finalized by this date)', standard: '30 Jun 2027 (10% second early bird discount); regular rate from 1 Jul 2027', final: 'Not yet published for 2027. LIA states entries are charged at the regular rate "until entry system closes"; the close date is not on its pages.', ceremony: 'No ceremony; results announced 28 Sep–5 Oct 2026 online',
    note: '2027 key dates, liaawards.com homepage, checked 17 Nov 2026: entry system opens Mar 2027; 25% discount on entries finalized by 30 Apr, 10% by 30 Jun, regular rate from 1 Jul until the entry system closes. No 2027 close date, judging date or results date is published, so finalDate stays blank and the row stays partial. 2026 judging 25 Sep to 3 Oct 2026, Las Vegas; 2026 Of The Years announced 2 Nov 2026. The juryDate below is the 2026 judging start, kept for history. Prior note follows. CLOSED 2026 cycle; 2027 dates unpublished as of 7 Oct 2026. Trade-reported entry close (kept in the note, NOT in finalDate, because the organizer does not state it): the entry system closed Wednesday 16 September 2026, 11:59pm EST. Sources: Campaign Brief Asia 14 Sep 2026, "LIA entry system closes this Wednesday 16 September" ("the deadline to submit to the 2026 competition closing this Wednesday, 16 September"); Roastbrief US 15 Sep 2026, "LIA Entry System To Close Wednesday 16th September at 11:59pm EST". Both are LIA media partners relaying LIA\'s mailer. LIA\'s own pages carry no such date as of 7 Oct 2026: liaawards.com homepage lists eligibility and judging dates only, liaentries.com/submitentry still reads "Entry System is Open", and liaawards.com/enter serves 2024 text. Two earlier Campaign Brief pieces carry URL slugs reading "final entry deadline Monday August 31" (bodies not read), which suggests a 31 Aug close later extended to 16 Sep; the organizer states neither, and 31 Aug below is the eligibility bound. Judging 25 Sep-3 Oct 2026, results announced 28 Sep-5 Oct. Earlier record follows. ⚠️ finalDate CLEARED 29 Aug 2026. This row carried finalDate 2026-08-31 marked verified, byte-identical to its own eligibilityWindow.end, because the ELIGIBILITY cut-off had been written into the DEADLINE field. The two fields are distinct and this file says so at the EligibilityWindow type. Re-checked live 29 Aug 2026: liaawards.com/enter/rules_for_entry publishes exactly one 31 Aug 2026 date and it is the eligibility bound ("Work released, published or broadcast ... beginning 1st July 2025 through 31st August 2026"); liaawards.com/enter/entry_fees prints the fee ladder as 35% to 30 Apr, 20% 1 May-30 Jun, then "Entry Fees from 1st July 2026 until Entry System Closes" with "No Upload Fees. No Late Fees." No close date is published anywhere on either page. dynamic_shows row 12 reached the same conclusion on 25 Aug and its NULL deadline_date is correct. Consequence of the old value: getDeadlineUrgency returned critical "2 days to deadline" on 29 Aug and would have flipped to "Deadline passed" on 1 Sep while entries were still open, and the same figure reached a customer call and the daily brief as "final entry deadline: Monday, August 31, 2026". LIA 2026 entries open; judging 25 Sep–3 Oct 2026, Encore @ Wynn Las Vegas. Eligibility: work released 1 Jul 2025–31 Aug 2026. Fee tiers CONFIRMED (checked 8 Jul 2026, liaawards.com/enter/entry_fees): 35% early bird through 30 Apr 2026 (PASSED), 20% discount 1 May-30 Jun 2026, full rate 1 Jul 2026 through close 31 Aug 2026. Full per-medium table live on the site (~28 categories, Package Design lowest at $325/$400/$500 through Entertainment & Content Series highest at $975/$1,200/$1,500 across the three tiers). Change fees: USD 250 per entry (credit/attribution), USD 500 per entry (material changes after lock). Results announced online in stages 28 Sep–5 Oct 2026; "Of The Year" titles ~Nov 2026. No physical gala ceremony. 33 media types for 2026 (27 established + 6 new: Sports, Gaming, Cultural Catalyst, Entertainment & Content, Business Transformation, Democracy and Human Rights). 20 Jury Presidents across categories in 2026 (source: Roastbrief; the previously-listed "180+ jurors including 35+ global CCOs" figure could not be re-verified for 2026 and has been dropped). Genuinely global show — no geographic eligibility restriction. Included in WARC Creative 100 Rankings and Drum World Creative Rankings. Independently owned; founder/president Barbara Levy, chairperson Terry Savage (ex-Cannes Lions CEO, correct title is "Chairperson" not "jury president"). LIA founded 1986 — 2026 is the 40th edition (corrected from "40th anniversary 2025-2026," which was wrong).',
    confidence: 'partial', lastVerified: '2026-11-17',
  },
  {
    show: 'ADFEST', region: 'APAC',
    finalDate: '2027-01-29', juryDate: '2027-03-17', ceremonyDate: '2027-03-19',
    earlyBird: '18 Dec 2026 (Early Bird entry confirmation and invoice deadline; payment by 8 Jan 2027)', standard: '15 Jan 2027 (Regular entry confirmation and invoice deadline; payment by 29 Jan 2027)', final: '29 Jan 2027 (Late Fee invoice and payment deadline, and the materials and documents deadline for every tier)', ceremony: 'Winners announced 19-20 Mar 2027 (festival 18-20 Mar 2027)',
    note: '2027 cycle, adfest.com/Home/KeyDatesFees/index.html, checked 17 Nov 2026: entry confirmation and invoice deadlines Early Bird Fri 18 Dec 2026, Regular Fri 15 Jan 2027, Late Fri 29 Jan 2027; payment Early Bird 8 Jan 2027, Regular and Late 29 Jan 2027; materials and documents deadline 29 Jan 2027 for all tiers (finalDate). Unpaid Early Bird invoices after 8 Jan 11:59pm Bangkok time (UTC+7) are reissued at the Regular rate. Finalists 17-18 Mar 2027 (juryDate holds the first day); winners 19-20 Mar 2027 (ceremonyDate holds the first day). Festival 18-20 Mar 2027 (homepage banner). Fees 2027, VAT inclusive: THB 17,500 / 19,500 / 21,500 for the standard Lotus awards, THB 25,000 / 27,000 / 29,000 for Innova Lotus and Lotus Roots, Film School THB 8,750 / 9,750 / 10,750; ENTRY_FEES not changed. New for 2027: Gaming & Sports Lotus; Creative Craft Lotus renamed. Promoted needs_check to verified. Prior note follows. ADFEST 2026 ("Human+") completed 19–21 Mar 2026, PEACH, Royal Cliff Hotels, Pattaya, Thailand. 2026 entry deadlines: early bird invoice/confirmation 19 Dec 2025, payment 9 Jan 2026; regular payment + materials final deadline 23 Jan 2026. 2027 cycle dates NOT YET PUBLISHED as of Jun 2026. Based on consistent annual pattern, expect 2027 early bird ~Dec 2026 and final deadline ~Jan 2027. Geographic eligibility: Asia Pacific + MENA only — companies must be based in eligible region. Fees 2026: THB 15,500 / 17,500 / 19,500 (early/regular/late, standard 19 categories); THB 23,000 / 25,000 / 27,000 (INNOVA Lotus + Lotus Roots). ~USD 430–770 depending on tier. 21 Lotus Award categories. Grand Jury President 2026: Yasuharu Sasaki (Global CCO, dentsu). Included in WARC Creative 100 Rankings, Campaign Brief Asia Creative Rankings, Drum World Creative Rankings. Non-profit organiser. Over 1,400 entries in 2026; 56 jurors from 17 cities.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'Spikes Asia', region: 'APAC',
    finalDate: '', juryDate: '', ceremonyDate: '2026-03-12',
    earlyBird: '', standard: '', final: 'Closed', ceremony: '12 Mar 2026 (Singapore — 2026 cycle complete)',
    note: 'RENAMED 17 Sep 2026: Spikes Asia is now LIONS Asia, and its awards are the Asia Lions Awards (spikes.asia/news/spikes-asia-evolves-into-lions-asia, read 4 Oct 2026). The name change took effect immediately. The festival moves from March to September: the first LIONS Asia Festival and Asia Lions Awards are in Singapore, September 2027, exact dates and venue not yet published. Entries for the Asia Lions open in April 2027 (organiser FAQ). Eligibility dates will change to fit the September timing and are not yet published. Judging criteria and jury formation stay the same (organiser FAQ). The rebrand does not change entry fees (organiser FAQ). Prior Spikes Asia wins remain Spikes Asia Awards; wins from 2027 are Asia Lions Awards. Asia Lions winners are NOT automatically eligible for Cannes Lions. Canonical platform key stays "Spikes Asia" until a deliberate rename across show_profiles, SHOW_CATEGORIES and the keyword maps; "LIONS Asia" / "Asia Lions" are aliased to it. SUPERSEDED: the line below expecting a 2027 call for entries ~Nov 2026 is wrong; there is no entry window between Oct 2026 and Mar 2027. Prior note follows. 2026 cycle fully closed — gala was 12 Mar 2026, The Capitol Theatre, Singapore (India led Grand Prix tally, Leo Mumbai named APAC Agency of the Year, Uzbekistan\'s first-ever Spikes win). 2027 cycle dates NOT YET PUBLISHED as of 8 Jul 2026 (/enter still 404s). Expect 2027 call for entries ~Nov 2026 (2026 jury was announced 11-13 Nov 2025, same window historically brings the next call for entries). Organiser: Asian Advertising Festival (Spikes Asia) Pte Ltd — Lions by Informa (Informa acquired Ascential in 2024; rebrand to "Lions by Informa" is live). Contact: awards@canneslions.com. 2026 fee range was USD $655–$1,005 (standard) / $870–$1,220 (final late) across 25 categories. 2026 What\'s New: new Creative B2B Spike (standalone); Social & Influencer → Social & Creator rename; new sub-categories: Excellence in Image Description, Retail Media, Cultural Engagement. Confirmed 93 named jurors for 2026 cycle (first-ever Jury President from Pakistan, Atiya Zaidi).',
    confidence: 'verified', lastVerified: '2026-10-04',
  },
  {
    show: 'Campaign Asia Agency of the Year', region: 'APAC',
    finalDate: '2026-09-04', juryDate: '2026-10-28', ceremonyDate: '2026-12-08',
    earlyBird: '30 Jun 2026', standard: '30 Jul 2026', final: '4 Sep 2026', ceremony: 'By track: Japan/Korea 25 Nov (Hilton Tokyo); Greater China 1 Dec (Shanghai, venue TBA); SE Asia + ANZ + APAC/Network 8 Dec (Fairmont Singapore)',
    note: '33rd edition (launched 1994); agency-PERFORMANCE award judged by client marketers on written submissions, not a creative-craft show. 2026 live at aoyawards.com for 5 of 6 tracks; SOUTH ASIA STILL ON ITS 2025 CYCLE as of 26 Jun 2026 (do not treat SA as open until its page refreshes; SA bills INR + 18% GST, all other tracks HKD). Eligibility 1 Sep 2025–31 Aug 2026. Per-entry fees (HKD): early bird 30 Jun 3,950 people / 4,780 agency-brand; standard 30 Jul 4,750 / 5,650; final 4 Sep 5,350 / 6,250. Shortlists 28 Oct. Each category has its OWN weighted scoring rubric (loaded to show_profiles 26 Jun 2026); cross-market Network titles use a market-weighted, ownership-scaled point system (awarded Platinum; eligibility min 2 wins incl 1 Gold). Endorsement requires CEO + CFO sign-off plus a wet-signature Letter of Endorsement. 3 new categories for 2026: Agency AI Excellence, MarTech Agency, Most Innovative MarTech Team. Integrity partner: SCS-Invictus. ⚠️ Entry/shortlist/winner volumes NOT published by Campaign — win-rate figures are estimates, not for client-facing use. Organiser: Campaign Asia-Pacific / Haymarket. Separate "AOY Globals" scheme (2020) is a distinct entry type.',
    confidence: 'verified', lastVerified: '2026-06-26',
  },
  {
    show: 'ROI Festival', region: 'Global',
    finalDate: '2026-07-15', juryDate: '2026-07-26', ceremonyDate: '2026-10-16',
    earlyBird: '15 May 2026 (PASSED)', standard: '25 Jun 2026', final: '15 Jul 2026', ceremony: '16 Oct 2026, Shanghai',
    note: '19th edition confirmed. Entries submitted via entry.roifestival.com/en (account activated and live-checked 8 Jul 2026). Schedule: open 1 Apr; early bird 15 May (PASSED); regular 25 Jun; final 15 Jul. Judging: Round 1 (screening) 26 Jul-3 Aug eliminates the bottom 80% by average score; Round 2 8-15 Aug ranks the surviving top 20% into Gold/Silver/Bronze/Nomination; final onsite judging 15 Oct decides Grand Prix live; festival + ceremony 15-16 Oct 2026. Location: Shanghai, China. Organiser: Shanghai ROI Festival Culture Media Co., Ltd. (上海金投赏文化传媒有限公司) — fully independent Chinese organiser, NOT affiliated with Epica. Entry format: written Case (PPT, organizer template requires 6 parts -- Background, Objectives, Creativity, Execution, Result, Analysis -- live-confirmed on the 2026 portal UI, supersedes the 2025 kit\'s 5-part version) or Work (creative work only, no case). Jurors score 3 cross-cutting dimensions each 1-5: Goals & Difficulty 30%, Creativity & Execution 30%, Results 40% (source: 2025/18th-edition official kit + live English "About ROI Awards" page, stable across at least 2 cycles). ⚠️ Fee structure confirmed in RMB from the 2025/18th-edition kit, NOT yet reconfirmed for 2026: Work RMB1,200/1,500/2,300 (early/standard/late); Case non-integration RMB1,400/1,800/2,600; Case creative-integration (e.g. AI categories) RMB2,150/2,750/3,550. 50% fee discount for social-responsibility/sustainability entries. Do not treat these RMB figures as 2026-confirmed until the 2026 kit is published or a real draft entry is priced in the live portal.',
    confidence: 'partial', lastVerified: '2026-07-08',
  },
  {
    show: 'Tangrams', region: 'APAC',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: '', standard: '', final: 'RETIRED', ceremony: 'N/A',
    note: '⚠️ RETIRED — Tangrams brand fully retired as a standalone program (last referenced ~2021). The Tangrams brand no longer appears in any Spikes Asia official communications. Effectiveness and strategy territory now covered by two distinct Spikes Asia categories: (1) Creative Effectiveness Spike (USD $1,005 standard — highest fee tier; for results-led effectiveness work) and (2) Creative Strategy Spike (USD $810 standard; for strategic planning work). Note correction: previous note referenced "Strategy & Effectiveness Spike" as a combined category — that is not an official Spikes Asia category name. Direct clients to Creative Effectiveness Spike or Creative Strategy Spike by work type.',
    confidence: 'needs_check', lastVerified: '2026-06-03',
  },
  {
    show: 'Cristal Festival', region: 'Global',
    finalDate: '', juryDate: '', ceremonyDate: '',
    earlyBird: '', standard: '', final: 'DEFUNCT', ceremony: 'N/A',
    note: '⚠️ ORIGINAL SHOW DEFUNCT — The original European Cristal Festival (founded 2001 as Méribel Ad Festival; run by Christian Cappe / Cristal Events SA) last ran in December 2016 in Courchevel, France. No editions documented after 2016. No official closure announcement published; brand/LinkedIn went silent by 2019. Three distinct entities now exist under the "Cristal" name: (1) DEFUNCT — original European show (do not use for scheduling); (2) African Cristal Festival — independent APAC/Africa show, currently in its own entry; (3) NYF Cristal Village Award — a sub-category within New York Festivals Advertising Awards, NOT a standalone show (2026 status unconfirmed — see NYF Advertising Awards entry). These are NOT formal replacements for the original; they emerged independently.',
    confidence: 'needs_check', lastVerified: '2026-06-03',
  },
  {
    show: 'Campaign Asia Women to Watch APAC', region: 'APAC',
    finalDate: '2026-07-28', juryDate: '', ceremonyDate: '2026-10-06',
    earlyBird: '8 Jun 2026', standard: '14 Jul 2026', final: '28 Jul 2026', ceremony: '6 Oct 2026',
    note: 'Dedicated site: campaignwomentowatch.com. ⚠️ PAID SUBMISSION — not a free nominations list. Early bird 8 Jun (HKD 3,600), standard 14 Jul (HKD 3,900), final 28 Jul (HKD 4,100). Fees are non-refundable and include one-year Campaign Asia-Pacific membership. Winners announced 6 Oct 2026. Shortlist date not published. Organiser: Campaign Asia-Pacific / Haymarket Asia (wtw@haymarket.asia). Geographic scope: Asia-Pacific; nominees must be based in APAC. ⚠️ Early bird deadline imminent — check each June for opening.',
    confidence: 'verified', lastVerified: '2026-06-03',
  },

  // ── Added 29 Aug 2026 ──────────────────────────────────────────────────────
  // Three shows that carried a live 2026/27 entry window in dynamic_shows and no
  // row here at all, so the product showed their entrants no deadline whatsoever
  // while the cycles were open. Each has a show_profiles row with its show-level
  // NULL row intact, so each resolves its own judge rather than the generic
  // six-dimension fallback. Campaign Agency of the Year UK Awards was the fourth
  // candidate and is deliberately NOT added: it has zero show_profiles rows, so
  // adding it would hand entrants the generic judge, and it is an AOY show, which
  // brings the eight-file AOY parity contract into scope. That one is a build.

  {
    show: 'The Drum Awards Festival', region: 'Global',
    finalDate: '2026-09-03', juryDate: '', ceremonyDate: '2026-11-30',
    earlyBird: '11 Jun 2026 (PASSED) — GBP495 + VAT', standard: '30 Jul 2026 — GBP595 + VAT', final: '3 Sep 2026 — GBP714 + VAT (extended tier, current rate)', ceremony: '30 Nov - 3 Dec 2026, The Drum Labs, London (PR night is 3 Dec)',
    note: 'Added 29 Aug 2026 from dynamic_shows row 4, verified 28 Aug 2026 against thedrumawards.com/live/en/page/faq and /page/terms-and-conditions. Cycle OPEN; the site banner reads "Extended Deadline - Thursday, 3 September, 2026". The earlier 11 Jun and 30 Jul dates were each a real published entry deadline closing its own fee tier; 31 Jul is a FEE-TIER BOUNDARY, not a deadline. Payment cut-off is the entry deadline itself: "Payments must be received by the entry deadline to qualify for judging". Shortlist announced 15 Oct 2026 15:00 BST, held in this note rather than juryDate because a shortlist announcement is not a jury convening date and this file does not file one field as another. PR is a full track with its own jury and its own ceremony night; there is no separate live Drum PR programme (thedrumprawards.com is stale legacy copy reading "now open for 2020"). B2B categories moved out to B2B World Fest. The 2026 PR sub-category list is LOGIN-WALLED and therefore unread, NOT absent; the 2025 awarded set must not be published as 2026. AI DISCLOSURE IS MANDATORY and non-compliance can disqualify: entrants must disclose AI use and "specify the nature and extent of AI involvement and identify any tools used". Amendment fee GBP50 + VAT per request after the deadline; no refunds after it. Ceremony tickets GBP128 + VAT are not an entry cost, do not conflate. Eligibility is CONFLICTED between two organiser sources (FAQ entry rule says campaigns live between September 2025 and September 2026; The Drum news says August 2025), unresolved, so no eligibilityWindow is set here.',
    confidence: 'verified', lastVerified: '2026-08-28',
  },

  {
    show: 'ADCE Awards', region: 'Europe',
    finalDate: '2026-09-25', juryDate: '', ceremonyDate: '2026-11-20',
    earlyBird: 'No tiered pricing. Flat per-entry fee, unusual for this class', standard: 'Flat: EUR250 member countries / EUR450 non-member', final: '25 Sep 2026', ceremony: '20 Nov 2026, DHub Barcelona, during ADCE Creative Week',
    note: 'Added 29 Aug 2026 from dynamic_shows row 23, verified 24 Aug 2026 (ledger O2b). THREE SEPARATE DATES, do not collapse them: entries close Fri 25 Sep 2026; PAYMENT is due 8 Oct 2026; PHYSICAL SUBMISSIONS are due 9 Oct 2026 before 18:00h at the Barcelona office. finalDate holds the entry close only. CITE THE ENTRY PORTAL, NOT THE MARKETING SITE: adceurope.awardhub.org/dates/ prints all four dates with the year, while adceurope.org/awards/ carries only "Entries are now open until September 25th" with no year, which is a surface-choice defect and not a defect in the date. Flat per-entry pricing with no late window: member countries EUR250 standard, EUR200 small agencies up to 10 staff, EUR175 freelancers, EUR125 Ukraine; non-member countries EUR450 / 360 / 315. Plus a 2% card processing fee. Only four national gateway competitions were open as of 13 Aug 2026, and Italy ADCI closes 2 Oct, AFTER ADCE own deadline. The "an ADCE win pays double a national win" line is sourced but scope-bound: the One Club national tier is a closed five-club list (ABS, ADCN, CCA, CCP, LADC) that excludes Hungary, and those are One Club points, not MAKSZ M-Lista points.',
    confidence: 'verified', lastVerified: '2026-08-24',
  },

  {
    show: 'The Indie Awards', region: 'Global',
    finalDate: '2026-12-03', juryDate: '', ceremonyDate: '2027-01-14',
    earlyBird: 'Super early bird GBP150 to 26 Sep 2026; early bird GBP250 to 26 Oct 2026', standard: 'GBP350 after 26 Oct 2026', final: '3 Dec 2026 (published; organizer intends an extension to 7 Dec)', ceremony: '14 Jan 2027, The Hickman, London, 17:00-19:00',
    note: 'Added 29 Aug 2026 from dynamic_shows row 22, verified 27 Aug 2026 against indieawards.global and /how-to-enter-2027. 2027 cycle OPENED 26 Aug 2026. CONFIDENCE IS DELIBERATELY partial, NOT verified, and the reason is the close date rather than the sourcing: 3 Dec 2026 is what the organizer publishes, but Alice Carr at thenetworkone stated by email on 26 Aug 2026 that a pre-planned extension to 7 Dec exists, which is an organizer intention and not a published deadline. The precedent is real: the 2026 cycle published a 3 Dec 2025 close and actually closed 7 Jan 2026, a five-week slip. An extension only ever moves the date LATER, so the published date is a safe floor and is what is stored. Shortlist 5 Jan 2027. thenetworkone members get one free entry. Site timeline typo RESOLVED: the homepage 2027 TIMELINE now reads "judging starts 10th December 2026" (read 13 Sep 2026); the earlier "2027" reading was an organizer typo, since fixed, and no live defect remains. Entry fee is intentionally absent from ENTRY_FEES: three conflicting figures exist across cycles and none is promotable until the organizer confirms.',
    confidence: 'partial', lastVerified: '2026-08-27',
  },

  {
    show: 'UK Agency Awards', region: 'Europe',
    finalDate: '2026-06-11', juryDate: '2026-07-15', ceremonyDate: '2026-10-01',
    earlyBird: 'Super Early Bird GBP 215 by 7 May 2026; Early Bird GBP 270 by 28 May 2026', standard: 'GBP 270 by 28 May 2026 (Early Bird tier; the show has no tier named standard)', final: '11 Jun 2026, GBP 345, the published Final Deadline (2026 cycle; 2027 not yet published). The event page calendar also lists an 18 Jun 2026 Extended Deadline; two organizer sources conflict, see note', ceremony: '1 October 2026, London Hilton Bankside, 2-8 Great Suffolk St, London SE1 0UG',
    note: '2026 cycle, stored under pre-build mode because the 2027 cycle is not yet published anywhere on the organizer site. finalDate 2026-06-11 is the Final Deadline entry close (GBP345 + VAT if applicable); this is the last of three fee-tier deadlines (Super Early Bird 7 May, Early Bird 28 May, Final 11 Jun), each of which is both a deadline and a fee-tier boundary. ceremonyDate 2026-10-01 is the ceremony date, confirmed live on /the-event/ in prose ("will take place at a live gala event on 1 October 2026"); a countdown widget on the same pages read inconsistent day-counts across fetches (a caching artifact) and is not the source used here. Eligibility window: entries should relate to work undertaken between February 2025 and June 2026, a distinct field from the deadline; see eligibilityWindow (rule RAN_DURING, not FIRST_PUBLICATION, since the organizer wording is "undertaken between" not "first published"). Word limit: entries must not exceed 1000 words, excluding company information/summary and the questions already printed in the form. Rule: one Word or PDF entry form per submission; multiple entries need multiple separate forms, each with the correct category ticked. Title format required: "Agency Name & Client Name - Campaign/Product/Tool/Website Name", or "Company/Team Name" for agency/team awards. Judges score the entry form only; supporting documents are optional, should only support claims already in the form, and are described by the organizer as "not an extension of it". Historical open window: no distinct "entries open" announcement post was found on the first two of fourteen pages of ukagencyawards.co/news (read 14 Sep 2026); those pages carry agency shortlist/winner stories dated Jul-Nov across cycles, not an opening announcement, so this is recorded as "open date not found" rather than invented. Also note: /the-event/ carries a "Dates for your calendar" widget showing an "18 June 2026 Extended Deadline", which conflicts with the Final Deadline of 11 Jun 2026 stated plainly and repeatedly on /entry-essentials/ and /help/; treated as a stale marketing widget, not acted on. Source: ukagencyawards.co/entry-essentials/, /help/, /the-event/, /categories/, /judges/, all read 14 Sep 2026. ORGANIZER SOURCE CONFLICT, recorded not resolved (QB, 14 Sep 2026): /entry-essentials/ and /help/ both state the Final Deadline was Thu 11 Jun 2026 and /help/ adds "Any entries after this date will only be accepted at the discretion of the awards team"; the "Dates for your calendar" list on /the-event/ shows "18 June 2026 Extended Deadline" with no fee named for it. finalDate keeps 11 Jun 2026 because it is the published Final Deadline on two pages; 18 Jun is carried here as a possible late extension. Ask the organizer before quoting either as the 2026 close. JUDGING SESSION: 15 Jul 2026 (stored as juryDate). SHORTLIST ANNOUNCEMENT: 17 Jul 2026, a separate field, not stored in a date column. Both from the same /the-event/ calendar. Supporting documents: up to three per entry, each under 2MB (/help/). Budget: judges prefer real numbers or brackets such as "20K to 50K" over percentages (/help/). DEVIATION FROM BRIEF: region is stored as \'Europe\', not \'United Kingdom\' as instructed, because ShowDeadline.region is a closed union type (Global | APAC | MENA | China | Europe | Australia | North America) with no United Kingdom member; \'United Kingdom\' would fail tsc --noEmit. Europe is the nearest valid value; PRCA UK Awards elsewhere in this file instead uses \'Global\' for a UK show, so there is no fixed convention to match.',
    eligibilityWindow: { start: '2025-02-01', end: '2026-06-30', rule: 'RAN_DURING', source: 'ukagencyawards.co/entry-essentials/ and the organizer 2026 entry form, checked 14 Sep 2026: "Entries should relate to work undertaken between February 2025 - June 2026." Classified RAN_DURING: "undertaken between" describes work carried out at any point in the window, not a first-publication date.' },
    confidence: 'verified', lastVerified: '2026-09-14',
  },

  {
    show: 'Mumbrella Awards', region: 'Australia',
    finalDate: '2027-02-12', juryDate: '2027-03-10', ceremonyDate: '2027-05-05',
    earlyBird: '5 Feb 2027 (First entry deadline; fee effect not stated on the page)', standard: '12 Feb 2027 (Final entry deadline)', final: '12 Feb 2027 (Final entry deadline, 2027 cycle)', ceremony: '5-6 May 2027, Carriageworks, Sydney (two Awards nights, part of Mumbrella360)',
    note: '2027 cycle, mumbrella.com.au/mumbrellaawards (Key dates), checked 17 Nov 2026: entries open; first entry deadline 5 Feb 2027; final entry deadline 12 Feb 2027 (finalDate); shortlist announcement 10 Mar 2027 (juryDate); live judging day 4 May 2027; event and Awards nights 5-6 May 2027, Carriageworks, Sydney (ceremonyDate holds the first night). Now part of Mumbrella360; 47 categories, 14 new. The 2027 eligibility window is in the Call for Entries PDF, not read this pass, so the 2026 eligibilityWindow is removed rather than carried into the wrong cycle (2026 window: 7 Mar 2025 to 6 Mar 2026, RAN_DURING). Prior note follows. Added 14 Sep 2026 (SHORTLIST Q4 SHOW BUILD, SESSION 5). CANONICAL NAME IS THE FLAGSHIP SHOW ONLY: Mumbrella runs several separate programmes (Mumbrella Awards, Mumbrella Publish Awards, Mumbrella Travel Marketing Awards, CommsCon Awards); this row is the flagship Mumbrella Awards ONLY, confirmed live at mumbrella.com.au/mumbrellaawards, 14 Sep 2026. 2026 cycle CLOSED: the live page states "Entry submissions have now closed." FIRST ENTRY DEADLINE 6 Mar 2026 and FINAL ENTRY DEADLINE 13 Mar 2026 are two separate published deadlines; whether 6 Mar carries its own fee effect is NOT stated on the live page or in the 25-page 2026 Call for Entries PDF (MUM26-Awards-Call-for-Entries-V3.pdf, read 14 Sep 2026) as far as this session could extract, so it is recorded here as First Entry Deadline, fee effect not published. finalDate holds the Final Entry Deadline (13 Mar 2026). SHORTLIST ANNOUNCEMENT 14 Apr 2026 is a separate field, not stored in a date column. juryDate holds the Live Judging Day, 21 May 2026, Hilton Sydney: shortlisted entrants present in person to the jury (organiser\'s own wording: "you will take part in the live judging day"). ceremonyDate 23 Jul 2026: the page\'s own title and countdown call the venue "Sydney Event Centre", 80 Pyrmont St, Pyrmont NSW 2009, while a separate paragraph on the same page calls it "The Star Sydney" -- both names are printed by the organiser for the same address; both are kept here rather than picking one. ELIGIBILITY WINDOW is a distinct field from the deadline: the 2026 Call for Entries PDF states "The judging period covers the 12 months from March 7, 2025, March 6, 2026" and separately "All entries must demonstrate excellence achieved during the judging period" -- classified RAN_DURING, not FIRST_PUBLICATION, since the organiser\'s own verb is "achieved during" a window, not a first-air date; see eligibilityWindow. CATEGORY COUNT: the organiser states "Across 36 categories" on the live page; the live page\'s own category list actually prints 37 named awards across five groups (Campaign Excellence 5, Craft and Innovation 6, Specialist Disciplines 9, Agency and Team Awards 13, Culture and Values 4), because Holdco of the Year is printed twice on the page each time flagged "AGGREGATE SCORE ONLY" -- it is not a category anyone enters, so 37 minus Holdco reconciles to the organiser\'s own 36; SHOW_CATEGORIES below carries the 36 enterable names and Holdco is recorded here in prose only. SCORING FRAMEWORK (2026 Call for Entries PDF, page headed "Scoring Framework", read 14 Sep 2026): a standardised three-pillar model, Idea / Execution / Effectiveness, split Idea 30% / Execution 30% / Effectiveness 40% for the default (campaign, specialist-discipline) categories; "For creative craft categories: Idea 40%, Execution 50%, Effectiveness 10%", applying to the six Craft and Innovation categories. The organiser\'s own PDF adds, on the same page: "For agency, culture and leadership categories, specific scoring frameworks are outlined within each section" -- meaning the 13 Agency and Team and 4 Culture and Values categories each carry their own distinct criteria text inside the PDF\'s per-category pages (pages 4-23). DISCLOSED GAP: this session\'s PDF renderer (a cross-origin, canvas-only viewer with no accessible text layer) could not extract that per-category guidance text at reliable resolution, so show_profiles below carries ONLY the single default row (the published campaign-band split, cited above) rather than a dedicated row per category the way the UK Agency Awards build (Session 4) did; the craft split and the per-agency/culture frameworks are recorded here in prose, sourced and page-numbered, for whoever re-runs the PDF extraction. AI DISCLOSURE (Scoring Framework page, quoted): "Entrants must disclose any use of AI tools or technologies in the creation, production, or optimisation of their work. This ensures transparency and allows judges to consider creative intent and technological execution appropriately." SECOND-ROUND JUDGING SCOPE, ORGANISER SOURCE CONFLICT recorded not resolved: the live mumbrellaawards page\'s general prose implies every shortlisted entrant proceeds to the live judging day; a dated Mumbrella news article ("A fresh approach: why winning a Mumbrella Award will mean even more in 2026", Cat McGinn, 27 Nov 2025, the ENTRIES-OPEN announcement) instead names six specific groups that get a second, face-to-face round in 2026: "PR, emerging agency, experiential and promo marketing, independent, full-service and specialist agency categories" -- with a jury of "more than 100 senior marketers, CMOs and industry leaders" doing first-round shortlisting. Both are organiser sources; neither is picked here. JURY: chair Thomas Barta (quoted message to judges on the live page); about 28 jurors carry individual photo profiles on the page, and a further, much longer plain-text list (roughly 140 names, mostly client-side marketing/brand leaders with a small number of marketing-consultancy figures such as TrinityP3 and Navigare) is published via an expandable "VIEW THE FULL LIST OF JURORS" panel -- consistent with the Nov 2025 article\'s "more than 100" figure; Industry Leader of the Year carries an added live component at Mumbrella360 with "a limited all-of-industry vote forming part of the final outcome" (Nov 2025 article). ENTRIES OPENED 27 Nov 2025 per the same article ("Entries for the Mumbrella Awards 2026 open today"). FEE: NOT STORED. The entry portal (2026-entry-mumbrella.awards-portal.com.au) returns "Sorry, event closed" as of 14 Sep 2026; the 2026 Call for Entries PDF\'s own "THE SMALL PRINT" pages (24-25) could not be read at legible resolution through this session\'s PDF renderer. A general web search surfaced a secondary, non-organiser-sourced figure (~$529 AUD + GST standard, +$100 AUD late) that this session could NOT independently verify against a primary Mumbrella page or document, so per the research-integrity standard it is named here and NOT promoted to ENTRY_FEES. 2027 CYCLE: NOT PUBLISHED anywhere on the organiser site as of 14 Sep 2026 (checked live page and web search); no 2027 date is invented. Source: mumbrella.com.au/mumbrellaawards, the 2026 Call for Entries PDF (mumbrella.com.au/wp-content/uploads/2026/01/MUM26-Awards-Call-for-Entries-V3.pdf), and mumbrella.com.au/why-winning-a-mumbrella-award-should-mean-more-in-2026-908706, all read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-11-17',
  },

  {
    show: 'B&T Awards', region: 'Australia',
    finalDate: '2026-09-04', juryDate: '2026-11-05', ceremonyDate: '2026-11-27',
    earlyBird: 'No early-bird ENTRY tier published; "Last Chance To Get Early Bird Tickets" (29 Sep 2026) is a ceremony-ticket price boundary, not an entry fee tier',
    standard: 'On Time Entries Close 28 Aug 2026, $499 AUD + GST per entry',
    final: '4 Sep 2026, Late Entries Close, $699 AUD + GST per entry (hard final cutoff; 2026 cycle; 2027 cycle not yet published)',
    ceremony: '27 Nov 2026, Hordern Pavilion, Sydney (21st anniversary), Awards Night',
    note: 'Added 14 Sep 2026 (SHORTLIST Q4 SHOW BUILD, SESSION 5). Organiser The Misfits Media Company (also runs Cairns Crocodiles); B&T is the trade masthead and co-organiser. 2026 cycle CLOSED: both bandtawards.com.au and the 2026 Criteria PDF (bandtawards.com.au/pdf/BTA_2026_CRITERIA.pdf) agree on the full ladder, both read 14 Sep 2026. ENTRIES OPEN Monday 15 Jun 2026. ON TIME ENTRIES CLOSE Friday 28 Aug 2026, $499 AUD + GST per entry (used as standard). LATE ENTRIES CLOSE Friday 4 Sep 2026, $699 AUD + GST per entry -- the hard final cutoff, held in finalDate. There is NO early-bird ENTRY fee tier: a separate field, "Last Chance To Get Early Bird Tickets", Tuesday 29 Sep 2026, is a CEREMONY TICKET price boundary, not an entry fee tier, and is not stored as an entry date. FINALISTS ANNOUNCED splits by award family and both dates are distinct from finalDate: Campaign Awards finalists Wednesday 30 Sep 2026, Agencies of the Year & Leadership and Marketing Awards finalists Thursday 1 Oct 2026. LIVE JUDGING DAY Thursday 5 Nov 2026, Sydney (juryDate) -- in-person attendance is organiser-mandatory ("Teams will not be allowed to present virtually") for all Agency of the Year finalists and for the categories the Criteria PDF marks with an asterisk: Marketing Team of the Year, Marketing Technology Company of the Year, People & Culture (both employee-count bands), Sales Team of the Year. Each finalist gets 30 minutes: 20 minutes presenting, 10 minutes Q&A. AWARDS NIGHT Friday 27 Nov 2026, Hordern Pavilion, Sydney -- the 21st anniversary edition (ceremonyDate). ELIGIBILITY WINDOW is a distinct field from the deadline: Criteria PDF states "Examples of work must have been active in market during this period: 15 August 2025 - 14 August 2026" -- classified RAN_DURING (the organiser\'s own verb is "active in market during", a window the work ran within, not a first-air date); see eligibilityWindow. CATEGORY COUNT: 48 named awards across three groups (Agency of the Year 18, Campaign of the Year 16, Leadership & Marketing 14); B&T\'s Agency of the Year - The Grand Prix is explicitly "awarded by B&T to one of the winners from the Agency of the Year categories" and "cannot be entered", so SHOW_CATEGORIES below carries the 47 enterable names and the Grand Prix is recorded here in prose only (same treatment as Mumbrella\'s Holdco of the Year). SCORING BANDS (Criteria PDF, read 14 Sep 2026), THREE DISTINCT BANDS, not one: (1) Campaign of the Year default, 15 of 16 categories -- Insight & Strategy 30%, Execution 30%, Effectiveness 40%, max 1,000 words unless stated; (2) Best Sponsorship Campaign is the ONE override in that group -- Insight & Strategy 50%, Effectiveness 50%; (3) Agency of the Year, all 17 enterable categories share ONE scoring rubric -- Case study 1: 10%, Case study 2: 10%, Body of work: 20%, Agency culture: 20%, Commercial success: 20%, Impact and momentum: 20% (PDF max 20 pages incl. CFO letter); (4) Leadership & Marketing, 14 categories, EACH its own distinct weighting published in full per-category in the PDF (Bravery 30/40/30; Diversity 40/40/20; Planet 40/40/20; Content Marketing Strategy 25/25/25/25; Digital Services 30/30/40; Digital Transformation 30/30/40; Media Platform 30/20/30/20; Retail Media Network 30/25/25/20; Data-Driven Marketing 30/40/30; Marketing Team of the Year 25/25/50; Marketing Technology Company of the Year 30/30/40; People & Culture (both bands) 10/20/20/20/30; Sales Team of the Year 40/30/30). SUBMISSION MECHANICS common to all: CFO-signed accuracy letter required, all entries auditable at random, mandatory video attachment (publicly downloadable, no login-walled links), max 10 supporting pieces, 300-word public summary collected separately, landscape A3 presentation board for live judging (not scored). JURY composition: senior brand marketers, explicitly excluding media-owner staff and any judge from a directly competing agency on that panel; NDA required; conflicted judges recuse. No published requirement to disclose entrant use of AI tools in preparing a submission (checked Key Info, Submission Requirements and Judging sections of the Criteria PDF, 14 Sep 2026) -- Best Tech & AI Campaign judges AI as the campaign\'s SUBJECT MATTER, which is a different thing from an AI-use disclosure rule, and is not conflated with one here. 2027 cycle: NOT PUBLISHED as of 14 Sep 2026; no 2027 date is invented. Source: bandtawards.com.au and the 2026 Criteria PDF, both read 14 Sep 2026.',
    eligibilityWindow: { start: '2025-08-15', end: '2026-08-14', rule: 'RAN_DURING', source: 'B&T Awards 2026 Criteria PDF (bandtawards.com.au/pdf/BTA_2026_CRITERIA.pdf), read 14 Sep 2026: "Examples of work must have been active in market during this period: 15 August 2025 - 14 August 2026." Classified RAN_DURING: "active in market during" bounds a window the work ran within, not a first-publication date.' },
    confidence: 'verified', lastVerified: '2026-09-14',
  },

  {
    show: 'Cairns Crocodiles Awards', region: 'Australia',
    finalDate: '2027-03-26', juryDate: '2027-04-21', ceremonyDate: '2027-05-27',
    earlyBird: 'Early Bird Entries Close 12 Mar 2027, $755 AUD + GST per entry',
    standard: 'On Time Entries Close 19 Mar 2027, $855 AUD + GST per entry',
    final: '26 Mar 2027, Late Entries Close, $955 AUD + GST per entry (2027 cycle)',
    ceremony: '27 May 2027, Cairns Convention Centre, Awards Ceremony',
    note: '2027 cycle, cairnscrocodiles.com/cairns-crocodiles-awards/ (Key dates and entry tiers), checked 17 Nov 2026: entries open Wed 23 Sep 2026; Early Bird close Fri 12 Mar 2027 ($755 AUD + GST); On Time close Fri 19 Mar 2027 ($855); Late close Fri 26 Mar 2027 ($955) (finalDate); finalists Wed 21 Apr 2027 (juryDate); live judging Mon 24 May 2027; Awards Ceremony Thu 27 May 2027, Cairns Convention Centre. Festival 25-27 May 2027. Prior (2026) cycle: late close 24 Mar 2026, ceremony 14 May 2026. Prior note follows. Added 14 Sep 2026 (SHORTLIST Q4 SHOW BUILD, SESSION 5). Organiser The Misfits Media Company (also runs B&T Awards). 2026 cycle CLOSED: cairnscrocodiles.com/cairns-awards-2026/ and the 2026 Criteria PDF (cairnscrocodiles.com/pdf/2026/CCA_2026_CRITERIA.pdf), both read 14 Sep 2026, AGREE on the full entry ladder (a third-party B&T news article\'s \'22 Mar 2026\' late-close figure does not match either organiser source and is not used). Entries Open Wed 24 Sep 2025. Early Bird Entries Close Tue 10 Mar 2026, $755 AUD + GST per entry. On Time Entries Close Tue 17 Mar 2026, $855 AUD + GST per entry (used as standard). Late Entries Close Tue 24 Mar 2026, $955 AUD + GST per entry -- the hard final cutoff, held in finalDate. Finalists Announced Mon 20 Apr 2026 (separate field, not a stored date column). Live Judging Monday 11 May 2026, Cairns Convention Centre (juryDate). Awards Ceremony Thursday 14 May 2026, Cairns Convention Centre (ceremonyDate). ORGANISER SOURCE CONFLICT, recorded not resolved: the live award page states the judging period as "7 March 2025 - 6 March 2026"; the 2026 Criteria PDF states "1 January 2025 - 6 March 2026" for the same judging period -- both are organiser sources, both read 14 Sep 2026, and this row does not pick between them; eligibilityWindow below uses the PDF\'s wider 1 Jan 2025 start with this conflict noted in its own source field. 2027 cycle: the 2027 FESTIVAL dates are published (25-27 May 2027, cairnscrocodiles.com), but no 2027 AWARDS entry ladder is published as of 14 Sep 2026; no date is invented. CATEGORY COUNT: 35 categories across three groups (Craft 11, Campaign 20, Regional Campaign of the Year 4), eight of them new or updated for 2026 (AI Craft, Branded Content, Radio & Audio Craft, AI Innovation Campaign, Automotive Campaign, Beauty/Lifestyle & Fashion Campaign, Entertainment Campaign, Healthcare & Wellness Campaign, Retail Media Campaign, Social & Content Creator Campaign, and all four Regional Campaign of the Year awards -- the live page\'s own \'"eight new categories"\' line names AI Craft, AI Innovation, Automotive, Retail Media and the four Regional Campaign of the Year awards specifically). NO SINGLE SHARED SCORING MODEL: unlike Mumbrella and B&T, Cairns Crocodiles publishes a BESPOKE scoring table per category in the Criteria PDF (distinct criteria labels, word limits and percentage splits per category) -- there is no \'unless otherwise specified\' shared default anywhere in the PDF. DISCLOSED GAP: this session fully read and built dedicated show_profiles rows for only 2 of 35 categories (AI Craft: Challenge/Context/Objectives 20%, Technical Approach & Composition 40%, Engagement & Impact 40%; Branded Content: Why This Entry Is Worthy 10%, Challenge/Context/Objectives 15%, Insights & Strategy 20%, Execution & Audience Engagement 25%, Results & Business Impact 30%) -- the remaining 33 categories\' bespoke rubrics sit unread in this session\'s saved fetch of the Criteria PDF and are flagged as a follow-up, not a guess. The NULL-pattern default show_profiles row below is a DATA-COMPLETENESS PLACEHOLDER ONLY (no invented weights) precisely because no shared model exists to default to. AI DISCLOSURE: no published requirement to disclose entrant AI tool use found on the pages read this pass; AI Craft itself judges AI as the work\'s PRODUCTION METHOD (\'rewards beautifully crafted AI films, rather than the use of AI technology to provide insights, strategy, targeting and other campaign capabilities\', organiser\'s own wording), a different thing from an AI-use disclosure rule. Media Crocodile wins count towards agencies\' RECMA scores (live page, organiser\'s own wording). Source: cairnscrocodiles.com/cairns-awards-2026/ and the 2026 Criteria PDF (cairnscrocodiles.com/pdf/2026/CCA_2026_CRITERIA.pdf), both read 14 Sep 2026.',
    eligibilityWindow: { start: '2025-01-01', end: '2026-03-06', rule: 'RAN_DURING', source: '2026 Criteria PDF (cairnscrocodiles.com/pdf/2026/CCA_2026_CRITERIA.pdf), read 14 Sep 2026: "Examples of work must have been active in market during this period: 1 January 2025 - 6 March 2026." ORGANISER SOURCE CONFLICT: the live award page (cairnscrocodiles.com/cairns-awards-2026/, read 14 Sep 2026) instead states "7 March 2025 - 6 March 2026" for the same window -- both are organiser sources; this field uses the PDF\'s wider start date and records the live page\'s narrower one here rather than picking. Classified RAN_DURING: "active in market during" bounds a window the work ran within, not a first-publication date.' },
    confidence: 'verified', lastVerified: '2026-11-17',
  },
  {
    show: 'SoMo Borac', region: 'Europe',
    finalDate: '2026-09-23', juryDate: '', ceremonyDate: '2026-10-23',
    earlyBird: 'Standard tier by 1 Sep 2026, EUR 165 per work (this tier has already lapsed as of this 14 Sep 2026 build)',
    standard: 'Late tier 2-23 Sep 2026, EUR 215 per work (the tier currently in effect)',
    final: '23 Sep 2026, 23:59, entry close (hard cutoff; single close date, the "early/late" split above is a fee-tier boundary inside one open window, not two deadlines)',
    ceremony: '23 Oct 2026, Tvornica Kulture, Zagreb (combined conference + awards ceremony, one day)',
    note: 'SHORTLIST Q4 SHOW BUILD, SESSION 6 (Croatia), added 14 Sep 2026, QB-reviewed and approved go 14 Sep 2026 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md). Full branded 2026 name: "SoMo Borac powered by Aleph 2026." ORGANIZER ENTITY: not published on the organizer\'s site; HUDI is shown as the Media-track co-organizer (jury page names HUDI-affiliated Croatian digital publishers, e.g. Tportal, Netokracija, HRT, Lider Media, Novi list, Index, Nova TV, Hanza Media, Styria Hrvatska); "powered by Aleph" is the title sponsor, not the organizer. THIS IS THE ONLY ONE OF THE FIVE SESSION 6 CROATIA SHOWS WITH AN OPEN, LIVE 2026 CYCLE as of 14 Sep 2026: entries close 23 Sep 2026, 23:59 ("Rok za prijavu je 23.9.2026. do kraja dana (23:59h)", somoborac.com/uvjeti-prijave-2026, read 14 Sep 2026). Eligible work: created 1 Sep 2025 - 23 Sep 2026 (category-specific extensions push some categories\' eligible-work start back to 1 Jan 2025). FEES per work: EUR 165 through 1 Sep 2026 (lapsed as of this build), EUR 215 from 2 Sep through the 23 Sep 2026 close; buy-4-get-1-free; Special Mention by Aleph is a free direct entry. VAT/PDV TREATMENT NOT STATED on the rules page (verbatim gap; every HURA/IAB Croatia show in this batch explicitly says "+ PDV", this organizer does not say either way) -- do not assume inclusive or exclusive. SHORTLIST published "najkasnije sedam dana prije svečane dodjele" (at latest 7 days before the ceremony, i.e. on or before approx. 16 Oct 2026) -- no fixed date is published, so juryDate is left blank rather than computed and stored as if organizer-stated. SoMo Media video-if-not-submitted-with-entry deadline: 19 Oct 2026 (separate field, not stored in a date column). CEREMONY 23 Oct 2026, Tvornica Kulture, Zagreb -- a combined conference + awards event on a single day, unlike the HURA/IAB shows which run inside the separate multi-day Dani komunikacija festival in Rovinj. CATEGORY COUNT (QB decision 4, 14 Sep 2026): 18 = the 12 scored SoMo Advertising categories + the 5 scored SoMo Media categories + Special Mention by Aleph (a free, direct-entry bonus award). SoMo Grand Prix and HUDI North Star are NON-ENTRY: Grand Prix is chosen by the jury from the best-scored SoMo Advertising entries with no separate submission, and HUDI North Star is a free HUDI-members-only nomination, not a paid/direct entry -- both are recorded here in prose only and excluded from SHOW_CATEGORIES, the same treatment Mumbrella gives Holdco of the Year and B&T gives its Grand Prix. JUDGING: three scored criteria of equal weight in every category except two -- "U svim kategorijama svaka ocjena nosi jednaku težinu. Ocjenjuju se: Originalnost i kreativnost -- Kvaliteta izvedbe -- Rezultati" (Originality & creativity, Quality of execution, Results, each equal weight) -- EXCEPT SoMo Growth and SoMo Video Impact, both of which publish "Rezultati čine čak 70% ukupne ocjene, dok se preostalih 30% odnosi na inovativne elemente" (Results 70%, remaining innovative elements 30%). Two judging rounds: round 1 individual scoring forms the shortlist; round 2 selects three finalists per category (gold/silver/bronze-style large/small statuette). JURY: SoMo Advertising jury president Tihana Sedlar Krauz (Hrvatski Telekom); ~38 additional members spanning Croatia, Slovenia, Serbia, Bosnia & Herzegovina, North Macedonia and Montenegro, the broadest regional jury spread of the five Session 6 shows, split into four expertise groups each judging categories close to their specialism. SoMo Media jury president Mirela Hegediš Horvat (Tportal, HUDI); ~20 additional members, predominantly Croatian digital publishers via HUDI plus regional media reps. CUSTOMER-CONTEXT NOTE, not a rules source: Davor Bruketa (Bruketa&, the customer\'s own agency founder) sits on the 2026 SoMo Advertising jury. GEO_SCOPE: the database row uses \'regional\'; the organizer\'s own rule admits work for any market in the Adriatic region. Source: somoborac.com (homepage, /uvjeti-prijave-2026/, /o-nama/, /ziri/), all read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-09-14',
  },
  {
    show: 'Effie Awards Croatia', region: 'Europe',
    finalDate: '2026-02-20', juryDate: '', ceremonyDate: '2026-05-09',
    earlyBird: 'Early entry 11 Dec 2025 - 16 Jan 2026, EUR 360 + PDV standard / EUR 310 + PDV HURA members per project per category',
    standard: 'Standard entry 17 Jan - 2 Feb 2026, EUR 570 + PDV / EUR 510 + PDV HURA members',
    final: 'Late entry 3 Feb - 20 Feb 2026, EUR 770 + PDV / EUR 710 + PDV HURA members (entry close; three fee tiers inside one continuous window, not three deadlines; payment hard deadline separately 10 Mar 2026)',
    ceremony: '9 May 2026, Dani komunikacija festival main stage, Rovinj (per QB decision 8, Davor Cosic\'s "December open, late February close, Rovinj in May" timing is roughly right for this show specifically)',
    note: 'SHORTLIST Q4 SHOW BUILD, SESSION 6 (Croatia), added 14 Sep 2026, QB-reviewed and approved go 14 Sep 2026 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md), QB decisions 1 and 3. Organizer, quoted from the 2026 Entry Kit: "ORGANIZATOR EFFIE AWARDS CROATIA I VLASNIK LICENCE EFFIE NATJECANJA ZA HRVATSKU JE HRVATSKA UDRUGA DRUŠTAVA ZA TRŽIŠNO KOMUNICIRANJE (HURA!)" -- HURA holds the Effie Worldwide license for Croatia and runs it as one of five awards inside the Dani komunikacija (DK) festival. QB independently re-fetched the Entry Kit PDF and confirmed every date, fee and weight below verbatim; this dossier holds with no QB corrections. QUALIFYING PERIOD 20 Aug 2024 - 20 Feb 2026 ("NA NATJECANJU MOGU SUDJELOVATI SVI PROJEKTI I KAMPANJE KOJI SU SE PROVODILI U HRVATSKOJ U PERIODU OD 20. 8. 2024. DO 20. 2. 2026. GODINE"), except Long-Term Effectiveness, whose results must date back to at least 20 Feb 2023. ENTRY SYSTEM opens 7 Jan 2026 at effie.hr (2026 Entry Kit; this session did not visit the live portal). PAYMENT hard deadline 10 Mar 2026 -- entries unpaid by then are dropped, a separate deadline from the 20 Feb 2026 entry close. FEES are per project per category (a project entered in up to 4 categories -- 1 Product/Service + up to 3 Special, or 4 Special -- pays per category); 30% discount on each category beyond the first; a further 30% discount for an agency\'s first entry in 3 years. CATEGORY COUNT CORRECTED THIS BUILD: the Phase 1 dossier\'s own header read "13 Special categories" but the Entry Kit\'s own Special-categories list (verbatim, both archived in SOURCE-Effie-Awards-Croatia-EntryKit-2026-raw.txt) actually names 16 items -- Lansiranje proizvoda/usluge, Inovacije u marketingu i poslovanju, Dugorocna ucinkovitost, Korporativna reputacija i odnosi s javnoscu, Niskobudzetne kampanje, Business-to-Business, Umjetna inteligencija (AI), David vs. Golijat, Engaged Community, Brand iskustvo, Influencer Marketing, Drustveni mediji, Medijska strategija, Data-driven, Opce dobro, Zastita okolisa -- so the true total is 13 Product/Service + 16 Special = 29 categories, not the 26 this session\'s own Phase 1 materials assumed. Checked: no organiser-stated "13" or "trinaest" count for the Special group exists anywhere in the archived source; the miscount was this session\'s own arithmetic error at dossier time, not an organiser discrepancy, and is corrected here, not carried forward. JUDGING: four weighted written parts, all organiser-published and verbatim quoted in the source archive -- Part 1 Strateski izazov, kontekst i postavljeni ciljevi 23.3%; Part 2 Uvid (insight) i strateska ideja 23.3%; Part 3 Realizacija ideje 23.3%; Part 4 Rezultati 30% (sums to 100%). Every claim in the written entry requires a specific, verifiable, cited source -- disqualification-grade, not a suggestion. Effie is explicitly BLIND: no agency names or logos may appear anywhere jury-facing -- also disqualification-grade. Submission: written case, video summary (max 3 min, 4 min for Long-Term Effectiveness), 2-3 creative visuals, a public summary (max 90 words), an effectiveness statement (max 15 words), logos and credits. Judged in two rounds by senior Croatian marketing professionals, client-side plus creative/media/digital/research agency reps; gold/silver/bronze thresholds set by Effie Worldwide guidance after judging (0-4 winners per tier per category); Grand Prix Effie goes to the single highest-scoring entry across the whole competition, Long-Term Effectiveness entries excluded from Grand Prix eligibility. NO JURY ROSTER OR JURY PRESIDENT published in the Entry Kit or on the landing page, unlike IdejaX, MIXX and BalCannes -- recorded as a gap, not inferred. ELIGIBILITY: work run in Croatia during the qualifying period; whether entrants must be agencies or whether client/in-house submissions are accepted is not stated as explicitly as the other three HURA rulebooks -- left unconfirmed, not assumed either way. ALIASES (QB decision 3): only Croatia-specific forms added (\'effie croatia\', \'effie awards croatia\', \'effie hrvatska\', \'hura effie\', \'effie hr\'); the existing \'effies\'/\'effie awards\' rows routing to \'Effie APAC\' are UNTOUCHED per the QB\'s explicit instruction -- flagged, not silently left: a bare "Effie" SHOW_KEYWORD_MAP entry still routes to Effie APAC and this is a known routing gap for a future pass, not resolved here. Source: danikomunikacija.com/about, danikomunikacija.com/awards/effie, and the 2026 Entry Kit PDF, all read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-09-14',
  },
  {
    show: 'MIXX Awards Croatia', region: 'Europe',
    finalDate: '2026-02-13', juryDate: '2026-04-15', ceremonyDate: '2026-05-09',
    earlyBird: 'No distinct early-bird tier; standard entry deadline runs through 13 Jan 2026, EUR 145 + PDV (HURA/IAB Croatia members) / EUR 195 + PDV (non-members)',
    standard: 'Same standard window as above, through 13 Jan 2026, 23:59 (only two fee tiers exist for this show: standard and late)',
    final: 'Late entry deadline through 13 Feb 2026, 23:59, EUR 245 + PDV (members) / EUR 295 + PDV (non-members) -- entry close; payment separately due 26 Feb 2026, before judging starts',
    ceremony: '9 May 2026, Dani komunikacija festival main stage, Rovinj (inside the festival\'s own advertised 7-10 May 2026 window; IdejaX\'s was 8 May)',
    note: 'SHORTLIST Q4 SHOW BUILD, SESSION 6 (Croatia), added 14 Sep 2026, QB-reviewed and approved go 14 Sep 2026 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md), QB decision 6. Full branded 2026 name: "MIXX Awards Croatia 2026 powered by Admixer Media." ORGANIZER: IAB Croatia (Interactive Advertising Bureau Croatia), running under IAB\'s international MIXX license -- distinct from HURA (the licensee behind Effie, IdejaX and BalCannes), though co-produced inside the same Dani komunikacija festival and administered through the same awards@danikomunikacija.com inbox and the same two named staff (Eva Trstenjak, Monika Bogdanic, both HURA staff per their email domains). QUALIFYING PERIOD 17 Feb 2025 - 13 Feb 2026 ("Na natjecanju MIXX Awards Croatia 2026 mogu se natjecati svi projekti koji su realizirani od 17. veljace 2025. do 13. veljace 2026. godine"). JUDGING TIMELINE: Round 1 (finalist selection, written entry only) 3-18 Mar 2026; finalist video due end of day 10 Apr 2026; Round 2 (winner selection, live/joint session) 15 Apr 2026, stored as juryDate -- the closest analog to a jury/results date this show publishes. FEES per entry (per category if the same work enters multiple categories): standard through 13 Jan 2026 EUR 145/195 (member/non-member) + PDV; late through 13 Feb 2026 EUR 245/295 (member/non-member) + PDV; a "3+1" offer gives a fourth entry free for three entered within the stated windows. CATEGORIES: 20 total across 4 groups, verified against the rulebook\'s own list with no internal discrepancy (unlike IdejaX) -- Group I Kampanje/Campaigns (agency-entrants only, 6), Group II Alati/Platforme Tools-Platforms (agencies/startups/similar, 10), Group III Export (agencies/startups/similar, 2, explicitly exempt from the domestic-market-run requirement), Group IV Publisher (publisher/media entrants only, 2). Top award "Best in Show" goes to the single highest-average-scoring entry across the six Group I categories; that entry forfeits its own category win, which passes to the next-best entry. JUDGING: written case with hard character limits per component -- Ciljevi/Objectives 300 chars (unscored, context only), Strategija/Strategy 800 chars, Izvedba/Execution 800 chars, Rezultati/Results 1050 chars, Kreativnost/Creativity 500 chars -- tighter and more segmented than Effie\'s word-based limits; Shortlist guidance for this show should reflect the character-count structure specifically. PUBLISHED DEFAULT WEIGHTING (QB decision 6, verbatim from the rulebook): "svaka od njih nosi 25% ukupne ocjene: 1) Strategija, 2) Izvedba, 3) Kreativnost i 4) Rezultati" -- Strategy, Execution, Creativity and Results each 25% by default. THE RULEBOOK ALSO STATES the jury MAY weight one component higher for a specific category at its own discretion, but does not publish which categories (if any) get a different weighting this cycle -- stored here as a disclosed default, not a guaranteed per-category truth, per QB decision 6. Two judging rounds: Round 1 each juror gives one holistic score 1-5 in 0.5 increments, top 5 per category become finalists, minimum finalist threshold 3.2 (ties both advance); Round 2 each juror scores the 4 weighted components 1-5 (0.5 increments), the component average is that juror\'s overall score, and the category\'s top entry needs a minimum average of 3.25 or NO AWARD is given in that category at all -- a real no-award mechanism. High and low outlier scores dropped per entry. JURY: 2026 jury president Nebojsa Grbacic (Cvoke), selected by the Organizing Committee (Dunja Ivana Ballon, Nela Fegic Moguljak, Mario Francesevic, Nebojsa Grbacic, Djuro Korac, Lucija Potocnik, Sasa Skoric); the broader jury roster beyond president/committee is not individually named in the rulebook -- a disclosed gap, not inferred. ELIGIBILITY: entrant must be a company registered in Croatia; Group I is agency-entrants only, Group II/III open to agencies/startups/similar, Group IV publisher/media only; work must have run at least partly in the Croatian market EXCEPT Group III Export (explicitly exempt); adaptations of foreign campaigns barred unless substantially upgraded; "ghost" (invented-for-competition) projects barred, grounds for retroactive disqualification even after a win. Source: danikomunikacija.com/awards/mixx and the 2026 rulebook PDF (Pravilnik natjecanja MIXX Awards Croatia 2026), both read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-09-14',
  },

  {
    show: 'BalCannes', region: 'Europe',
    finalDate: '2026-01-23', juryDate: '', ceremonyDate: '2026-05-07',
    earlyBird: 'Regular fee deadline by 18 Dec 2025, EUR 225 + VAT (Best on Market / Best Branding & Rebranding / Best of Positive Change) or EUR 170 + VAT (Best in Channel)',
    standard: 'Same regular window as above, by 18 Dec 2025 (only two fee tiers exist: regular and late)',
    final: 'Late deadline by 23 Jan 2026, 23:59, EUR 325 + VAT / EUR 245 + VAT (Best in Channel) -- entry close (= call-for-entries close); payment separately due 9 Feb 2026',
    ceremony: '7 May 2026, Dani komunikacija festival main stage, Rovinj (inside the festival\'s own advertised 7-10 May 2026 window; IdejaX\'s was 8 May)',
    note: 'SHORTLIST Q4 SHOW BUILD, SESSION 6 (Croatia), added 14 Sep 2026, QB-reviewed and approved go 14 Sep 2026 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md), QB decision 7. ORGANIZER: HURA (same as Effie and IdejaX), run inside the Dani komunikacija (DK) festival, but BalCannes is REGIONAL, not national -- covers Bosnia and Herzegovina, Croatia, North Macedonia, Serbia and Slovenia, judged by juries drawn from all five markets. ELIGIBILITY PERIOD 23 Jan 2024 - 23 Jan 2026, a full 2-year window (longer than the HURA national shows\' roughly 1-year windows) -- per the Phase 1 dossier this is worth double-checking against a fresh Entry Guide in a future cycle since the source document\'s own Cloudinary path dates to 2022, suggesting the same base template gets reused year to year; not re-verified independently by the QB this pass, flagged as carried from Phase 1. CALL FOR ENTRIES closes 23 Jan 2026 (= late fee deadline, same date); regular fee deadline 18 Dec 2025 is a fee-tier boundary, not a second deadline. PAYMENT deadline 9 Feb 2026, 17 days after entry close, separate from it. CEREMONY 7 May 2026, Dani komunikacija festival main stage, Rovinj -- inside the festival\'s own advertised 7-10 May 2026 window (unlike IdejaX\'s 16 May date, flagged separately on that show\'s own row). FEES per entry, EUR + VAT: regular (by 18 Dec 2025) EUR 225 (Best on Market/Branding & Rebranding/Positive Change) or EUR 170 (Best in Channel); late (by 23 Jan 2026) EUR 325 / EUR 245. First-time entrants (no BalCannes entry in the past three years) get one entirely free entry; repeat entrants get a 3+1 (or 6+2, 9+3) free-entry ladder; the two offers are not combinable. DK2026 festival registration fee is explicitly separate from the BalCannes entry fee. CATEGORIES: 34 total across 4 tracks, verified against the Entry Guide\'s own list with no internal discrepancy (unlike IdejaX) -- Track I Best on Market (15), Track II Best in Channel (a NEW track this cycle, 12), Track III Best Branding & Rebranding (2), Track IV Best of Positive Change (an expanded track this cycle, 5, carries the new "Impact Prix" special award). JUDGING: two rounds run by THREE separate juries -- Agencies Jury, Advertisers Jury, and a Media Jury (the last exists solely to pick the Editor\'s Pick special award), a structural feature unique to BalCannes among the Session 6 shows. Round 1 (pre-selection): Agencies and Advertisers juries vote YES/NO per case; entries winning over 50% YES advance to the shortlist; disqualification proposals must be raised in Round 1, the Organizing Committee decides after the entrant responds. Round 2 (selection): each juror (Agencies + Advertisers) scores shortlisted cases 1-10; final rank = the average of both juries\' scores. THRESHOLDS (QB decision 7, organizer\'s own words, stored here and in scoring_emphasis): minimum threshold for gold is 6.5 points, minimum threshold for silver/bronze is 5.5 points -- a real no-award floor. Grand Prix and Impact Prix selection additionally use a top-3 preference list per juror, to break ties or score gaps under 0.5 points. Editor\'s Pick: the separate Media Jury scores shortlisted Track I and III projects 1-10 independently, narrows to a top 5, then discusses and majority-votes the winner. SELECTION CRITERIA (no numeric weights published), organizer\'s own words, matching IdejaX\'s framework almost verbatim: idea\'s creative relevance, idea\'s market relevance, idea\'s quality of execution. POINTS/SCORING TABLE (used for rankings, not judging weights): Grand Prix 30 pts, Impact Prix 25 pts, Editor\'s Pick 25 pts, Track I/III/IV gold/silver/bronze/finalist 20/10/5/1, Track II (Best in Channel) gold/silver/bronze/finalist 15/7.5/3.75/0.75 -- points tracked per-country as well as overall, feeding "Country\'s Leading Agency/Advertiser" certificates alongside overall Best Agency/Best Advertiser titles. Jury neutrality rule: only one representative per advertiser/agency/agency network may sit on the jury; jurors recuse from any case where they, their agency, or a sister agency/company in another market has an affiliation or interest. JURY: NO SINGLE JURY PRESIDENT is named for the Agencies/Advertisers juries (unlike MIXX\'s Nebojsa Grbacic) -- the Media Jury internally elects its own president (unnamed in the Entry Guide); the Agencies/Advertisers juries are described as a standing regional pool rather than a single annually-announced roster -- a disclosed gap, not inferred. BalCannes EXPERT COUNCIL (an advisory body, not the judging jury), named for the 2025 cycle: Brankica Jankovic (Aquarius Group, BiH), Amna Dzambic Brankovic (Via Media, BiH), Ejub Kucuk (MITA Group, BiH), Davor Bruketa (Bruketa&Zinic&Grey, CRO), Darko Bosnar (Imago Ogilvy, CRO), Luka Dubokovic (BBDO Zagreb, CRO), Natasa Bojanic (Leo Burnett Belgrade, SRB), Zarko Veljkovic (Jazavac i Utorak, SRB), Maja Radak (Fullhouse Ogilvy, SRB), Marko Vicic (Futura DDB, SLO), Vanja Kmet Zizmond (Povem, SLO), Ziga Anzlovar (McCann Ljubljana, SLO), Sofija Semenpeeva (Effectiva agency, MKD), Bojan Kocovski (McCann Skopje, MKD), Jelena Ivanovic (New Moment Skopje, MKD), Dejan Spirkoski (Saatchi&Saatchi Skopje, MKD). CUSTOMER-CONTEXT NOTE, not a rules source: Davor Bruketa (Bruketa&, the customer\'s own agency founder) sits on the BalCannes Expert Council. ELIGIBILITY: agencies (specialized or full-service) from the five markets that own the copyright to the submitted work; work must be client-ordered/approved/produced/paid, published/implemented in the eligibility window, real market activity; adapted international campaigns barred unless substantially upgraded for a local market; work must comply with local copyright and law; a previously-submitted case can only re-enter if significantly altered/improved; no entry-count limit per agency. GEO_SCOPE (QB decision 7): planner_facets below uses geo_scope \'regional\', the only one of the five Session 6 shows to do so, given the Entry Guide\'s explicit five-market structure and per-country award tracking. Source: danikomunikacija.com/awards/balcannes and the 2026 Entry Guide PDF (Entry-Guide-BalCannes-Awards-2026), both read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-09-14',
  },

  {
    show: 'IdejaX', region: 'Europe',
    finalDate: '2026-03-06', juryDate: '', ceremonyDate: '2026-05-08',
    earlyBird: 'Regular fee deadline through 9 Feb 2026, EUR 220 + PDV (Best on Market/Branding/Positive Change) or EUR 170 + PDV (Best in Channel); HURA members EUR 160 / EUR 130',
    standard: 'Same regular window as above, through 9 Feb 2026 (only two fee tiers exist: regular and late)',
    final: 'Late deadline through 6 Mar 2026, 23:59, EUR 310 + PDV / EUR 240 + PDV (Best in Channel); HURA members EUR 260 / EUR 200 -- entry close; payment separately due 23 Mar 2026',
    ceremony: '8 May 2026, Dani komunikacija festival main stage, Rovinj -- CORRECTED per QB decision 5 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md): IdejaX\'s own 2026 rulebook (Pravilnik) states "pobjednici će biti proglašeni 16. svibnja na pozornici Dana komunikacija u Rovinju" (16 May 2026), six days after the festival\'s own advertised 7-10 May 2026 window and out of step with Effie (9 May), MIXX (9 May) and BalCannes (7 May), all of which sit inside that window. The QB independently checked Netokracija\'s full winners-list article (dated 11 May 2026, placing all five ceremonies inside the festival\'s three days) and a HURA-sourced result naming 8 May 2026 for IdejaX winners on the Rovinj stage. 8 May is stored here, sourced to HURA/Netokracija; the rulebook\'s 16 May is recorded below as a disclosed PDF conflict, not silently dropped.',
    note: 'SHORTLIST Q4 SHOW BUILD, SESSION 6 (Croatia), added 14 Sep 2026, QB-reviewed and approved go 14 Sep 2026 (S6-Phase1-QB-verdict-and-GO-2026-09-14.md), QB decision 5. This is the LAST of the five shows built in this session, per the QB\'s specified build order (SoMo Borac, Effie Awards Croatia, MIXX Awards Croatia, BalCannes, IdejaX). ORGANIZER: HURA (same as Effie Awards Croatia, MIXX and BalCannes), run inside the Dani komunikacija (DK) festival. Unlike Effie (Effie Worldwide license) or MIXX (IAB MIXX license), IdejaX is HURA\'s OWN national creativity award, not an international license. 15th edition, 2026 cycle. QUALIFYING PERIOD 6 Mar 2025 - 6 Mar 2026 ("Kvalifikacijski period u svim natjecateljskim skupinama obuhvaća razdoblje od 6. ožujka 2025. do 6. ožujka 2026."). Jury self-nomination deadline (new this cycle, for HURA member creative directors without a seated rep) 20 Jan 2026. CEREMONY DATE CONFLICT: see the dedicated note in the ceremony field above -- 8 May 2026 stored (HURA/Netokracija sourced, per QB decision 5), the rulebook\'s own 16 May 2026 recorded here as a disclosed, unresolved PDF conflict rather than silently dropped: "pobjednici će biti proglašeni 16. svibnja na pozornici Dana komunikacija u Rovinju." FEES per project per category: regular (through 9 Feb 2026) EUR 220/170 (Best on Market etc./Best in Channel), HURA members EUR 160/130; late (through 6 Mar 2026) EUR 310/240, HURA members EUR 260/200. Two-tier fee ladder (not three, unlike Effie), single close date (6 Mar 2026), separate payment deadline (23 Mar 2026, entries unpaid by then dropped). CATEGORIES (QB decision 5): the rulebook\'s own category list totals 15+12+2+2 = 31 named categories -- Group I Best on Market (15), Group II Best in Channel (12 NAMED categories, used here per QB decision 5), Group III Best Branding & Rebranding (2), Group IV Best of Positive Change (2). CATEGORY COUNT DISCREPANCY (disclosed, not resolved): the rulebook\'s own "NAGRADE I PRIZNANJA" summary paragraph refers to "13 kategorija II. skupine Best in Channel," but Section II\'s own category list names only 12 -- the QB directed using the 12 named categories and noting the "13 kategorija" count discrepancy rather than picking a number to reconcile it. JUDGING: two rounds -- Round 1 is a written/creative-materials pre-selection; Round 2 is public discussion plus secret scoring among finalists. Jury composition: seated primarily by the prior year\'s competitive ranking (each ranked agency may nominate one creative director); up to three additional creative directors from HURA member agencies without a seated rep could self-nominate this cycle (deadline 20 Jan 2026). Jury president chosen by the Organizing Committee, not separately named in the rulebook. NO NUMERIC CRITERIA WEIGHTING IS PUBLISHED for this show (unlike Effie\'s 23.3/23.3/23.3/30 or MIXX\'s 25/25/25/25) -- the rulebook names three judging criteria (creative relevance of the idea, market relevance of the idea, execution quality) without assigning percentages; the rulebook itself references a separate "Uputama za ocjenjivanje koje dobivaju svi clanovi zirija" (judging guide given to all jury members) that appears to be jury-only, not public -- a disclosed gap, not inferred. Scoring for ranking purposes (Agency/Advertiser of the Year) is a SEPARATE points table by medal tier, not a judging-criteria weight: Group I/III/IV pay 1/5/10/20/30 points (finalist/bronze/silver/gold/Grand Prix); Group II (Best in Channel) pays 0.75/3.75/7.5/15/30. SUBMISSION: written form (project name, agency, client, category, strategic partners, individual credits) plus EITHER a max-2-minute video (.mp4, min 1280x720, max 500MB) OR a PDF -- not both; Shortlist guidance for this show should not assume a written case document is always the entry format the way it is for Effie. Croatian language or Croatian-subtitled required. Disqualification grounds include plagiarism suspicion (decided by the jury after scores are in, to preserve neutrality) and AI-generated/manipulated data or materials used to mislead (1-3 year exclusion, retroactive if discovered post-win). JURY: 2026 Organizing Committee (which also functions as the awards\' governing body): Dunja Ivanus Ballon (HURA!/IAB Croatia), Damir Ciglar (Imago Ogilvy), Sean Poropat (Studio Sonda), Marko Sesnic (Studio Sesnic&Turkovic), Anselmo Tumpic (Studio Tumpic/Prenc), Sinisa Waldinger (Bruketa&Zinic&Grey), Alen Kekic (I TO NIJE SVE!), Fran Mubrin (404), Almir Okanovic (BBDO Zagreb), Marin Ostojic (ZOO agencija), Ivan Golubic (Futura DDB); awards team Eva Trstenjak and Monika Bogdanic (HURA!). The actual seated/self-nominated jury is not individually named beyond the selection mechanism -- a disclosed gap, not inferred. CUSTOMER-CONTEXT NOTE, not a rules source: Bruketa&Zinic&Grey (Bruketa&, the customer) sits on IdejaX\'s own Organizing Committee via Sinisa Waldinger. ELIGIBILITY: agency-led work only (creative/design/social/PR/digital/media or integrated agencies), commissioned/approved/produced/published at the client\'s expense, Croatian market, within the 6 Mar 2025 - 6 Mar 2026 qualifying window; adapted versions of international campaigns explicitly barred (a national creativity competition) -- the strictest agency/national requirement of the four HURA shows. Source: danikomunikacija.com/awards/idejax and the 2026 rulebook PDF (Pravilnik IdejaX 2026), both read 14 Sep 2026.',
    confidence: 'verified', lastVerified: '2026-09-14',
  },

]

// ── ENTRY_FEES ────────────────────────────────────────────────────────────────
// Per-show entry fee ranges. ENTRY_FEES.base is the SINGLE canonical entry-fee
// home (the old WIN_RATES.fee duplicate was retired in the win-rate reconciliation,
// Phase 2). Rates now live only in the show_rate_facts store; see lib/rate-facts.ts.

export const ENTRY_FEES: Record<string, EntryFeeData> = {
  'AdNews Agency of the Year': { base: 405,  range: 'AUD 405 + GST per entry (flat; no early-bird, standard or late tier)', note: 'PER ENTRY, PER CATEGORY: one campaign in three categories pays three fees. EX-GST, as is the Australian Effie - the MFA Awards quote INCL GST, so never compare the three raw. Read off the login-walled entry portal by Ben 7 Sep 2026; primary-sourced but not publicly tappable. Corroborated at pattern level by the public 2023, 2024 and 2025 entry kits, all stating "$405 plus GST per entry", so unchanged for four cycles. NOTE base IS AUD, NOT USD - every other row in this table is converted to USD, so any cross-show sum or comparison on base is wrong for this row by the FX rate. Flagged as a follow-up: EntryFeeData has no currency field. Non-refundable, payable at entry. Australian-based companies only.' },
  'Cannes Lions':           { base: 1275, range: '€690–€2,825 (EUR; category/deadline dependent)', note: 'Canonical fee: Film standard single entry €1,095 × EUR 1.1646 = $1,275 USD (verified ledger B1; canneslions.com dates-and-fees). Late-fee tiers after 5 Mar, 19 Mar, 2 Apr. AI/source disclosure and CEO/CMO sign-off required. Festival 22–26 Jun 2026.' },
  'D&AD':                   { base: 778,  range: '£580 (GBP; Film standard single; VAT excl.)', note: 'Canonical fee: Film standard single entry £580 × GBP 1.341 = $778 USD (verified ledger B1; D&AD 2026 Entry Kit PDF). Supersedes the £390/$523 advertising-tier figure deployed 14 Jun. Payment deadline 19 Mar; finalise deadline 26 Mar; physical shipment 8 Apr. Craft categories: execution judged before idea.' },
  'One Show':               { base: 625,  range: '$475–$900 (USD; category/deadline dependent)', note: 'Canonical fee: Regular Deadline, Single entry, Film/OOH/Print/Social Media = $625 USD (verified live oneshow.org/fees/ 14 Jun 2026). Processing fees excluded. Final deadline 20 Feb 2026.' },
  'Clio Awards':            { base: 675,  range: '$675–$950 (USD; Film single, Deadline 1 → Deadline 4)', note: 'Canonical fee: Film, Deadline 1 single = $675 USD; $775 Deadline 2, $900 Deadline 3, $950 Deadline 4 (final, 19 Feb 2027). 2027 cycle, re-read clios.com/the-clio-awards/entry-information/entry-fees/ 6 Oct 2026 (page modified 29 Sep 2026); ledger B1. Student $50 single / $75 campaign, all mediums. The Clios and Meta Next Generation AI Creative Award $5 to $20 (replaces the free Google AI specialty category of 2026). Ceremony May 2027 NYC, day not published.' },
  'Effie APAC':             { base: 800,  range: 'SGD 1,090–2,690', note: 'Most rigorous data requirements. Allow 4–6 weeks for writing.' },
  'Festival of Media APAC': { base: 521,  range: '£349–£440 (GBP; early £349 / standard £389 / final £440)', note: 'Per entry per category. base = standard £389 × GBP 1.341 ≈ $521 USD (FX per ledger B1). Prior base 550 was stale/unsourced. 2027 fees published and unchanged from 2026: GBP 349 early to 4 Dec 2026, GBP 389 standard to 1 Jan 2027, GBP 440 extended to 29 Jan 2027, per entry per category. Read festivalofmedia.com/asia-pacific-media-awards/ 13 Sep 2026.' },
  'Campaign Asia Women Leading Change': { base: 450,  range: 'HKD 2,990–3,950 (per entry; tier dependent)', note: 'Deadlines 6pm Hong Kong time. Early/standard/final tiers.' },
  'MMA Smarties APAC':      { base: 405,  range: '$365–$525 (USD; member $365/$405/$480, non-member $410/$450/$525 by deadline)', note: 'APAC per-entry fees. base = on-time member ($405). Country programs cheaper (Vietnam etc. ~$240–$350; Cambodia $140–$240). Volume discounts 5–20%. Verified mmaglobal.com 23 Jun 2026.' },
  'MMA Smarties Global':    { base: 495,  range: '$435–$625 (USD; member $435/$495/$570, non-member $490/$550/$625 by deadline)', note: 'SMARTIES X Global per-entry fees. base = on-time member ($495). Distinct from APAC regional. Verified mmaglobal.com / 2026 submission guide 23 Jun 2026.' },
  'Clio Entertainment':     { base: 550,  range: '$400–$1,300 (USD; category/deadline dependent)', note: 'Student $50. Ceremony TBC — confirm before scheduling.' },
  'Clio Sports':            { base: 550,  range: '$300–$1,075 (USD; category/deadline dependent)', note: 'Student $50–$75. Includes NIL category. Ceremony 8 Dec NYC.' },
  'Clio Creators':          { base: 250,  range: '$100–$600 (USD; medium/deadline dependent)', note: 'Creator Track $100, Brand Track $500, Student free. Inaugural 2026 program.' },
  'ANDY Awards':            { base: 1600, range: '$1,250–$2,000+ (USD; +8% processing)', note: 'Fee type/distinction dependent. Ceremony 20 May NYC. ESTIMATE — benchmark with Ben.' },
  'New York Festivals Advertising Awards': { base: 1050, range: '$600–$1,500 (USD; entry type/deadline dependent)', note: 'Live URL: nyfadvertising.com. Shortlist 8 Jun, winners 15 Jun 2026. NYF Cristal Village Award confirmed active 2026 NYFA category (verified nyfadvertising.com/Competition/Categories Jun 2026 — homepage "2025" label is stale). ESTIMATE — win rate benchmarks not confirmed from official statistics.' },
  'Dubai Lynx':             { base: 870,  range: '$575–$1,170 (USD; category/deadline dependent)', note: 'MENA premier show. Cannes Lions affiliate. Ceremony 8 Oct 2026 — re-pull all benchmarks after that date. ESTIMATE until post-Oct 2026 stats available.' },
  'Gerety Awards':          { base: 545,  range: '€340–€750 (EUR; single/campaign and deadline dependent)', note: 'Female jury. Ceremony TBC. ESTIMATE — benchmark with Ben.' },
  'Campaign Asia Agency of the Year': { base: 724,  range: 'HKD 3,950–6,250 per entry (people / agency-brand; tier dependent); South Asia billed INR + 18% GST', note: 'base = standard Agency/Brand single entry HKD 5,650 ≈ USD 724 at HKD peg 7.80 (canonical entry fee). Early bird by 30 Jun: HKD 3,950 (people) / 4,780 (agency/brand). Standard by 30 Jul: HKD 4,750 / 5,650. Final by 4 Sep: HKD 5,350 / 6,250. Fees HKD except South Asia (INR + 18% GST). Source: aoyawards.com + 2026 Entry Kit (verified 26 Jun 2026).' },
  'ROI Festival':           { base: 265,  range: 'RMB1,200-3,550 across Work/Case types and 3 tiers (2025/18th-edition kit); base = RMB1,800 Case-non-integration-standard / 6.80 CNY-per-USD', note: 'Sourced from the 2025/18th-edition official entry kit (Chinese, PDF, held by Ben) -- Work RMB1,200/1,500/2,300; Case non-integration RMB1,400/1,800/2,600; Case creative-integration (e.g. AI) RMB2,150/2,750/3,550 (early/standard/late). 50% discount for social-responsibility/sustainability entries. NOT yet reconfirmed for the 2026/19th-edition cycle -- the live 2026 portal fee screen only appears after starting a real draft entry.' },
  'Tangrams':               { base: 400,  range: 'N/A — integrated into Spikes Asia', note: 'Use Spikes Asia Strategy & Effectiveness Spike.' },
  'Spikes Asia':            { base: 631,  range: 'SGD 810 (Film base standard single); SGD 655–1,005 across categories (2026 cycle); 2027 rates pending', note: 'Canonical fee: Film base standard single SGD 810 × SGD 0.7787 = $631 USD (verified ledger B1; spikes.asia dates-and-fees). 2026 cycle closed Mar 2026; 2027 entry kit not yet published. Await 2027 rates at spikes.asia before next cycle.' },
  'SABRE Awards Asia-Pacific': { base: 500, range: 'US$475–US$650+ (USD; basic entry ~US$475–525 includes 3 category selections; +US$125 each additional category; late fees apply after early deadline)', note: 'ESTIMATE — APAC base fee assumed in the US$475–525 band (confirmed for EMEA at US$475, North America at US$525; APAC-specific fee unverified). Effective cost per campaign typically US$600–900+ once add-ons included. No membership discount — same price for all entrants. 2026 APAC cycle CLOSED (late deadline was 1 Jun 2026). Verify 2027 fees at sabre.provokemedia.com/ap when cycle opens.' },
  'Global SABRE Awards':    { base: 0,   range: 'No direct entry fee — qualify via regional SABRE (EMEA: $475 basic; NA: $525 basic; APAC: ~US$475–650+)', note: 'Global SABRE winners are selected by PRovoke from regional competition performance. No separate entry or fee for the global programme. Cost of competing = cost of regional SABRE entry.' },
  'SABRE Awards EMEA':      { base: 475, range: '$475–$725+ USD (basic $475: 1 practice area + 1 industry sector + 1 international category; +$125 each additional selection; +$250 late surcharge)', note: 'Canonical fee: $475 USD basic entry (verified from sabre.provokemedia.com/emea, Jun 2026). Additional category selections $125 each; late fee (after early bird) $250 surcharge. Diamond SABRE and IN2 SABRE selections $125 each. No membership discount — same price for all entrants. Effective campaign cost typically $600–900+ once add-ons included. 2026 cycle CLOSED — verify 2027 fees at sabre.provokemedia.com/emea when cycle opens.' },
  'SABRE Awards North America': { base: 525, range: '$525–$775+ USD (basic $525: 1 practice area + 1 industry sector + 1 international category; +$125 each additional selection; +$250 late surcharge)', note: 'Canonical fee: $525 USD basic entry (verified from sabre.provokemedia.com/am, Jun 2026). Additional category selections $125 each; late fee (after early bird) $250 surcharge. Diamond and Silver SABRE selections $125 each. No membership discount. Effective campaign cost typically $650–950+ once add-ons included. 2026 cycle CLOSED — verify 2027 fees at sabre.provokemedia.com/am when cycle opens.' },
  'ICCO Global Awards':     { base: 300,  range: '€250–€500 (EUR; member vs non-member × early bird / standard / final)', note: 'ESTIMATE — 2024 fee table only. Early bird: €250 member / €350 non-member. Standard: €300 / €400. Final: €400 / €500. 2025/2026 fees not separately verified — 2024 table is best available proxy. ~€100 per-entry saving for ICCO members (28–40% cheaper). Late entry (final deadline) costs 60% more than early bird — strong incentive to enter early. EUR currency. Verify at awards.iccopr.com before budgeting.' },
  'PRCA UK Awards':         { base: 200,  range: 'GBP + VAT (not published for UK Awards; DARE proxy ~£150–£285 member/non-member — flagship likely higher)', note: 'Member vs non-member pricing — PRCA members pay materially less (~45% discount for non-members). 20% charity discount. Some individual/culture categories free. Verify at prca.global before budgeting. ESTIMATE — base fee is a directional proxy only.' },
  'PRCA APAC Awards':       { base: 150,  range: 'Not publicly published', note: 'Contact PRCA APAC chapter for entry fee information. 2026 cycle: early bird 5 Dec 2025, entry deadline 6 Feb 2026.' },
  'Loeries':                { base: 294,  range: '$219.50–$444.50 USD (ZAR R3,505–R7,105; craft/single/campaign)', note: '2025 standard rates: $294 single (R4,700), $444.50 campaign (R7,105), $219.50 craft (R3,505). Early bird 15% off (~Mar–Apr); late fee +10% (~Jun–Jul). R500 of each fee is annual membership to 28 Feb. Young Creatives Award free. 2026 fees not yet confirmed — check loeries.com/fees/ before budgeting.' },
  'London International Awards': { base: 875,  range: '$325-$1,500 across ~28 categories (full-rate tier); anchored on TV & CINEMA Single', note: 'FESTIVAL-STATED (liaawards.com/enter/entry_fees, checked 8 Jul 2026). Full per-medium table live on the site. 3 tiers: 35% early bird thru 30 Apr, 20% off 1 May-30 Jun, full rate 1 Jul-31 Aug close. Change fees: USD 250/entry (credit changes), USD 500/entry (material changes after locking).' },
  'ADFEST':                 { base: 500,  range: 'THB 15,500–27,000 (~USD 430–770; standard/INNOVA × early/regular/late)', note: 'Standard 19 categories: THB 15,500 early / 17,500 regular / 19,500 late. INNOVA Lotus + Lotus Roots: THB 23,000 / 25,000 / 27,000. Film School (sub of New Director Lotus): ~half standard rate. Post-submission changes THB 2,000/request. 2027 cycle fees not yet published. USD conversions approximate at 2026 FX rates.' },
  'Cristal Festival':       { base: 480,  range: 'N/A — show structure changed', note: 'See NYF Advertising Awards (Cristal Village) and African Cristal Festival.' },
  'Campaign Asia Women to Watch APAC': { base: 300,  range: 'HKD 3,600–4,100 (deadline dependent)', note: 'Early bird by 8 Jun: HKD 3,600. Standard by 14 Jul: HKD 3,900. Final by 28 Jul: HKD 4,100. Fees non-refundable; include one-year Campaign Asia-Pacific membership. Source: campaignwomentowatch.com (verified 3 Jun 2026).' },
  'UK Agency Awards': { base: 362, range: 'GBP 215-345 (Super Early Bird / Early Bird / Final; VAT if applicable)', note: 'base = Early Bird tier GBP 270 x GBP 1.341 = 362 USD (FX per ledger B1), the MIDDLE of the three tiers, because the show has no tier named standard (tiers are Super Early Bird GBP215, Early Bird GBP270, Final GBP345). Three-for-four multiple-entry saving applies: enter three, fourth entry free, all four submitted in one session. Read ukagencyawards.co/entry-essentials/ and /help/, 14 Sep 2026.' },
  'B&T Awards': { base: 329, range: 'AUD 499 (on time) - AUD 699 (late), + GST per entry' , note: 'base = On Time tier AUD 499 x 0.66 USD/AUD = 329.34 USD (FX per session convention), the ON-TIME tier, because the show has no tier named standard and the fee is per-entry ex-GST (organiser\'s own wording, "$499 AUD + GST"). Late tier AUD 699 + GST converts to 461.34 USD. No early-bird ENTRY fee tier exists; "Last Chance To Get Early Bird Tickets" (29 Sep 2026) is a ceremony-TICKET price boundary, kept out of this entry-fee record. Read bandtawards.com.au and the 2026 Criteria PDF, both 14 Sep 2026.' },
  'Cairns Crocodiles Awards': { base: 564, range: 'AUD 755 (early bird) - AUD 855 (on time) - AUD 955 (late), + GST per entry', note: 'base = On Time tier AUD 855 x 0.66 USD/AUD = 564.30 USD (FX per session convention), the ON-TIME tier, used the same way as B&T\'s on-time tier is used above, because the fee is per-entry ex-GST (organiser\'s own wording, "$855 AUD + GST"). Early Bird tier AUD 755 + GST converts to 498.30 USD; Late tier AUD 955 + GST converts to 630.30 USD. Read cairnscrocodiles.com/cairns-awards-2026/ and the 2026 Criteria PDF, both 14 Sep 2026.' },
  'Effie Awards Croatia': { base: 664, range: 'EUR 360 (early, 11 Dec 2025-16 Jan 2026) - EUR 570 (standard, 17 Jan-2 Feb 2026) - EUR 770 (late, 3-20 Feb 2026) + PDV per project per category (HURA members: EUR 310/510/710)', note: 'base = the STANDARD tier EUR 570 x EUR 1.1646 = 663.82 USD (rounded 664), non-HURA-member rate, the middle of three named fee-tier windows (early/standard/late) inside one continuous entry period ending 20 Feb 2026 -- a fee-tier boundary choice, not a deadline choice. FX rate 1.1646 is this file\'s only documented EUR-to-USD rate (Cannes Lions row, ledger B1); Epica, ADCE and Eurobest carry no ENTRY_FEES row in this file to reuse a rate from, contrary to the Session 6 build prompt\'s assumption -- same flagged substitution as SoMo Borac\'s row above. Additional-category discount 30% off each category beyond the first; first-time-in-3-years discount 30% off an agency\'s first entry. Fee is per project per category (up to 4 categories per project: 1 Product/Service + up to 3 Special, or 4 Special). Post-award administrative fees (extra statue EUR 360 + PDV, extra certificate EUR 50 + PDV) NOT included in base. Read the 2026 Entry Kit PDF, cms.danikomunikacija.com, 14 Sep 2026.' },
  'MIXX Awards Croatia': { base: 227, range: 'EUR 145 (standard, member) - EUR 195 (standard, non-member) - EUR 245 (late, member) - EUR 295 (late, non-member) + PDV per entry (through 13 Jan / 13 Feb 2026 respectively)', note: 'base = the STANDARD non-member tier EUR 195 x EUR 1.1646 = 227.10 USD (rounded 227), the same tier-selection logic as Effie Awards Croatia\'s row above (explicitly named "standard" tier, non-member rate) -- this show has only two named tiers (standard/late), no separate early-bird window. FX rate 1.1646 is this file\'s only documented EUR-to-USD rate (Cannes Lions row, ledger B1); Epica, ADCE and Eurobest carry no ENTRY_FEES row in this file to reuse a rate from, same flagged substitution as the other Session 6 Croatia shows. "3+1" offer: three entries within the stated windows earns a fourth free. Payment separately due 26 Feb 2026, before judging starts. Read the 2026 rulebook PDF (Pravilnik natjecanja MIXX Awards Croatia 2026), 14 Sep 2026.' },
  'SoMo Borac': { base: 250, range: 'EUR 165 (standard, by 1 Sep 2026, lapsed) - EUR 215 (late, 2-23 Sep 2026) per work', note: 'base = the late/current tier EUR 215 x EUR 1.1646 = 250.39 USD (rounded 250), the tier IN EFFECT as of this 14 Sep 2026 build, unlike the closed-cycle shows above where a tier choice is a historical record only -- the standard EUR 165 tier already lapsed 1 Sep 2026 and this show\'s 2026 cycle is still open. FX rate 1.1646 is this file\'s only documented EUR-to-USD rate (Cannes Lions row, ledger B1); Epica, ADCE and Eurobest carry no ENTRY_FEES row in this file for a EUR rate to be reused from, contrary to the Session 6 build prompt\'s assumption -- flagged, not silently resolved. VAT/PDV treatment not stated by the organiser (see DEADLINES_2026 note). Buy-4-get-1-free; Special Mention by Aleph is a free direct entry. Read somoborac.com/uvjeti-prijave-2026/, 14 Sep 2026.' },
  'BalCannes': { base: 262, range: 'EUR 225 (regular, by 18 Dec 2025, Best on Market/Branding/Positive Change) - EUR 325 (late, by 23 Jan 2026) + VAT per entry (Best in Channel: EUR 170 regular / EUR 245 late)', note: 'base = the REGULAR tier for Best on Market/Branding & Rebranding/Positive Change (EUR 225) x EUR 1.1646 = 262.04 USD (rounded 262), the pre-late tier, same tier-selection logic as Cairns Crocodiles\' and B&T\'s "on time" tier above -- this show has only two named tiers (regular/late), no separate early-bird window. Best in Channel entries pay a lower rate (EUR 170 regular / EUR 245 late) not reflected in base; see range. FX rate 1.1646 is this file\'s only documented EUR-to-USD rate (Cannes Lions row, ledger B1); Epica, ADCE and Eurobest carry no ENTRY_FEES row in this file to reuse a rate from, same flagged substitution as the other Session 6 Croatia shows. First-time entrants (no BalCannes entry in the past three years) get one entirely free entry; repeat entrants get a 3+1 (or 6+2, 9+3) free-entry ladder, not combinable with the first-time offer. Payment separately due 9 Feb 2026. Read the 2026 Entry Guide PDF (Entry-Guide-BalCannes-Awards-2026), 14 Sep 2026.' },
  'IdejaX': { base: 256, range: 'EUR 220 (regular, through 9 Feb 2026, Best on Market/Branding/Positive Change) - EUR 310 (late, through 6 Mar 2026) + PDV per project per category (Best in Channel: EUR 170 regular / EUR 240 late; HURA members EUR 160/260 and EUR 130/200 respectively)', note: 'base = the REGULAR tier for Best on Market/Branding & Rebranding/Positive Change (EUR 220), non-HURA-member rate, x EUR 1.1646 = 256.21 USD (rounded 256), same tier-selection logic as BalCannes\' row above -- this show has only two named tiers (regular/late), no separate early-bird window. Best in Channel entries pay a lower rate (EUR 170 regular / EUR 240 late) not reflected in base; HURA-member entrants pay less again (EUR 160/130 regular, EUR 260/200 late); see range. FX rate 1.1646 is this file\'s only documented EUR-to-USD rate (Cannes Lions row, ledger B1); Epica, ADCE and Eurobest carry no ENTRY_FEES row in this file to reuse a rate from, same flagged substitution as the other Session 6 Croatia shows. Payment separately due 23 Mar 2026. Read the 2026 rulebook PDF (Pravilnik IdejaX 2026), 14 Sep 2026.' },
}

// ── Helper functions ──────────────────────────────────────────────────────────

/**
 * Fuzzy-match a show name to the nearest ENTRY_FEES key (the canonical show list).
 */
export function resolveWinRateKey(name: string | null | undefined): string | null {
  if (!name) return null
  if (ENTRY_FEES[name]) return name
  const stripped = name.replace(/\s*(Awards?|Festival|Show|Competition)\s*$/i, '').trim()
  if (ENTRY_FEES[stripped]) return stripped
  // 31 Aug 2026: the bidirectional substring fallback is DELETED for the same
  // reason as getDeadlineUrgency's — it charged One Show Indies The One Show's
  // $625. The two helpers used to disagree on the same string (one resolved,
  // one returned null); they now share one resolution rule. A fee we do not
  // hold returns null, and the caller renders no fee rather than another
  // show's.
  const aliased = normaliseKbShow(name)
  if (aliased && ENTRY_FEES[aliased]) return aliased
  const ciKey = Object.keys(ENTRY_FEES).find(k => k.toLowerCase() === stripped.toLowerCase())
  return ciKey ?? null
}

/**
 * Get urgency information for a show's upcoming deadline.
 */
export function getDeadlineUrgency(showName: string | null | undefined): DeadlineUrgency {
  if (!showName) {
    return { level: 'unknown', daysLeft: null, deadlineDate: null, message: 'No show selected.' }
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const lower = showName.trim().toLowerCase()

  // Exact match FIRST. The matcher used to test all three conditions per element
  // in array order, so an earlier row that merely CONTAINED the query beat a
  // later row that equalled it: whichever exact-named show sat lower in the
  // array lost to any substring neighbour above it. Two passes fixes that
  // without touching the tolerance the callers rely on.
  //
  // 31 Aug 2026: the bidirectional substring fallback that used to be pass 2 is
  // DELETED. It let any query CONTAINING a canonical name inherit that show's
  // deadline, and the 24 Aug addendum's prediction ("a new short show name can
  // silently capture another show's date") was live: One Show Indies is a
  // separately carried show whose name contains One Show, so every entrant saw
  // The One Show's 20 Feb 2026 date. resolveWinRateKey handed it the same
  // show's $625 fee. The tolerance the callers actually rely on is name
  // variants ("Cannes Lions 2026", "Cannes Lions - Film", "Effies",
  // "SMARTIES APAC"), and normaliseKbShow already resolves every one of those
  // through the alias map, which is a decision list rather than a guess. A show
  // we hold no deadline for now returns 'unknown', which is the truth and which
  // the UrgencyLevel union already renders (29 Aug). Never reintroduce a
  // substring pass here: a longer name is a DIFFERENT show until the alias map
  // says otherwise.
  const aliased = normaliseKbShow(showName) // null = deliberately hidden show
  const aliasedLower = (aliased ?? '').trim().toLowerCase()
  const show =
    DEADLINES_2026.find(d => d.show.toLowerCase() === lower) ??
    (aliasedLower ? DEADLINES_2026.find(d => d.show.toLowerCase() === aliasedLower) : undefined)

  // Three states that used to be one. See UrgencyLevel.
  if (!show) {
    return {
      level: 'unknown',
      daysLeft: null,
      deadlineDate: null,
      message: `No deadline data on file for "${showName}".`,
    }
  }
  if (!show.finalDate) {
    return {
      level: 'no_published_close',
      daysLeft: null,
      deadlineDate: null,
      message: `${show.show} publishes no entry close date. Check the show's own entry page before planning around one.`,
    }
  }

  const deadline = new Date(show.finalDate + 'T00:00:00')
  const daysLeft = Math.round((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

  if (daysLeft < 0) {
    if (daysLeft < -LAST_CYCLE_GRACE_DAYS) {
      const closedMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const closedDate = `${deadline.getDate()} ${closedMonths[deadline.getMonth()]} ${deadline.getFullYear()}`
      return {
        level: 'last_cycle',
        daysLeft,
        deadlineDate: show.finalDate,
        message: `Last cycle closed ${closedDate}. Next cycle not yet published. Prepping against last cycle's categories and judging notes.`,
      }
    }
    return {
      level: 'past',
      daysLeft,
      deadlineDate: show.finalDate,
      message: `Deadline passed ${Math.abs(daysLeft)} day${Math.abs(daysLeft) !== 1 ? 's' : ''} ago`,
    }
  }
  if (daysLeft === 0) return { level: 'critical', daysLeft: 0, deadlineDate: show.finalDate, message: 'Deadline is today' }
  if (daysLeft <= URGENCY_THRESHOLDS.CRITICAL) {
    return { level: 'critical', daysLeft, deadlineDate: show.finalDate, message: `${daysLeft} days to deadline — too tight for entry + video. Writing only may be feasible if materials are ready.` }
  }
  if (daysLeft <= URGENCY_THRESHOLDS.TIGHT) {
    return { level: 'tight', daysLeft, deadlineDate: show.finalDate, message: `${daysLeft} days to deadline (${show.final}) — tight timeline. Entry is feasible but video production will be very rushed. Start immediately.` }
  }
  if (daysLeft <= URGENCY_THRESHOLDS.PREPARE) {
    return { level: 'prepare', daysLeft, deadlineDate: show.finalDate, message: `${daysLeft} days to deadline (${show.final}) — prep phases beginning. Shortlist and select categories this week.` }
  }
  return { level: 'ok', daysLeft, deadlineDate: show.finalDate, message: `${daysLeft} days to deadline (${show.final})` }
}

// ── Category names a sibling programme (BEST-CATEGORY-PROGRAMME-LEAK, 31 Aug 2026) ─
//
// generate-directions v33 forbids the model from naming an uncarried show in
// best_show. The very first post-fix run showed what it does instead: blocked
// from writing best_show: "Clio Health", it returned
// best_show: "Clio Awards", best_category: "Clio Health: Out-of-Home". Clio
// Health is a separate Clio programme with its own deadline, not a category of
// Clio Awards (whose nearest real category is "Health & Wellness"). The
// direction card then painted Clio Awards' close date next to an entry that
// would actually go somewhere else. best_category has always been free text
// (only AOY constrains it, v32); v33 changed the INCENTIVE, because
// best_category is now the only field left that will accept an unlisted
// programme.
//
// MEASURED, not designed then hoped: run 31 Aug 2026 against all 425 live
// `directions` rows carrying both fields. Predicate A ("category names a
// different CARRIED show") scored 3 hits / 0 false positives and MISSED the
// live case, because Clio Health is not carried — rejected on that basis.
// This predicate ("category head is a SIBLING PROGRAMME of the show") scored
// 8 hits / 0 false positives and CATCHES the live case:
//   Clio Awards          | Clio Advertising
//   Clio Awards          | Clio Entertainment
//   Clio Awards          | Clio Health
//   Clio Awards          | Clio Music
//   Clio Awards          | Clio Social
//   Effie Awards APAC    | Effie APAC
//   MMA Smarties APAC    | MMA Smarties Local Hero
//   WARC Awards          | WARC Prize for Asian Strategy
//
// KNOWN FALSE NEGATIVES, ACCEPTED. This fires only when the sibling shares a
// first word with the show, so it misses "Cannes Lions" / "Lions Health:
// Pharma Lions ..." (head starts "Lions", show starts "Cannes") and
// "Effies Asia-Pacific" / "Challenger Brand — Effies China: ..." (head is
// "Challenger Brand"). Do NOT widen this to catch them: a widened predicate is
// how the killed-number guard ended up firing on the rows that handled the
// number correctly (Gotchas, Data/Schema, "A killed-number guard must test for
// the number NEAR AN ASSERTION"). High precision on a display flag is worth
// more than recall. If a strictly-better predicate is found, measure it
// against all 425 rows and report both counts before shipping it.
//
// DISPLAY-ONLY. This never runs server-side and never gates generation; it
// flags an already-stored direction at render time so a stale badge (a
// deadline for the WRONG programme) is never shown next to it. See
// app/projects/[id]/page.tsx.
export function categorySiblingProgramme(
  bestShow: string | null | undefined,
  bestCategory: string | null | undefined,
): string | null {
  const show = (bestShow ?? '').trim()
  const category = (bestCategory ?? '').trim()
  if (!show || !category) return null
  // A "head" only exists if the category actually contains a separator to be
  // split on. Without this guard, a separator-free category is compared
  // whole against the show's first word, which produced a live false
  // positive the 31 Aug measurement's 425-row set did not yet contain: a 1
  // Sep re-check against the (by then) 428 live rows found
  // "Global SABRE Awards" / "Global SABRE Top 40 (via SABRE Awards EMEA
  // regional qualification)" firing on the shared word "Global", although
  // that category is the show's own top-level recognition list, not a
  // sibling programme. Requiring an actual separator restores 8 hits / 0
  // false positives on the same 428-row check.
  if (!/[:—–]/.test(category)) return null
  const head = category.split(/\s*[:—–]\s*/)[0].trim()
  if (!head || head.toLowerCase() === show.toLowerCase()) return null
  const headFirstWord = head.split(/\s+/)[0]?.toLowerCase()
  const showFirstWord = show.split(/\s+/)[0]?.toLowerCase()
  if (!headFirstWord || !showFirstWord) return null
  if (headFirstWord !== showFirstWord) return null
  return head
}

// ── KB show name normalisation ────────────────────────────────────────────────
//
// Maps variant/legacy show names (from campaigns.show_raw in the KB) to their
// canonical display name, or to null to hide them entirely from all show pickers.
//
// Keys are lowercase for case-insensitive lookup. Applied after the show_raw
// extraction/cleaning step in the show selector dropdowns.
//
// To add a new mapping: add a key (lowercase variant) → value (canonical name | null).

export const KB_SHOW_ALIASES: Record<string, string | null> = {
  // ── Unify name variants ──────────────────────────────────────────────────────

  // Campaign Asia Agency of the Year (canonical) — map old short name and variants.
  // The two long forms added 31 Aug 2026 were both generated by the model and
  // both failed every predicate: the trailing " Awards" defeats exact match, and
  // the hyphenated form is worse than unmatched because the separator strip
  // returned the bare string "Campaign Asia". The hyphenated key MUST sit here
  // and be caught by step 3 (alias check BEFORE the separator strip); a key
  // added after the strip would never be reached.
  'campaign asia aoty':                           'Campaign Asia Agency of the Year',
  'campaign asia agency of the year awards':      'Campaign Asia Agency of the Year',
  'campaign asia-pacific agency of the year':     'Campaign Asia Agency of the Year',

  // LIONS Asia (renamed from Spikes Asia 17 Sep 2026). Exact-key aliases to the
  // existing canonical key; the canonical rename is a separate, deliberate pass.
  'lions asia':                                   'Spikes Asia',
  'asia lions':                                   'Spikes Asia',
  'asia lions awards':                            'Spikes Asia',
  'lions asia festival of creativity':            'Spikes Asia',

  // Festival of Media APAC
  'festival of media apac (foma)':                'Festival of Media APAC',
  'festival of media asia pacific':               'Festival of Media APAC',

  // Festival of Media Global. NOTE (31 Aug 2026): 'Festival of Media Global' is
  // a canonical name that appears in NO carried set — not DEADLINES_2026, not
  // ENTRY_FEES, not SHOW_CATEGORIES. That is deliberate and it is NOT a hide.
  // The show exists and is running (next cycle opens 20 Nov 2026); we simply do
  // not carry it yet. These aliases normalise the NAME so the coverage check
  // sees one string instead of three; they assert nothing about coverage, and a
  // direction naming it is correctly rejected as uncarried. Do not "fix" this
  // by mapping it to null: null means we deliberately excluded a show, and
  // recording a live show as excluded would make the rejection reason a lie.
  // Carrying it properly is a research job (shortlist-show-research), queued.
  'festival of media global (fomg)':              'Festival of Media Global',
  'festival of media global':                     'Festival of Media Global',

  // MMA Smarties — route legacy variants to correct canonical shows
  'mma smarties':                                 'MMA Smarties APAC',
  'mma smarties global':                          'MMA Smarties Global',
  'smarties apac':                                'MMA Smarties APAC',
  'smarties global':                              'MMA Smarties Global',
  // MMA's own navigation calls the live global program "SMARTIES X Global"; our
  // canonical is the older "MMA Smarties Global" and the ENTRY_FEES note for
  // that row already describes it as SMARTIES X Global. So the drift is OURS,
  // not the model's. Aliased rather than renamed (31 Aug 2026): the rename is a
  // cross-layer job and the alias delivers the same user-visible answer today.
  'mma smarties x global':                        'MMA Smarties Global',
  'smarties x global':                            'MMA Smarties Global',

  // Campaign Asia Women Leading Change (canonical) — map old/short name variants
  'women leading change':                         'Campaign Asia Women Leading Change',
  'campaign asia women leading change':           'Campaign Asia Women Leading Change',

  // Campaign Asia Women to Watch APAC (canonical) — map old/short name variants
  'women to watch apac':                          'Campaign Asia Women to Watch APAC',
  'campaign asia women to watch':                 'Campaign Asia Women to Watch APAC',

  // SABRE Awards EMEA — map short variants
  'sabre emea':                                   'SABRE Awards EMEA',
  'sabre awards emea':                            'SABRE Awards EMEA',

  // SABRE Awards North America — map short variants
  'sabre na':                                     'SABRE Awards North America',
  'sabre americas':                               'SABRE Awards North America',
  'sabre north america':                          'SABRE Awards North America',
  'sabre awards north america':                   'SABRE Awards North America',

  // ADFEST — map legacy KB variant (KB entries may use mixed case 'AdFest')
  'adfest':                                       'ADFEST',

  // Loeries — map name variants
  'loerie awards':                                'Loeries',
  'the loerie awards':                            'Loeries',
  'loeries awards':                               'Loeries',

  // Effie — unify variants to the platform's canonical Effie program (Session 52).
  // Without these, KB rows like "Effies 2024" normalised to bare "Effies", which
  // matched no canonical show and no SHOW_CATEGORIES key — users who picked it
  // got an empty category list and a dead-end Quick Eval modal.
  'effies':                                       'Effie APAC',
  'effie awards':                                 'Effie APAC',
  'effies apac':                                  'Effie APAC',
  'effie asia pacific':                           'Effie APAC',
  'asia pacific effie awards':                    'Effie APAC',
  'effie awards apac':                            'Effie APAC',
  'apac effie awards':                            'Effie APAC',

  // New York Festivals — map short variants to the full canonical name (Session 52)
  'new york festivals':                           'New York Festivals Advertising Awards',
  'nyf advertising awards':                       'New York Festivals Advertising Awards',
  'nyf':                                          'New York Festivals Advertising Awards',

  // The One Club brands the show "The One Show", with the article, throughout its
  // own site — so OUR canonical ('One Show') is the wrong name and the model that
  // wrote "The One Show" was right (31 Aug 2026). Aliased, not renamed: the
  // rename touches DEADLINES_2026, ENTRY_FEES, SHOW_CATEGORIES,
  // SHOW_CATEGORY_ALIASES, planner-v3-engine, planner-facets, projects/[id] and
  // four DB objects including a customer's stored projects.target_shows, and it
  // delivers no user-visible correctness this alias does not. Queued as its own
  // change. Until then this maps the RIGHT name onto our wrong one, knowingly.
  'the one show':                                 'One Show',

  // ── Renames ──────────────────────────────────────────────────────────────────
  'digital a-list':                               'Campaign Greater China A List',
  'digital media awards (campaign asia)':         'Campaign Greater China Digital Media Awards',
  'dma awards':                                   'Campaign Greater China Digital Media Awards',

  // UK Agency Awards
  'uk agency awards':                             'UK Agency Awards',
  'the uk agency awards':                         'UK Agency Awards',
  'ukaa':                                          'UK Agency Awards',
  'agency awards uk':                              'UK Agency Awards',
  'uk agency awards 2026':                         'UK Agency Awards',

  // B&T Awards
  'b&t awards':                                    'B&T Awards',
  'the b&t awards':                                'B&T Awards',
  'bandt awards':                                  'B&T Awards',
  'b and t awards':                                'B&T Awards',
  'b&t awards 2026':                                'B&T Awards',

  // Cairns Crocodiles Awards
  'cairns crocodiles awards':                       'Cairns Crocodiles Awards',
  'cairns crocodiles':                              'Cairns Crocodiles Awards',
  'the cairns crocodiles awards':                   'Cairns Crocodiles Awards',
  'cairns crocs':                                   'Cairns Crocodiles Awards',
  'cairns crocodiles awards 2026':                  'Cairns Crocodiles Awards',

  // Mumbrella Awards (flagship only -- NOT Publish/Travel/CommsCon siblings)
  'mumbrella awards':                             'Mumbrella Awards',
  'the mumbrella awards':                          'Mumbrella Awards',
  'mumbrellas':                                    'Mumbrella Awards',
  'mumbrella awards 2026':                         'Mumbrella Awards',

  // SoMo Borac (Session 6, Croatia, added 14 Sep 2026)
  'somo borac':                                    'SoMo Borac',
  'somoborac':                                      'SoMo Borac',
  'somo borac powered by aleph':                    'SoMo Borac',
  'somo borac 2026':                                'SoMo Borac',
  'somo borac awards':                              'SoMo Borac',

  // Effie Awards Croatia (Session 6, added 14 Sep 2026). QB decision 3: ONLY these five
  // Croatia-specific forms are added; 'effies' and 'effie awards' above are UNTOUCHED and keep
  // routing to 'Effie APAC' per the QB's explicit instruction. A bare "Effie" SHOW_KEYWORD_MAP
  // entry still routes to Effie APAC -- known routing gap, flagged as a follow-up, not fixed here.
  'effie croatia':                                  'Effie Awards Croatia',
  'effie awards croatia':                            'Effie Awards Croatia',
  'effie hrvatska':                                  'Effie Awards Croatia',
  'hura effie':                                      'Effie Awards Croatia',
  'effie hr':                                        'Effie Awards Croatia',

  // MIXX Awards Croatia (Session 6, added 14 Sep 2026). No prior MIXX rows existed in this file,
  // so no collision risk with any other MIXX program.
  'mixx awards croatia':                             'MIXX Awards Croatia',
  'mixx croatia':                                    'MIXX Awards Croatia',
  'mixx awards':                                     'MIXX Awards Croatia',
  'mixx awards croatia 2026':                         'MIXX Awards Croatia',
  'mixx awards croatia powered by admixer media':     'MIXX Awards Croatia',

  // BalCannes (Session 6, added 14 Sep 2026). Exact-key alias match (KB_SHOW_ALIASES uses the `in`
  // operator, order-independent) -- no collision risk with the existing 'cannes' -> 'Cannes Lions'
  // SHOW_KEYWORD_MAP entry, which is a separate, substring/order-sensitive lookup handled below.
  'balcannes':                                       'BalCannes',
  'bal cannes':                                       'BalCannes',
  'balcannes awards':                                 'BalCannes',
  'balcannes 2026':                                    'BalCannes',
  'balcannes awards 2026':                             'BalCannes',

  // IdejaX (Session 6, added 14 Sep 2026). Exact-key alias match (KB_SHOW_ALIASES uses the `in`
  // operator, order-independent) -- no existing generic 'idejax'-adjacent row to collide with.
  'idejax':                                          'IdejaX',
  'ideja x':                                          'IdejaX',
  'idejax awards':                                    'IdejaX',
  'idejax 2026':                                       'IdejaX',
  'idejax croatia':                                    'IdejaX',

  // ── Hide — defunct, region-specific noise, or non-award editorial lists ─────
  'cristal festival':                             null,
  'global cristal awards':                        null,
  'mindshare china':                              null,
  'mindshare china -- 2025 archive':              null,  // belt-and-suspenders before normalise strips year
  'asian marketing effectiveness & strategy awards (ames)': null,
  'asian marketing effectiveness':                null,
  'asian marketing effectiveness awards':         null,  // 31 Aug 2026: the ampersand-free form appears in live directions rows
  'mma smarties china':                           null,  // China-specific program, out of scope
  'cmo power list':                               null,  // editorial list, not an awards show
}

/**
 * Normalise and alias a raw KB show name for use in show pickers.
 * Returns the canonical display name, or null if the show should be hidden.
 *
 * Usage in show_raw extraction:
 *   const name = normaliseKbShow(raw)
 *   if (name === null) skip  // hidden
 *   else use name
 */
export function normaliseKbShow(raw: string): string | null {
  if (!raw) return null
  // 1. Take only the segment before the first pipe ("Show | YEAR: ... | AWARD: ..." → "Show")
  const firstSegment = raw.split(/\s*\|\s*/)[0].trim()
  // 2. Strip trailing year e.g. "Cannes Lions 2024" → "Cannes Lions"
  const yearStripped = firstSegment.replace(/\s+20\d{2}(\s.*)?$/, '').trim()
  // 3. Check alias BEFORE separator strip — required for hyphenated names like "Digital A-List"
  //    where the separator strip would incorrectly produce "Digital A"
  const preSepLower = yearStripped.toLowerCase()
  if (preSepLower in KB_SHOW_ALIASES) return KB_SHOW_ALIASES[preSepLower]  // null = hide
  // 4. Strip after common separator chars (handles "Cannes Lions - Film" → "Cannes Lions")
  const cleaned = yearStripped.replace(/\s*[-–—:\/]\s*.*$/, '').trim()
  // 5. Reject anything too short or containing structural noise
  if (cleaned.length <= 3 || cleaned.includes('{') || cleaned.includes('}')) return null
  // 6. Check alias again on the cleaned name
  const lower = cleaned.toLowerCase()
  if (lower in KB_SHOW_ALIASES) return KB_SHOW_ALIASES[lower]
  return cleaned
}
