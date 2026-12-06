# RustOS website

The dependency-free product site for RustOS, published from `site/` by
[`.github/workflows/pages.yml`](../.github/workflows/pages.yml).

Live: **https://ezdev0.github.io/RustOS/**

```text
site/
├── index.html          # semantic page structure and factual product copy
├── 404.html            # themed GitHub Pages not-found page
└── assets/
    ├── styles.css      # complete responsive design and reduced-motion mode
    ├── app.js          # progressive interactions, no dependencies
    └── favicon.svg
```

## Experience

The site is deliberately more interactive than a normal repository README while
keeping the implementation small and inspectable:

- animated signal field that pauses in hidden tabs and is disabled by
  `prefers-reduced-motion`,
- interactive RustOS desktop recreation with switchable apps and a draggable
  active window,
- component inspector for the compositor, async executor, filesystem and apps,
- replayable serial boot sequence with clickable boot stages,
- clickable `rustos-web` pipeline with real module names and documented limits,
- network topology, verification pipeline and copyable QEMU commands,
- keyboard command menu (`/`, then `1`–`5`) and full mobile navigation.

All content remains visible and usable when JavaScript is blocked. The JavaScript
only enhances navigation, motion and demonstrations.

## Non-negotiable rules

- **No build step and no dependencies.** Plain HTML, CSS and JavaScript only.
- **No CDN, webfonts, analytics or tracking.** The page makes no outbound request
  just to render itself.
- **No invented product claims.** Browser limitations are stated alongside the
  features: no TLS/HTTPS, JavaScript, image rendering or IPv6 today.
- **Accessible motion.** `prefers-reduced-motion` stops the canvas, ticker,
  packets, reveals and decorative transitions.
- **Keyboard support.** All controls use native buttons, links, tabs or a native
  dialog, with visible focus states and a skip link.

## Preview locally

```bash
python3 -m http.server 8080 --directory site
# open http://localhost:8080
```

Recommended checks before a Pages change:

```bash
node --check site/assets/app.js
python3 tools/rustos.py docs
```

Then test at 360 px, 768 px and 1440 px, once with JavaScript disabled and once
with reduced motion enabled.

## Deploy

Pages uses GitHub Actions with HTTPS enforced. A push to `main` that changes
`site/**` triggers `.github/workflows/pages.yml`; the workflow stamps the latest
release tag into `<span class="brand-tag">…</span>` before uploading the site.

This site-only branch must not modify the workflow. Publishing starts after its
pull request is merged into `main`.
