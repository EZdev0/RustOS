# Status analysis — what the repository looks like right now

Every number below was taken from the GitHub API, the workflow files or a local
test run; nothing is from memory.

Sections 1–6 are the snapshot taken at the branch point `2d39c34` (merge of
PR #153) and are kept as history. **Section 7 is the current state** — read that
first.

## 1. Where the code stands

| Area | State |
| --- | --- |
| CI (`verify.yml`) | green on `main` (run 43515811547, `3d48acb`) |
| Release pipeline (`build.yml`) | green (run 43515811657, `3d48acb`) |
| Networking | e1000 **and** rtl8139 reach `[net] online` in CI (ARP, ICMP, DHCP, HTTP frames) |
| Tests | 66 Python tests (5 skipped without `rustc`), 83 `rustos-web` lib tests, 35 contract tests |
| Docs gate | `python3 tools/rustos.py docs` → ok |
| Open PRs | #157 (Dependabot: `bit_field` 0.10.3 → 0.10.4), all checks green |
| Open issues | #156 only — an auto-generated "Build Success" report, i.e. noise |

`main` is one commit ahead of the branch point (`3d48acb`, Dependabot bump of
`softprops/action-gh-release` to 3.0.4); both workflows are green on it.

## 2. Release history: nothing shrank

The claim "assets shrank, there used to be a *universal* file" does not hold up
against the API:

* the last **100** releases were checked; the asset set is stable at
  `my_rust_os_desktop.img`, `rustos-analysis-report.txt`,
  `update_manifest.json` (87/77/22 occurrences — the two early ones simply
  predate the report and the manifest),
* **no** asset containing `universal` exists in any of them,
* the image is always exactly **2 589 696 bytes**, but the SHA-256 differs for
  every release (`v1.0.231` ≠ `v1.0.250` ≠ `v1.0.253`). A constant size with
  changing content is what the `bootloader` crate's disk image produces; it is
  not a stale or truncated artifact. `docs/TODO.md` already records this.

The only real gap: there is no ISO next to the raw image, so VirtualBox/VMware
users have to convert. (Tracked in `docs/TODO.md`, P2.)

## 3. The structural risk that was fixed (PR #158, #160)

`build.yml` used to boot the release image like this:

```bash
timeout 10 qemu-system-x86_64 -drive format=raw,file=target/my_rust_os_desktop.img \
  -display none -serial stdio -no-reboot > qemu_output.log 2>&1 || true
grep -iqE "panic|triple fault|exception" qemu_output.log
```

No NIC, `|| true` and a three-word grep: a release could ship with a dead
network stack (the failure that shipped for months), an empty log counted as a
pass, and a red `verify` run could not block publishing.

Now enforced:

| Gate | Where |
| --- | --- |
| boot banner + panic markers, no NIC | `build` (Linux), `network-boot` |
| `[net] online` with rtl8139 **and** e1000, on the artifact that is released | `network-boot` |
| green `verify.yml` run for the same commit | `release` (polls the API, 40 min budget) |
| fixed asset set, no release without an image/report | `release` |

Verified end to end on `main`: run 47511362169 published `v1.0.256` only after
the gate step succeeded, and `v1.0.258` carries exactly
`my_rust_os_desktop.img`, `rustos-analysis-report.txt`, `update_manifest.json`.

## 4. Quality findings that are still open

| Finding | Source | Status |
| --- | --- | --- |
| "1 documented unsafe block" out of 41–59 unsafe blocks | KernelUnsafeAudit bot | open; the e1000/rtl8139 MMIO helpers now carry `# Safety` docs, the rest not |
| 5 render tests skip when `rustc` is missing | local run | acceptable (guarded skip), but CI must keep them enabled |
| Auto-created "Build Success" issues | ChatOps workflow | **fixed**: green builds write to the job summary instead of opening an issue, and Ollama only runs on failure |

## 5. Biggest functional gaps

1. **`virtio-net`** — the default NIC on KVM/cloud and one of Limbo's options.
   Without it, most virtualised hosts fall back to emulated e1000 or have no
   network at all. Highest value per line of code.
2. **`pcnet` / `ne2k_pci`** — the remaining Limbo presets; today they end up as
   `[net] unsupported NIC`.
3. **TLS 1.3** — the browser rejects `https://` in the URL parser, so every
   modern site fails before a packet is sent.
4. **IPv6** — the stack is IPv4-only although smoltcp supports v6.
5. **32-bit** — RustOS is x86_64-only (documented in `docs/limbo.md`); a 32-bit
   port is a rewrite of the paging/boot path, not a setting.

## 6. Recommended order

1. Add the strict boot tests (`--net e1000`, `--net rtl8139`) to `build.yml` and
   make the release job depend on `verify.yml`.
2. Merge Dependabot #157 (green), close #156, delete `ci-logs`.
3. `virtio-net` driver behind the existing `Nic` enum (no trait objects needed).
4. TLS 1.3 for `https://`, starting with X25519 + AES-GCM + SHA-256.
5. `pcnet`/`ne2k_pci`, then IPv6.

## 7. Current snapshot (2026-12-06, `98822e1`)

| Area | State |
| --- | --- |
| `main` | `98822e1` — merge of PR #165; nothing open (0 PRs, 0 issues) |
| ✅ RustOS Verify | green (`verify` required check) |
| 🦀 Master Pipeline | green; latest release **`v1.0.267`**, still exactly 3 assets |
| 🌐 Pages | **enabled and live**: `https://ezdev0.github.io/RustOS/`, `build_type: workflow`, HTTPS enforced |
| Tests | 66 Python (5 skipped without `rustc`), 83 `rustos-web` lib, 35 contract → 184 |
| Docs gate | `python3 tools/rustos.py docs` → ok |
| Code size | 15 394 lines of Rust (kernel 9 334 · `rustos-web` 5 873 · builder 187) + 1 851 Python |

### The website (`site/`)

| File | Lines | Purpose |
| --- | --- | --- |
| `site/index.html` | 595 | the whole page: hero, desktop mockup, boot, engine, network, architecture, quality, run-it, docs |
| `site/assets/styles.css` | 701 | design tokens, glass panels, all animations, responsive + reduced-motion |
| `site/assets/app.js` | 280 | boot-log typewriter, counters, reveal observer, tabs, copy buttons, menu, clock |
| `site/404.html` | 40 | themed not-found page |

No build step, no dependencies, ~100 KiB in total. Facts on the page (line
counts, log lines, commands, roadmap) are copied from the repository, and the
release tag in the header is stamped by the Pages workflow at build time.

### What the Pages work cost in settings

Two gates, both UI-only for the automation token (`403` from the API):

1. organization policy *Member privileges → Pages creation → Public* — without
   it the repo page says *"Pages on this repository are disabled"*,
2. repository *Settings → Pages → Source: GitHub Actions* — without it the
   workflow logs `Get Pages site failed` and skips the deploy.

`workflow_dispatch` is also unreachable for the token (`gh workflow run` →
`403`), so publishing is triggered by a `site/**` change on `main`. Details and
the click paths: [ci.md](ci.md#the-pages-site).
