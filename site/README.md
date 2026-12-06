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

Live at **https://ezdev0.github.io/RustOS/** — Pages is enabled with
`build_type: workflow`, HTTPS enforced, source `main` /.

Pushes to `main` that touch `site/**` rebuild and deploy automatically.
`workflow_dispatch` is declared but the automation token cannot use it
(`gh workflow run` → `403`), so the practical trigger is a `site/**` change on
`main`; `Actions → Pages → Re-run all jobs` works from the web UI.

If a run logs `Get Pages site failed`, the repository source is not set to
GitHub Actions; if *Settings → Pages* says *"Pages on this repository are
disabled"*, the organization policy is closed. Both, with the exact click path,
are documented in [`../docs/ci.md`](../docs/ci.md#troubleshooting-pages-on-this-repository-are-disabled).
