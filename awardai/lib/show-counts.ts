// lib/show-counts.ts: the one public show count (AEO Tier 1, 17 Nov 2026).
//
// Public copy carried three different counts ("30+" in the footers and FAQ,
// "tracks 45" on /shows, 24 dated). Answer engines repeat numbers verbatim, so
// every surface now says the same two things, from these two constants:
//
//   TRACKED_SHOW_COUNT  rows in DEADLINES_2026 that are public shows
//                       (all rows minus NOT_PUBLIC in lib/public-shows.ts)
//   DATED_SHOW_COUNT    of those, rows that /shows publishes with dates
//                       (confidence 'verified' AND a PUBLIC_SHOWS entry)
//
// They are literals, not derived here, so client components (the homepage,
// /upgrade) can import them without pulling the whole of lib/shows-data.ts
// into the browser bundle. scripts/show-count-fixture.mjs derives both from the
// real data and FAILS if either literal is stale, and also fails if a "30+"
// count, or the wrong count, reappears in public copy or public/faq.html.
// Change a row's confidence or add a show: run the fixture, update here.
//
// /shows itself computes both numbers live at render, so the page can never
// disagree with its own list; the fixture keeps everything else in step.

export const TRACKED_SHOW_COUNT = 45
export const DATED_SHOW_COUNT = 27
