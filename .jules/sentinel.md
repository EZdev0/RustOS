Date and Title: 2026-10-17 - Fix Panic Risk and Slicing in fs Module
Finding: `unwrap()` and direct slice indexing in `kernel/src/fs/mod.rs` (write_file and delete_file) could trigger unrecoverable Kernel Panics if the path was incorrectly split.
Root Cause: The filesystem parser directly sliced string parts without validating their existence safely through standard Rust abstractions.
Prevention: Replaced slicing and `unwrap()` with `split_last().ok_or(FsError)` to enforce safe memory bounds checking and correct error propagation in Ring 0.
### Bash Variable Naming Constraints in GitHub Actions
When writing shell scripts in GitHub Actions (or generally in bash), variables must follow standard shell naming conventions: they can contain alphanumeric characters and underscores, but not periods (`.`).

Using a name like `os.makedirs_cmd` causes bash to interpret it as an external command named `os.makedirs_cmd` rather than variable assignment (which resulted in a 127 `No such file or directory` error). Replacing it with `OS_MAKEDIRS_CMD` correctly parses as a variable assignment.

---
Date and Title: 2026-11-09 - CI Gate That Could Not Fail (clippy/test were decorative)
Finding: `.github/workflows/build.yml` runs clippy and the test suite with `continue-on-error: true`. A step can only be evaluated as failed when the job fails, so a clippy warning or a failing test produced a green run: the pipeline only opened an AI-written issue.
Root Cause: "report, don't block" was applied to the *gate* steps instead of to the *analysis* steps. Combined with the QEMU panic grep being wrapped in `|| true`, nothing in the pipeline could ever turn red.
Prevention: a second workflow (`verify.yml`) re-runs fmt/clippy/tests/docs/boot without `continue-on-error` and exposes one required check named `verify`. Analysis steps may stay tolerant; gates may not.

Date and Title: 2026-11-09 - Panic Handler Was Blind on Headless Runners
Finding: the kernel's panic handler painted a red screen and stopped. In CI there is no display, so a panic looked exactly like a successful boot.
Root Cause: all diagnostics went to the framebuffer; the serial port was only used by optional `serial_println!` calls that no boot path performed.
Prevention: `serial::init_early()` + a `[boot]` banner in `kernel_main`, and `serial::write_bytes_raw`/`panic_write` in the panic handler (raw port I/O: no locks, no allocator, guarded busy-wait). `tools/rustos.py qemu` now fails when the banner is missing.

Date and Title: 2026-11-09 - Documentation Drift Was Invisible
Finding: `README.md` claimed `codegen-units = 8` while `Cargo.toml` used `1`, and described a `.cargo/config.toml` that did not exist in the repository.
Root Cause: prose was the only source of truth for build-profile facts, and nothing compared prose with manifests.
Prevention: `python3 tools/rustos.py docs` treats the repository as data — it verifies markdown links, that every `docs/*.md` is indexed, that the README's `codegen-units` claim matches `Cargo.toml`, and that referenced config files exist. Run in CI on every push.

Date and Title: 2026-11-09 - Section Regex Leaked Across TOML Profiles
Finding: a unit test for `parse_release_profile` proved that the terminator `(?:\n\[|\Z)` missed indented section headers, so `[profile.dev]` keys were attributed to `[profile.release]`.
Root Cause: the regex assumed section headers always start in column 0.
Prevention: `\n\s*\[` and a regression test. General rule: every parser in `tools/` gets a fixture with *unusual but legal* formatting, not just the formatting of today's file.

Date and Title: 2026-11-09 - Boot-Time Page Fault in the e1000 Driver (hidden for months)
Finding: with a NIC present (`QEMU`'s default user-mode network), the kernel page-faulted at boot while reading `BAR0 + 0x5400` (the e1000 MAC register) — address `0xfeb85400`, error code `0x0`. The bootloader's page tables map the kernel, the boot info and the framebuffer, but not PCI BARs.
Root Cause: `E1000::new` performs a `read_volatile` on MMIO immediately after PCI enumeration, assuming the window is mapped. The panic handler only painted the framebuffer, so on a headless runner the panic was invisible: the pipeline's `grep -iE "panic|triple fault|exception"` saw nothing and reported success. The kernel had been dying at boot in CI whenever a NIC was attached.
Prevention: (1) the panic handler duplicates its report to COM1 through raw port I/O (`serial::panic_write`), so a panic is always observable; (2) `kernel/src/paging.rs` answers "is this virtual address mapped?" by walking CR3 without side effects; (3) `init_e1000` refuses to touch a BAR that is not mapped and logs `[net] ... networking disabled` instead of taking the machine down. A driver must never assume that firmware mapped its MMIO window.

Date and Title: 2026-11-09 - "Tolerant" CI Steps Cannot Fail
Finding: the master pipeline ran the QEMU boot check as `timeout 10 qemu ... || true` followed by a grep. Since the kernel printed nothing on serial, `qemu_output.log` was empty and the grep always passed. Combined with `continue-on-error: true` on the clippy and test steps, the pipeline could not turn red.
Root Cause: tolerance was applied to gates instead of to the reporting steps, and the boot check had no positive signal ("did it boot?") — only the absence of a negative one.
Prevention: the boot check now requires the `[boot]` banner *and* the absence of panic markers, and the failures are published as annotations (`python3 tools/rustos.py annotate`) so they remain readable even when job logs or artifacts are unreachable.

Date and Title: 2026-12-06 - GitHub Pages Had Two Gates, and Both Were Invisible to the API
Finding: enabling Pages for `site/` took three attempts because "Settings → Pages" showed *"Pages on this repository are disabled. Please contact your organization administrators"* — an **organization** policy, not a repository setting. Only after *Organization → Settings → Access → Member privileges → Pages creation → Public* was ticked did the repository page offer *Source: GitHub Actions*.
Root Cause: two independent switches with the same symptom surface. The repository source (`configure-pages` → `Get Pages site failed`) and the org policy (`members_can_create_pages`) both block publishing, and neither is readable or writable with the automation token: `GET /repos/…/pages` → `404`, `POST /repos/…/pages` → `403`, `PATCH /orgs/EZdev0` → `403` (fine-grained integration token, no org administration scope). Documentation listed only the repository switch.
Prevention: `docs/ci.md` documents both gates, their exact click paths, the order to flip them in, and the API responses; the Pages workflow treats a missing site as non-fatal (`continue-on-error` + warning annotation) so CI never goes red over a settings problem. General rule: when a platform refuses with "contact your administrators", look one level above the repository and record both levels in the docs.

Date and Title: 2026-12-06 - `workflow_dispatch` Is Not a Publish Button for the Automation
Finding: `gh workflow run pages.yml --ref main` failed with `403 Resource not accessible by integration` on `POST /actions/workflows/{id}/dispatches`, although the same token can push branches and merge PRs. The Pages deploy therefore could not be triggered directly and looked "broken" while it was only a permissions gap.
Root Cause: `actions: write` is a separate permission from `contents: write`/`pull_requests: write`, and the integration token does not have it. The workflow's `workflow_dispatch` trigger is declared for humans using the web UI, not for the bot.
Prevention: publish by merging a `site/**` change on `main` (the path filter is the trigger), and say so in `site/README.md` and `docs/ci.md` next to the trigger table instead of retrying the dispatch.

Date and Title: 2026-12-06 - The Page Went Blank Without JavaScript, and Two APIs Threw Before Anything Ran
Finding: the landing page hid every `[data-reveal]` element on load (CSS `opacity: 0`) and revealed it from `app.js`. Worse, `app.js` died on its third line in a DOM without `matchMedia` (`TypeError: window.matchMedia is not a function`), so a browser that blocked the script — or any embedder without those APIs — showed an empty page: no reveals, no counters, no clock, no tabs.
Root Cause: progressive enhancement was inverted (hide first, reveal later) and two browser APIs were assumed instead of feature-checked. A jsdom run against the real file exposed both; a screenshot would not have.
Prevention: (1) an inline `<head>` script adds `.js` to `<html>`, and only `.js [data-reveal]` is hidden — with a 4 s failsafe that un-hides everything if `app.js` never sets `window.__rustosReady`, plus a `<noscript>` rule; (2) `matchMedia`/`requestAnimationFrame`/`performance.now` are guarded with fallbacks; (3) the page is validated in a real DOM (jsdom with the actual remote script) before merging, not only by reading the CSS.

Date and Title: 2026-11-09 - Whitespace Is the Descendant Combinator (and was not treated as one)
Finding: `Selector::parse` split complex selectors on `>`, `+` and `~` only. `.nav a` therefore stayed one string and was parsed as the compound `a.nav` — "an `a` that has the class `nav`", which matches almost nothing on a real page. Class-scoped rules, the most common form on the web, silently did nothing.
Root Cause: the splitter listed the *explicit* combinators and forgot the implicit one. The module doc even said "the right-most compound is used", so the code contradicted its own contract.
Prevention: `is_combinator()` treats ASCII whitespace as a combinator too, and the regression tests use a selector whose ancestor carries a class/id (`.nav a`, `#main p`, `body > div.content ul li.item`) — the shape that actually failed. Rule: when a parser handles "everything except a separator", enumerate the separator set from the grammar, not from memory (MDN: descendant combinator = one or more whitespace characters).

Date and Title: 2026-11-09 - A Workflow Rewrote a Config It Did Not Own
Finding: `.github/workflows/dependabot.yml` ran `cat > .github/dependabot.yml` on every weekly run and pushed the result to `main`. Any reviewed change — an extra ecosystem, grouping, ignore rules — was reverted within a week, silently, by a bot commit. It also `sed`-deleted a `Cargo.lock` line from `.gitignore`, which was a no-op that would have broken scanning if the rule ever came back.
Root Cause: "make sure the file exists" was implemented as "write the file", and the write went straight to the default branch.
Prevention: create only when missing, validate what exists, fail when `Cargo.lock` is not tracked (that is what Dependabot actually needs), and never push a modification the repository did not ask for. Two paths are covered by a scratch-repo test, so the "keep the hand-edited file" branch cannot rot.

Date and Title: 2026-11-09 - Documented Test Counts Are Claims, Not Facts
Finding: README, `docs/webcore.md`, `docs/status_analysis.md` and the landing page all said "83 lib tests"; the sources contained 87 by the time the audit ran, and the site counter said 184 while the real total was 193.
Root Cause: prose was the only place the numbers lived, and nothing compared them with the tree.
Prevention: `count_host_tests()` derives the counts from `#[test]`/`def test_` and `test_count_consistency()` fails the `docs` gate when a claim disagrees. Updating a number is now a by-product of adding a test instead of a separate act of discipline.
