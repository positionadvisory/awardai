// lib/public-shows.ts: what the public /shows page may say about each show.
//
// SEO pass, 21 Oct 2026. The page publishes DATES ONLY, read live from
// DEADLINES_2026 in lib/shows-data.ts, so a date corrected there is corrected
// on the page with no second edit. A show appears with dates only when BOTH:
//   1. its DEADLINES_2026 row is confidence 'verified', checked at render, so a
//      row downgraded to 'partial' drops its dates from the page on its own; and
//   2. it has an entry here with a source URL, the organizer page a reader can
//      tap to check the date for themselves.
// Every other show is named in the "also tracked" line with no dates.
//
// NOT published here, deliberately: entry fees (the ENTRY_FEES ranges and
// notes were never reconciled for public use, and some carry ESTIMATE flags),
// category lists (SHOW_CATEGORIES is known wrong for at least One Show), and
// anything from the internal `note` fields, which name customers and sessions.
// The jury intelligence stays inside the product.
//
// `note` below is public copy, written from the row's internal note and its
// cited source. Keep it to facts the source page states. US English, no em
// dashes.

export type PublicShow = {
  slug: string
  source: string
  note?: string
}

export const PUBLIC_SHOWS: Record<string, PublicShow> = {
  'Cannes Lions': {
    slug: 'cannes-lions',
    source: 'https://www.canneslions.com/awards/awards-support/dates-and-fees',
    note: 'Entries open 14 January 2027. Late fees apply after 4 March, 18 March and 1 April 2027. The festival and awards ceremonies run 21 to 25 June 2027.',
  },
  'D&AD': {
    slug: 'dandad',
    source: 'https://www.dandad.org/awards/d-ad-awards',
    note: 'Open for entry since 4 November 2026. The earlier deadlines close 16 December 2026, 17 February 2027 and 17 March 2027. The final deadline is to finalize entries by 14 April 2027, with payment due 7 April. Shortlist 26 May 2027; Pencils announced at the ceremony on 28 June 2027.',
  },
  'One Show': {
    slug: 'one-show',
    source: 'https://www.oneshow.org/dates/',
    note: 'Fees rise after 11 December 2026, 22 January 2027 and 12 February 2027. Late entries, with a late fee, are accepted until 12 March 2027. Finalists announced 28 April 2027, a date the organizer says may change. Ceremony 20 May 2027 in New York.',
  },
  'Clio Awards': {
    slug: 'clio-awards',
    source: 'https://clios.com/the-clio-awards/entry-information/',
    note: 'Fees rise after 23 October 2026, 11 December 2026 and 15 January 2027. Final deadline 19 February 2027 at 11:59pm EST. Shortlist 15 April 2027; ceremony in New York, May 2027.',
  },
  'Effie APAC': {
    slug: 'effie-apac',
    source: 'https://apaceffie.com/competition/competition-calendar',
    note: 'Five deadlines, each at a higher fee. Entry applications close 18 January, 1 February, 15 February, 1 March and 15 March 2027, with materials due 11 days after each; the last materials deadline is 26 March 2027. All deadlines close at 9pm Singapore time. Judging runs April to June; the gala is in September 2027.',
  },
  'ANDY Awards': {
    slug: 'andy-awards',
    source: 'https://www.andyawards.com/enter-now/',
    note: 'Regional competition deadline 1 December 2026. Fees rise after 2 February 2027. Global shortlist and winners in April 2027; winners dinner in May 2027.',
  },
  'ADFEST': {
    slug: 'adfest',
    source: 'https://www.adfest.com/Home/KeyDatesFees/index.html',
    note: 'Fees rise after 18 December 2026 and 15 January 2027. The final deadline, 29 January 2027, is also the payment and materials deadline. Finalists 17 to 18 March 2027; winners 19 to 20 March 2027, during the festival.',
  },
  'New York Festivals Advertising Awards': {
    slug: 'new-york-festivals',
    source: 'https://home.nyfadvertising.com/entry-guide-2027',
    note: 'Early bird deadline 27 February 2027; official deadline 24 April 2027. Entries after the final deadline may carry a 10% late fee. Shortlist and winner dates for 2027 are not yet published.',
  },
  'Festival of Media APAC': {
    slug: 'festival-of-media-apac',
    source: 'https://festivalofmedia.com/asia-pacific-media-awards/',
    note: 'Entries open 6 November 2026. Early deadline 4 December 2026, standard deadline 1 January 2027, extended deadline 29 January 2027. Shortlist 18 March 2027.',
  },
  'MMA Smarties APAC': { slug: 'smarties-apac', source: 'https://mmaglobal.com/smarties/awards/programs/asia-pacific' },
  'MMA Smarties Global': { slug: 'smarties-global', source: 'https://mmaglobal.com/smarties/awards/programs/global' },
  'Epica Awards': {
    slug: 'epica-awards',
    source: 'https://www.epica-awards.com/enter',
    note: 'Late entry, with a 10% surcharge, runs to 30 October, the final cutoff. Shortlist 25 November; ceremony 15 December.',
  },
  'Eurobest': { slug: 'eurobest', source: 'https://www.eurobest.com/support/dates-and-fees' },
  'Spikes Asia': {
    slug: 'spikes-asia',
    source: 'https://www.spikes.asia/news/spikes-asia-evolves-into-lions-asia',
    note: 'Renamed LIONS Asia in September 2026; its awards are now the Asia Lions. The festival moves from March to September, with the first edition in Singapore in September 2027. Entries open in April 2027. Exact dates are not yet published.',
  },
  'Campaign Asia Agency of the Year': { slug: 'campaign-asia-agency-of-the-year', source: 'https://www.aoyawards.com' },
  'Campaign Asia Women to Watch APAC': { slug: 'campaign-women-to-watch-apac', source: 'https://www.campaignwomentowatch.com' },
  'The Drum Awards Festival': { slug: 'the-drum-awards-festival', source: 'https://www.thedrumawards.com/live/en/page/faq' },
  'ADCE Awards': { slug: 'adce-awards', source: 'https://adceurope.awardhub.org/dates/' },
  'UK Agency Awards': { slug: 'uk-agency-awards', source: 'https://ukagencyawards.co/entry-essentials/' },
  'Mumbrella Awards': {
    slug: 'mumbrella-awards',
    source: 'https://mumbrella.com.au/mumbrellaawards',
    note: 'First entry deadline 5 February 2027. Shortlist 10 March 2027; live judging 4 May. Awards nights 5 and 6 May 2027 at Carriageworks, Sydney.',
  },
  'B&T Awards': { slug: 'bandt-awards', source: 'https://bandtawards.com.au' },
  'Cairns Crocodiles Awards': {
    slug: 'cairns-crocodiles',
    source: 'https://cairnscrocodiles.com/cairns-crocodiles-awards/',
    note: 'Early bird entries close 12 March 2027 and on-time entries 19 March. Finalists 21 April 2027; live judging 24 May. Ceremony at the Cairns Convention Centre.',
  },
  'SoMo Borac': { slug: 'somo-borac', source: 'https://somoborac.com/uvjeti-prijave-2026/' },
  'Effie Awards Croatia': { slug: 'effie-croatia', source: 'https://danikomunikacija.com/awards/effie' },
  'MIXX Awards Croatia': { slug: 'mixx-croatia', source: 'https://danikomunikacija.com/awards/mixx' },
  'BalCannes': { slug: 'balcannes', source: 'https://danikomunikacija.com/awards/balcannes' },
  'IdejaX': { slug: 'idejax', source: 'https://danikomunikacija.com/awards/idejax' },
}

// Rows in DEADLINES_2026 that are not shows a reader can enter on their own:
// Tangrams is folded into Spikes Asia, and Cristal Festival is on the
// generate-directions hide list. Neither is named publicly.
export const NOT_PUBLIC = new Set(['Tangrams', 'Cristal Festival'])
