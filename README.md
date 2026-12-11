# Sum & Substance LLC — Astro rebuild

A rebuild and upgrade of [sum-and-substance.netlify.app](https://sum-and-substance.netlify.app/) with **Astro + Tailwind CSS v4**, hosted as a **Cloudflare Worker** (static assets + a small Worker for the questionnaire).

> Preview build: every page sends `noindex, nofollow` (meta tag + `X-Robots-Tag` header from `public/_headers`) and `robots.txt` disallows crawling. See **Going live**.

## Run it

```bash
npm install
npm run dev       # http://localhost:4321 (pages only)
npm run preview   # build + wrangler dev, includes the questionnaire API
npm run deploy    # build + wrangler deploy
```

Cloudflare dashboard: Workers & Pages → Create → Continue with GitHub → this repo → defaults (`npm run build` / `npx wrangler deploy`). The `name` in `wrangler.jsonc` (`byron-1`) must match the Cloudflare project name. Every push to `main` redeploys.

## Pages

Same URLs as the Netlify site, so existing links keep working.

| URL | File | Notes |
| --- | --- | --- |
| `/` | `src/pages/index.astro` | Hero with Byron's photo, 3 steps, "Where does it hurt?" picker, honest verdict, Meet Byron |
| `/about` | `src/pages/about.astro` | Full original copy, photo, Memphis image |
| `/about-sns` | `src/pages/about-sns.astro` | Mission, vision, who, 5-step process, banking, 8 beliefs |
| `/questionnaire` | `src/pages/questionnaire.astro` | Same 8 questions and field names as the original form |
| `/thanks` | `src/pages/thanks.astro` | Original thank-you text |

## What's better than the original

- **Byron is on the home page.** The original home page had no photo; people respond to a face, so it's in the hero.
- **"Where does it hurt?" picker on the home page.** Visitors tap the problems that sound like their week; those boxes arrive pre-checked in the questionnaire.
- **Faster questionnaire.** Dropdowns became tap-once buttons, the progress bar stays visible while scrolling, answers save on the device as you type (nothing lost if the tab closes), clear inline errors, and question 6 offers the pain points you picked as one-tap starters.
- **The form posts to our own Worker** instead of Netlify Forms. Answers are stored in Cloudflare KV, can be exported as CSV, and can be emailed to Byron (see below). Honeypot spam trap built in, Cloudflare Turnstile optional.
- **Logo redrawn as SVG.** The original PNG's tagline ("Where business intelligence meets culture") was unreadable at header size; now the waves are crisp at every size and the tagline is real text.
- **Clear money message.** "Talking costs nothing…" now appears on the home page and thank-you page, not just deep in About.
- **SEO and sharing.** Page-specific titles and descriptions, canonical URLs, new share image, favicon and Apple touch icon, schema.org `ProfessionalService` data.
- **Speed and accessibility.** Self-hosted fonts (Fraunces + Public Sans), AVIF/WebP images at the right sizes, skip link, keyboard focus styles, reduced-motion support, proper labels on every field, mobile menu.

No new facts were invented. Copy comes from the live site; a few short connecting lines (section headings, verdict card captions) are new wording and are easy to change.

## Questionnaire answers

`worker/index.ts` handles `POST /api/questionnaire`:

- **Stored** in the `SUBMISSIONS` KV namespace (created automatically on first deploy).
- **Export as CSV:** `npx wrangler secret put ADMIN_TOKEN`, then open `/api/submissions?token=YOUR_TOKEN` (add `&format=json` for JSON).
- **Email to Byron:** enable Email Routing on the final domain, verify Byron's inbox, uncomment `send_email` in `wrangler.jsonc`, and set `FORM_TO` / `FORM_FROM` vars. Reply-To is set to the visitor, so Byron can just hit reply.
- **Spam:** honeypot built in; optional Turnstile via the `TURNSTILE_SECRET` secret.

## Going live

1. Delete `public/_headers`, change `public/robots.txt` to `Allow: /`, and remove the robots meta tag in `src/layouts/Base.astro`.
2. Set `site` in `astro.config.mjs` to the real domain.
3. Add the custom domain in Cloudflare (Worker → Settings → Domains & Routes).
4. Turn on email notifications (above).

## Questions for Byron

1. **Domain:** what domain will the site live on? Is it registered yet?
2. **Inbox:** which email address should questionnaire answers go to?
3. **Reply time:** the thank-you page promises a reply "within a couple of days." Still right?
4. **Who you've helped:** any client examples or quotes (with permission)? Even one short story would help the home page a lot.
5. **Prices:** comfortable showing a typical project range or "starting at" price? The site currently only says talking is free and you'll quote before starting.
6. **Barret School of Banking:** OK to link to it, and to keep naming it on the home page?
7. **Booking:** would you like a "Book a call" link (Calendly or similar) next to the questionnaire?
8. **Logo:** do you have the original vector logo file? The waves were redrawn from the PNG.
9. **Photos:** any more photos (working with a client, teaching, playing guitar) to add warmth?
