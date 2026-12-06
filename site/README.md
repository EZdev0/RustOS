# RustOS website

The static landing page for RustOS, published to GitHub Pages by
[`.github/workflows/pages.yml`](../.github/workflows/pages.yml).

```
site/
├── index.html          # the whole page: hero, desktop mockup, boot, engine,
│                       # network, architecture, quality, run-it, docs
├── 404.html            # themed not-found page (served by Pages)
└── assets/
    ├── styles.css      # design tokens, glass panels, animations, responsive
    ├── app.js          # boot-log typewriter, counters, reveal, tabs, copy
    └── favicon.svg
```

## Rules this page follows

* **No build step, no dependencies.** Plain HTML/CSS/JS, inline SVG, system
  fonts. It renders identically from `file://`, a local server and Pages.
* **No CDN, no webfonts, no analytics, no tracking.** The only outbound
  requests are the four GitHub-hosted status badges in the quality section
  (they stay blank offline and are marked `loading="lazy"`); everything else —
  icons, logo, diagram, syntax colours — is inline SVG or CSS.
* **Facts come from the repository.** Line counts, test counts, driver names and
  log lines are copied from the code and CI output in this repo, never invented.
* **Accessible by default.** Semantic landmarks, skip link, visible focus,
  `aria-expanded` on the mobile menu, and a full `prefers-reduced-motion`
  fallback that disables typing, counters and parallax.

## Preview locally

```bash
python3 -m http.server 8080 --directory site
# open http://localhost:8080
```

## Deploy

Pushes to `main` touching `site/**` rebuild and deploy automatically. The first
deployment requires one manual step in the repository settings:

> **Settings → Pages → Build and deployment → Source: GitHub Actions**

Until that is set, the workflow skips publishing with a warning instead of
failing (see `Configure Pages` / `continue-on-error` in the workflow), so the
rest of CI stays green.
