# CI pipelines: what runs, what blocks a merge, how to reproduce locally

RustOS has two GitHub Actions workflows with different jobs:

| Workflow | File | Purpose | Blocks merges? |
| --- | --- | --- | --- |
| ✅ **RustOS Verify** | `.github/workflows/verify.yml` | hard gate: formatting, lints, tests, docs, boot | **yes** (required check `verify`) |
| 🦀 **RustOS Master Pipeline** | `.github/workflows/build.yml` | images, analysis report, releases, AI reporter | no (reporting/publishing) |
| 🌐 **Pages** | `.github/workflows/pages.yml` | publishes the static site in `site/` | no |
| 🔄 Dependabot Auto-Installer | `.github/workflows/dependabot.yml` | creates the Dependabot config only when missing, then audits workspace crates | no |
| 🤖 Multi-agent workflows | `.github/workflows/rustos-*.yml`, `jules-brainstormer-orchestrator.yml`, `jules-owner-single-session.yml` | issue/PR automation, local-LLM tooling | no |

## Why two pipelines?

The master pipeline is intentionally *tolerant*: it runs clippy and tests with
`continue-on-error: true` so that a failure still produces a log, a QEMU serial
capture, and an AI-written issue. The side effect is that **a clippy or test
failure cannot turn that pipeline red** — it reports success and only opens an
issue. That is a reasonable release pipeline but a bad gate.

The tolerant steps carry an `id` (`clippy`, `tests`) and a
`🧾 Tolerant checks summary` step writes their outcomes into the job summary, so
"green master pipeline, red verify" is visible in one place instead of being
invisible. `build.yml` still cannot *block* on them — `continue-on-error` is what
keeps the log/AI-issue path alive — which is exactly why the release job refuses
to publish without a green **Verify** run for the same commit.

`verify.yml` therefore re-runs the important checks in strict mode
(`-D warnings`, no `continue-on-error`) and publishes a single required status
check named `verify`. The tolerant steps in `build.yml` now say so explicitly
("`✅ RustOS Verify` is the blocking gate") instead of looking like a real gate,
and the release body is written through a heredoc so its markdown is not full of
literal `\n` sequences.

### What `verify.yml` does

```text
tooling   python3 -m unittest discover -s tools/tests
          python3 tools/rustos.py docs      (links; every docs/*.md indexed;
                                             README profile claims; and the
                                             documented test counts are derived
                                             from the sources — a `83 tests`
                                             claim fails once a 84th test exists)
          python3 tools/rustos.py doctor
fmt       cargo fmt --all -- --check
clippy    -p rustos-web -p builder --all-targets -- -D warnings
          -p kernel --target x86_64-unknown-none -Z build-std=… -- -D warnings
test      cargo test --workspace --exclude kernel
          cargo test -p rustos-web --lib
          python3 tools/webprobe.py --check          (renders the engine's display
                                                      lists and checks invariants)
          python3 -m unittest discover -s tools/tests
boot      python3 tools/rustos.py build            (kernel + MBR image)
          python3 tools/rustos.py qemu --net none    (15 s, no NIC: must boot)
          python3 tools/rustos.py qemu --net rtl8139 (20 s, Realtek: driver up,
                                                      DHCP lease, `[net] online`)
          python3 tools/rustos.py qemu --net e1000   (20 s, Intel: driver up,
                                                      DHCP lease, `[net] online`)
ai-report only on main when something failed → opens a READ-ONLY issue
verify    aggregates the five jobs; fails if any of them did not succeed
```

All jobs run on `ubuntu-latest`, use `concurrency` cancellation, cache
`~/.cargo/registry` + `target`, and have explicit `timeout-minutes` so a hung
QEMU cannot burn the run budget.

### Failure output you can actually read

Job logs and uploaded artifacts live on a storage host that automation cannot
always reach. Therefore every failing step publishes its diagnostics twice:

* `python3 tools/rustos.py annotate --file <log> [--mode clippy]` turns the last
  lines (or the compiler diagnostics) into `::error::` annotations, which are
  readable through the checks API, and
* `tools/ci/publish_logs.sh` force-pushes the captured logs to the `ci-logs`
  branch (`contents: write` is granted to the clippy and boot jobs only).

Both mechanisms were the reason the boot-time page fault described below could
finally be diagnosed: `git show origin/ci-logs:qemu_serial.log` contained the
full panic.

### Bugs this pipeline found on its first runs

| Bug | How it showed up |
| --- | --- |
| Kernel page-faulted at boot whenever a NIC was attached (unmapped PCI BAR) | serial log contained `[PANIC] ... PAGE FAULT ... 0xfeb85400` |
| Panic handler was invisible headless (framebuffer only) | the log above was empty before the serial change |
| README claimed `codegen-units = 8`, a `.cargo/config.toml` that does not exist | `tools/rustos.py docs` |
| `clippy::collapsible_match` in the browser app | kernel clippy job |
| A non-existent action SHA (`dtolnay/rust-toolchain@6d653a…`) | `cargo fmt` job failed at setup |

### The boot test is real

`kernel_main` prints a banner on COM1 *before* it touches the framebuffer:

```text
[boot] RustOS 0.2.0 entering kernel_main
[boot] heap ready (16384 KiB)
[boot] framebuffer 800x600 (3 bpp)
[boot] entering scheduler loop
```

The panic handler writes `[PANIC] …` to the same port (raw port I/O, no locks, no
allocation), so `tools/rustos.py qemu` can distinguish three outcomes:

* no `[boot]` banner → the kernel never started (bootloader/emulator problem),
  * the NIC boot tests require a driver to come up (`[net] <driver> up`), an
    address from DHCP or the static fallback (`[net] dhcp: …` / `[net] ip: …`)
    and a gateway that answers ping (`[net] online`), so "device found but dead"
    fails the same way "no device at all" does. This applies to **every** model
    with a driver (`e1000`, `rtl8139`); the rtl8139 run used to check panics
    only and therefore passed while completely offline,
* both NIC runs always execute (`continue-on-error` plus a summary step), so a
  failing rtl8139 test can no longer hide the e1000 result. The serial logs are
  kept separately as `target/qemu_serial-<model>.log`.
* `[PANIC]`/`Exception`/`triple fault` markers → a regression,
* banner without markers → pass.

### Supply chain: every action is pinned to a commit SHA

All `uses:` references in `.github/workflows/*.yml` point at a 40-character
commit SHA with the human-readable tag in a trailing comment
(`actions/checkout@3d3c42e5… # v7`). A mutable tag — `@v7`, and especially
`dtolnay/rust-toolchain@master` — lets the code that runs with repository write
permissions change without a commit here; a SHA cannot move.

`python3 tools/rustos.py docs` enforces it (`check_action_pins`), so a new
`uses: …@v9` fails the gate instead of quietly shipping. Dependabot's
`github-actions` ecosystem still proposes the updates, which arrive as SHA bumps
with a matching comment.

### Dependabot config is owned by the repository, not by a workflow

`.github/workflows/dependabot.yml` used to `cat >` a fresh config on every
scheduled run and push it to `main`, which reverted any reviewed change (an extra
ecosystem, grouping, ignore rules) within a week. It now creates the file only
when it is missing, validates an existing one (`version: 2`, at least one
`package-ecosystem`, warns when `github-actions` is absent), and fails when
`Cargo.lock` is not tracked — Dependabot resolves Cargo versions from the
committed lockfile. The old `sed` that deleted a `Cargo.lock` line from
`.gitignore` is gone; it was a no-op that would have broken scanning if the rule
ever came back.

The root `cargo` entry (directory `/`) covers the whole workspace
(`builder`, `kernel`, `rustos-web`), because all three are members of the root
workspace and share one lockfile. The previous per-crate entries were redundant.

## Reproducing CI locally

```bash
python3 tools/rustos.py doctor            # toolchain, target, qemu, image
python3 tools/rustos.py verify            # everything except kernel clippy
python3 tools/rustos.py verify --full     # + clippy for x86_64-unknown-none
python3 tools/rustos.py build && python3 tools/rustos.py qemu
```

Same commands, same exit codes: `0` success, `1` failure, `2` missing tooling.

## The AI failure reporter

Per the project rules (`.agents/AGENTS.md`), a local LLM analyses failures:

* the master pipeline installs Ollama and pulls `qwen2.5-coder:3b` **only after**
  a failure/success of the build job, and
* the verify pipeline does the same in an `ai-report` job that is limited to
  `main`, runs *after* everything else, and has **read-only** code access: it
  creates an issue with the job results and the model's suggestion, never a
  commit, branch or PR.

### Supply-chain note

`curl -fsSL https://ollama.com/install.sh | sh` executes a remote script inside
CI. It is gated by `if: failure()`/`ref == main`, does not receive repository
write tokens beyond `issues: write`, and runs after the build, but it is still a
moving target. Follow-up (tracked in `SECURITY.md`): pin the installer by SHA-256
or use a container image digest. The reporter is best-effort: `|| true` keeps a
failed install from hiding the real job failure.

## Verified state

Both pipelines were re-run on 2026-11-09 and are green end to end:

| Run | Workflow | Result |
| --- | --- | --- |
| `42701358011` | ✅ RustOS Verify | 7/7 jobs: tooling & docs, fmt, clippy host, clippy kernel, tests, build & boot (two QEMU boots), `verify` |
| `42701357544` | 🦀 RustOS Master Pipeline | 3/3 platforms built, image analysis succeeded, summary succeeded (release skipped on PRs) |

Kernel clippy runs with `-D warnings` against `x86_64-unknown-none`, so the
bare-metal code is linted as strictly as the host crates. The only finding that
was still open after the first green run was `cargo`'s optional
`unused_crate_dependencies` note about `volatile` in `kernel/Cargo.toml`; it is a
nightly `cargo` lint, not a `rustc`/clippy warning, and it does not fail the job.

## Artifacts

| Artifact | Content | Retention |
| --- | --- | --- |
| `rustos-image-verify` | `my_rust_os_desktop.img`, `qemu_serial.log` | 7 days |
| `clippy-host.log`, `clippy-kernel.log` | full lint output | 7 days |
| `boot.log`, `boot-none.log` | output of both boot tests | 7 days |
| `verify-report` | `target/rustos-status.json` (workspace, image, docs status) | 7 days |
| `RustOS-Limbo-Image-*` | per-OS images from the master pipeline | 14 days |
| `RustOS-Analysis-Report` | binwalk/fdisk report | 14 days |

## Release flow

`build.yml` builds the image on Linux, macOS and Windows, scans it with
`binwalk`/`fdisk` on Linux, writes `update_manifest.json` (size + CRC32), and
creates a GitHub release `v1.0.<run_number>`. The in-OS Update Center consumes
exactly that manifest (`kernel/src/desktop/updater.rs`).

### What must be green before a release is published

A release is only created when all of the following hold. Until 2026-11 none of
them did, which is how an image with a completely dead network stack could ship
for months.

| Gate | Job | Enforced by |
| --- | --- | --- |
| Kernel builds on Linux/macOS/Windows | `build` | matrix job |
| Image boots and prints its banner | `build` (Linux) | `tools/rustos.py qemu --net none` |
| Desktop boots without any NIC | `network-boot` | `tools/rustos.py qemu --net none` on the **artifact** |
| NIC driver comes up **and** reaches `[net] online` | `network-boot` | `qemu --net rtl8139`, `qemu --net e1000` |
| Format, clippy, tests, docs, boot | `verify.yml` | `Require a green Verify run for this commit` polls the Verify run of the same SHA |

The published asset set is fixed to `my_rust_os_desktop.img`,
`rustos-analysis-report.txt` and `update_manifest.json`. Anything else that a
job uploaded (e.g. the `RustOS-Network-Boot-Logs`) stays an artifact and is not
attached to the release, and a missing image or report fails the job instead of
producing an empty release — that is how `v1.0.191`–`v1.0.198` ended up with
nothing but a manifest.

`summary` treats `build`, `analysis` and `network-boot` as critical and exits
non-zero if one of them failed, and `release` waits on `summary`. The Verify gate
polls `actions/workflows/verify.yml/runs?head_sha=<sha>` for up to 40 minutes and
refuses to publish on `failure`, `cancelled` or timeout. Crash reports
(`IS_PRERELEASE=true`) skip that gate on purpose so a broken build still produces
a diagnostic artifact.

The old smoke test replaced by this was:

```bash
timeout 10 qemu-system-x86_64 -drive … -serial stdio … || true
grep -iqE "panic|triple fault|exception" qemu_output.log
```

It attached no NIC and accepted an empty log, so it could not notice the failure
it was supposed to catch.

## The Pages site

`site/` is a hand-written static site (no build step, no CDN dependencies:
inline SVG, system fonts, one stylesheet and one script). It is published by
`.github/workflows/pages.yml`, which runs on pushes to `main` that touch
`site/**` (and on `workflow_dispatch`) and uploads `site/` as the Pages
artifact.

**Live URL: <https://ezdev0.github.io/RustOS/>** (404 page: `site/404.html`).

### Deployment settings as configured

Taken from `GET /repos/EZdev0/RustOS/pages`, i.e. from the API, not from memory:

| Setting | Value |
| --- | --- |
| `html_url` | `https://ezdev0.github.io/RustOS/` |
| `build_type` | `workflow` (not "deploy from a branch", no Jekyll) |
| `source` | branch `main`, path `/` (only used for metadata in workflow mode) |
| `public` | `true` |
| `https_enforced` | `true` |
| `custom_404` | `false` — `site/404.html` is picked up by convention |
| organization policy | *Member privileges → Pages creation → **Public** ✓* |

### How a deploy is triggered

| Trigger | Works? | Notes |
| --- | --- | --- |
| push to `main` touching `site/**` | yes | the normal path: merge a site change |
| `workflow_dispatch` (web UI) | yes | *Actions → Pages → Run workflow* |
| `gh workflow run pages.yml` from automation | **no** | `403 Resource not accessible by integration`: the token has no `actions: write` |
| `POST /repos/…/pages` | **no** | `403`, and `GET` is `404` until a deploy has happened |

So an automated change to the site is published by merging a `site/**` commit —
not by trying to dispatch the workflow. The deploy job needs the
`github-pages` environment; `deploy-pages` prints the resulting URL in its step
summary.

**One-time setup by the repository owner:** *Settings → Pages → Build and
deployment → Source: **GitHub Actions***. Until that switch is flipped,
`actions/configure-pages` fails with `Get Pages site failed`; the workflow
catches that (`continue-on-error`) and only emits a warning, so it never turns
red and never blocks the repo. Re-run the workflow (or push to `site/`) after
enabling Pages and the site goes live on the first run.

### Troubleshooting: "Pages on this repository are disabled"

RustOS lives in the `EZdev0` **organization**, so there are two switches, and
the repository one cannot overrule the organization one:

| Gate | Where | Symptom if closed |
| --- | --- | --- |
| Organization policy | Organization → Settings → Access → **Member privileges** → *Pages creation* → **Public** | repo *Settings → Pages* shows `Pages on this repository are disabled. Please contact your organization administrators` |
| Repository source | *Settings → Pages → Build and deployment → Source: **GitHub Actions*** | the Pages workflow logs `Get Pages site failed` and skips the deploy |

The organization policy applies to every repository of the organization and is
not bypassed by repository admin rights, so an owner has to tick **Public** and
save once. Both settings are UI-only for us: `POST /repos/…/pages` and
`PATCH /orgs/EZdev0` answer `403 Resource not accessible by integration` with
the token the automation runs under, which is why this stays a manual step.

Order of operations: organization policy first, then the repository source,
then re-run the Pages workflow — otherwise the workflow still skips and the
site stays unpublished.

The build job also stamps the newest release tag into the header badge
(`gh api repos/<owner>/<repo>/releases/latest`), so the version shown on the
site cannot drift from the actual release.

Preview locally:

```bash
python3 -m http.server 8080 --directory site
# http://localhost:8080
```
