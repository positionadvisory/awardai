// app/robots.ts: served at /robots.txt (SEO pass, 21 Oct 2026; it was a 404).
// Public marketing pages are crawlable. The signed-in app is disallowed: it is
// auth-gated, so a crawler only ever sees a login redirect there. /login and
// /signup are NOT disallowed; they carry their own noindex tag instead, which a
// crawler can only read if it is allowed to fetch the page.
//
// AEO Tier 1 (17 Nov 2026): explicit groups for the search and answer-engine
// crawlers, and for the training crawlers. A crawler obeys only the most
// specific group that names it and ignores `*`, so every named group repeats
// the same disallow list; never give a named group a shorter one by accident.
// Training crawlers are ALLOWED on public paths (Ben's decision, 17 Nov 2026):
// the brand name collides with other "Shortlist" businesses, and models need
// the site to learn which is which. Bots and people get the same pages at the
// same URLs; nothing here or anywhere else serves a bot-only version.
import type { MetadataRoute } from 'next'

const DISALLOW = [
  '/api/',
  '/admin',
  '/dashboard',
  '/projects',
  '/campaigns',
  '/planner',
  '/settings',
  '/upgrade',
  '/start',
  '/invite',
  '/callback',
]

// Search and answer-engine crawlers: these fetch pages to cite in answers.
const SEARCH_BOTS = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot']

// Model-training crawlers. Allowed; to opt out later, set disallow: '/' here.
const TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended']

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: DISALLOW },
      { userAgent: SEARCH_BOTS, allow: '/', disallow: DISALLOW },
      { userAgent: TRAINING_BOTS, allow: '/', disallow: DISALLOW },
    ],
    sitemap: 'https://www.gotshortlisted.com/sitemap.xml',
    host: 'https://www.gotshortlisted.com',
  }
}
