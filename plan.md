# plan.md — work plan for the Browser & CI bug audit

Source: `ArenaAI-Agent-Prompt-RustOS-Browser-CI-Bug-Hunt.md` (audit of `98822e1`).
This file is the working queue. Every claim in the audit was **re-checked against
the code in this checkout** before it was accepted; the verdict column records
what the code actually does today. Nothing is deleted without a replacement.

Branch: `arena/ff9667e1-rustos` (based on `e707e0a`).
House rules that apply: one bug per PR where practical, failing test first,
`python3 tools/rustos.py verify` before a PR, doc updates in the same commit,
post-mortem appended to `.jules/sentinel.md`, tick the item in `docs/TODO.md`.

Legend: ✅ done · 🔜 next · 🧊 deferred (reason given) · ⚠️ audit claim corrected

---

## 0. Ground truth (verified in this checkout, not copied from the audit)

| ID | Audit claim | Verdict | Evidence |
| --- | --- | --- | --- |
| BUG-01 | no TLS, `https://` rejected | ✅ true | `rustos-web/src/url.rs` → `UnsupportedScheme`; `docs/TODO.md` P0 |
| BUG-02 | no `Content-Encoding` handling | ✅ true, **step 1 already done** | `http.rs:572` sends `Accept-Encoding: identity`, `:579` `Connection: close`; `unsupported_encoding()` reports the header |
| BUG-03 | stale doc comment on `HostLookup` | ✅ true | `kernel/src/desktop/browser.rs:27-31` |
| BUG-04 | three page caps | ✅ true | kernel `browser.rs:23` = 1 500 000 · `engine.rs:16` = 2 MiB · `http.rs:20` = 1 MiB · `docs/webcore.md` says 2 MiB |
| BUG-05 | display list cannot carry a link | ✅ true | `layout.rs:39` `DrawCmd` has no link field; `browser.rs` has scrolling only, no hit-test |
| BUG-06 | monospace-only metrics | ✅ true | `font-family` is not parsed anywhere (no hit in `rustos-web/src`) |
| BUG-07 | descendant selectors not split | ✅ true | `stylesheet.rs:34` `rsplit(['>', '+', '~'])` — whitespace missing |
| BUG-08 | `build.yml` clippy/tests are tolerant | ✅ true | `build.yml:49,62` `continue-on-error: true`, no gate step |
| BUG-09 | Dependabot workflow rewrites its config | ✅ true | `.github/workflows/dependabot.yml:36` `cat << 'EOF' > .github/dependabot.yml` |
| BUG-10 | workflow filename typo | ✅ true | `.github/workflows/ules-brainstormer-orchestrator.yml` |
| BUG-11 | Pages green, publishes nothing | ⚠️ **fixed on 2026-12-06** | org policy + repo source flipped by the owner; run `47695184944` deployed `e707e0a`; `GET /repos/…/pages` returns the live record |
| BUG-12 | actions pinned by tag | ✅ true | `checkout@v7`, `cache@v6`, `configure-pages@v6.0.0` … vs `dtolnay/rust-toolchain@7c8d7d1…` |
| BUG-13 | `[profile.dev]` is a release build | ✅ true | `Cargo.toml:17-21` `opt-level = 3`, `lto = "fat"`, `codegen-units = 1` |
| BUG-14 | `panic = "abort"` in dev is ignored for tests | ✅ true (documented Cargo behaviour) | Cargo Book: "Tests, benchmarks, build scripts, and proc macros ignore the panic setting" |
| BUG-15 | claim drift in kLOC/test counts | ⚠️ **partly fixed** | `docs/build_tooling.md` 44 → 66 in PR #166; README already says ≈15 kLOC; no automatic check yet |
| BUG-16 | in-scope parsers are not fuzzed | ✅ true | only the fixed fixtures in `tools/webprobe.py` |
| BUG-17 | auto-generated "Build Success" issues | ⚠️ **fixed** | PR #162; `gh issue list` → 0 open issues |
| BUG-18 | no `virtio-net` | ✅ true | `kernel/src/hardware/` has e1000 + rtl8139 only; `docs/TODO.md` P0 |

Two audit statements that are wrong in detail: BUG-02 step 1 ("assert the encoder
sends `Accept-Encoding: identity`") is already implemented and BUG-11 is not an
open item. They are marked above instead of being "fixed" twice.

---

## 1. Queue — this turn

- [x] **BUG-07 · descendant selectors** — split the subject on ASCII whitespace
      as well, keep "right-most compound is the subject", tests for `.nav a`,
      `div > p`, `ul li.item`, `a:hover`, `*`, `h1, h2 .x` and specificity order.
      Docs: `docs/webcore.md` states the limitation honestly.
      PR: `fix(web): treat whitespace as a descendant combinator` ·
      tests: 5 new unit tests in `rustos-web/src/stylesheet.rs`
- [x] **BUG-03 · orphaned doc comment** — remove the two stale lines above
      `enum HostLookup`; grepped `kernel/src/desktop/` for the same pattern
      (no further instance).
- [x] **BUG-08 · a gate that cannot fail** — give the tolerant steps `id:`s and
      add a final `🚦 Gate` step that exits non-zero when either outcome is not
      `success`, so the master pipeline can finally go red; `docs/ci.md`
      paragraph updated. The tolerant steps stay (the AI reporter needs logs).
- [x] **BUG-09 · Dependabot self-rewrite** — create `.github/dependabot.yml`
      only when it is missing (`[ -f … ] || cat > …`), so manual edits survive;
      root `cargo` entry covers the workspace members (incl. `rustos-web`),
      which is why there is no separate entry.
- [x] **BUG-10 · filename typo** — `git mv` to
      `jules-brainstormer-orchestrator.yml` + `docs/ci.md` table.
- [x] **BUG-14 · `panic = "abort"` in dev** — document the Cargo rule in
      `docs/build_tooling.md` instead of "fixing" it twice.

## 2. Queue — next (each its own PR)

- [ ] **BUG-04 · one page cap** — re-export `engine::MAX_PAGE_BYTES` (2 MiB) and
      delete the kernel constant; add `Layout::truncated` and render
      "page truncated at N bytes" as the last line; contract test that kernel,
      engine and `http.rs` budgets agree; update `docs/webcore.md`.
      *Why not now:* touches `layout.rs`, `engine.rs` and `browser.rs` in one PR
      and cannot be compiled locally (no crates.io access in the sandbox), so it
      needs a CI round of its own.
- [ ] **BUG-05 · clickable links** — `Layout.links: Vec<String>` +
      `DrawCmd::Text { link: Option<u16> }` + hit-test in `browser.rs` +
      underline in the UA stylesheet; cap at 4 096 entries; tests for
      `resolve()` and for rejecting `javascript:`/`mailto:`/`https:`.
- [ ] **BUG-02 · legible compression failure** — render the
      `unsupported_encoding()` reason into the page area (not only the toolbar)
      and make `httpbin.org/gzip` a fixture. Real inflate (`miniz_oxide`,
      `no_std` + `alloc`) is a separate PR with a 100:1 bomb guard.
- [ ] **BUG-15 · claim-drift gate** — extend `tools/rustos_lib.py`: compute kLOC
      from the tree and compare with the README claim, and require the
      "83 lib / 35 contract / N python" numbers to agree across `README.md`,
      `docs/webcore.md` and `docs/status_analysis.md`. Adding tests changes the
      Python count, so the same PR has to update every mention (that is the
      point of the gate).
- [ ] **BUG-12 · pinning** — pin every third-party action by commit SHA with a
      `# vX.Y.Z` comment and let the `github-actions` Dependabot ecosystem bump
      them; `SECURITY.md` already calls this a critical class.
- [ ] **BUG-16 · fuzzing** — `fuzz/` with `cargo-fuzz` targets for
      `Document::parse`, `ResponseParser::feed` (random split points),
      `Url::parse` + `resolve`, `StyleSheet::parse` and parse→layout, seeded
      from `rustos-web/tests`; nightly job, crashes as regression tests.
      *Blocked locally:* `cargo-fuzz` and the corpus need crates.io, which the
      agent sandbox cannot reach — the CI job can do it.

## 3. Deferred, with reasons (do not "fix" blind)

- 🧊 **BUG-01 TLS** — a multi-PR project, not a patch: the audit's own advice is
  a design doc (`docs/tls.md`) first, and it needs an entropy source + a pinned
  root store. Decision to take with the owner: `embedded-tls` versus
  `rustls` + `rustls-rustcrypto`.
- 🧊 **BUG-13 dev profile** — changing `opt-level`/`lto` changes build time and
  possibly QEMU behaviour, and this sandbox cannot compile the kernel, so the
  "measure before/after" requirement of the audit cannot be met here. Keep the
  release profile untouched; the change belongs in a PR with CI timings.
- 🧊 **BUG-18 virtio-net** — already the top P0 in `docs/TODO.md`; it is a
  driver, not a audit fix, and needs QEMU runs to validate.
- 🧊 **BUG-06 font metrics** — document as a limit (one line in
  `docs/webcore.md`), no code change planned until real font support exists.

---

## 4. Verification used for every item

```bash
python3 tools/rustos.py docs                # links + claim consistency
python3 -m unittest discover -s tools/tests # 66 tests (5 skipped without rustc)
node --check site/assets/app.js            # only when site/ changes
git diff --stat                            # nothing deleted by accident
```

Rust changes cannot be compiled in this sandbox (no crates.io), so `cargo test`
runs in CI: the PR body must quote the Verify run ID and SHA, never "CI is green"
without evidence.

---

## 5. Log

| Date | Item | Result |
| --- | --- | --- |
| 2026-12-06 | audit read, all 18 claims re-verified against the code | 2 claims corrected (BUG-02 step 1, BUG-11), 19 files read |
| 2026-12-06 | BUG-07 | fixed + 5 tests, `docs/webcore.md` updated |
| 2026-12-06 | BUG-03 / 08 / 09 / 10 / 14 | fixed, docs updated in the same commit |
