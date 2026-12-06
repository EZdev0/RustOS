# RustOS To-Do

Living list. Order is "next first"; every item names the file that would change.

## Done on this branch (for reference)

- [x] e1000 family instead of one hardcoded Intel PCI ID
      (`kernel/src/hardware/e1000.rs`)
- [x] Realtek RTL8139 driver + generic PCI probe
      (`kernel/src/hardware/{net,rtl8139}.rs`)
- [x] DHCP client with static fallback (`kernel/src/network/mod.rs`)
- [x] DNS resolver + "Resolving …" state in the browser
      (`kernel/src/network/mod.rs`, `kernel/src/desktop/browser.rs`)
- [x] Browser layout bugs: hard word breaks, real table grid, trailing-slash
      URLs, IPv6 `Host:`, redirect handling (`rustos-web/src/*`)
- [x] 35 public-API contract tests + Python render probe
      (`rustos-web/tests/contract.rs`, `tools/webprobe.py`)
- [x] Boot tests for `-net e1000`, `-net rtl8139` and `-net none`
      (`.github/workflows/verify.yml`)
- [x] Audit 2026-11-09: whitespace is the descendant combinator
      (`rustos-web/src/stylesheet.rs`), clickable links
      (`rustos-web/src/layout.rs`, `kernel/src/desktop/browser.rs`), one body-cap
      story (`rustos-web/src/http.rs` + `docs/webcore.md`), Dependabot config no
      longer overwritten, actions pinned by SHA, documented test counts derived
      from the sources (`tools/rustos_lib.py`), `cargo fmt` diffs as annotations
      (`.github/workflows/verify.yml`)

## P0 - network

- [x] Release gate: the published artifact must pass `qemu --net rtl8139` and
      `qemu --net e1000` (online), and the release job waits for a green
      `verify.yml` run of the same commit (`.github/workflows/build.yml`)

- [ ] `virtio-net` driver — the fast path on QEMU/KVM and the only NIC in many
      cloud VMs (`kernel/src/hardware/virtio_net.rs`)
- [ ] `pcnet` and `ne2k_pci` drivers — two more Limbo/VirtualBox options
      (`kernel/src/hardware/`)
- [ ] TLS 1.3 client for HTTPS (currently `https://` is rejected by the URL
      parser); start with ECDHE-X25519 + AES-GCM + SHA-256, no certificate
      validation beyond pinning a small root set (`kernel/src/network/tls.rs`)
- [ ] IPv6: the stack is IPv4-only, though smoltcp supports v6
- [ ] Wi-Fi guard: detect wireless class-`0x0D` devices and say so in the log
      instead of a bare "unsupported NIC"

## P1 - browser

- [x] Link clicking on the rendered page (`Layout::hyperlink_at` +
      `BrowserApp::follow_link_at`) (`rustos-web/src/layout.rs`,
      `kernel/src/desktop/browser.rs`)
- [ ] Image decoding: PNG (zlib + filters) and baseline JPEG, drawn as
      `DrawCmd::Image` (`rustos-web/src/layout.rs`, `kernel/src/desktop/`)
- [ ] Incremental layout: re-layout only the dirty subtree when a page streams
      in, instead of once after `Complete` (`rustos-web/src/layout.rs`)
- [ ] Favicon + real document title in the tab bar
- [ ] `POST` forms and a text input widget
- [ ] Scrolling with the keyboard/mouse wheel inside a link-dense page
      (coalescing is in place, verify on hardware)

## P2 - tooling / CI

- [ ] Check `site/` in `verify.yml`: `node --check site/assets/app.js`, that
      every internal anchor and every linked doc exists, that no external
      request is added besides the four status badges, and that `[data-reveal]`
      content stays visible when scripts are blocked (`tools/site_check.py`,
      mirroring what was done by hand so far)
- [ ] Offline `cargo` mirror in the sandbox so the kernel can be compiled
      locally without the network (CI is currently the only kernel compiler)
- [ ] Cache the compiled render probe between CI runs (`tools/webprobe.py`)
- [ ] Perf budget: assert `layout()` time for a 100 KiB page stays under N ms in
      the probe (needs a `std::time` shim in `render_dump`)
- [ ] Publish an ISO asset next to the raw image (Limbo, VirtualBox, VMware all
      accept ISOs directly). **Note:** the release history only ever contained
      `my_rust_os_desktop.img`, `rustos-analysis-report.txt` and
      `update_manifest.json` — there never was a "universal" asset; see
      [ci.md](ci.md) for what the pipeline uploads.
- [ ] UEFI boot: `bootloader` 0.11 produces a BIOS image only
      (`Cargo.toml`, `kernel/src/main.rs`)

## P3 - polish

- [ ] Localised UI strings (German/English switch)
- [ ] `docs/limbo.md` screenshots
- [ ] Save browser bookmarks to the ramdisk filesystem

## Website — done and open (2026-12-06)

Done:

- [x] English landing page in `site/` — desktop mockup, boot timeline, browser
      pipeline, network section, architecture diagram, quality gates, run-it tabs,
      docs grid and roadmap (`site/index.html`, `site/assets/*`)
- [x] themed `site/404.html`, SVG favicon, canonical/`og:url` for the live URL
- [x] `.github/workflows/pages.yml`: publish `site/`, stamp the newest release tag
      into the header, warn instead of failing while Pages is off
- [x] GitHub Pages enabled (organization policy *Pages creation → Public* + repo
      source *GitHub Actions*); live at <https://ezdev0.github.io/RustOS/>
- [x] documentation for all of it (`docs/ci.md`, `site/README.md`, section 7 of
      `docs/status_analysis.md`)

Open:

- [ ] custom domain (optional): *Organization → Settings → Pages → Add a verified
      domain*, then a `site/CNAME` file and a DNS `CNAME` to
      `ezdev0.github.io`; without a domain the `github.io` URL stays
- [ ] screenshots of the real desktop for `site/` and `docs/limbo.md` (the site
      currently illustrates the layout with CSS instead of a photo)
- [ ] a German version of the page or a language switch (the repository language
      is English, see `.agents/AGENTS.md`)
