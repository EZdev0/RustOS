# Audit plan — Browser & CI bug hunt (2026-11-09)

Lebendes Arbeitsdokument für den Durchlauf zu
`ArenaAI-Agent-Prompt-RustOS-Browser-CI-Bug-Hunt.md` (18 Findings, BUG-01…BUG-18).

**Methode:** jede Behauptung aus dem Audit wurde zuerst gegen den echten Code
geprüft (`grep`/`sed`, keine Übernahme auf Verdacht), dann gegen aktuelle Doku
abgeglichen (MDN Selectors, Cargo Book Profiles, GitHub-Actions-Doku), dann
gefixt, dann durch ein Gate oder einen Test abgesichert. Nichts wurde gelöscht,
was nicht nachweislich falsch war (der einzige Löschvorgang ist ein veralteter
Doc-Kommentar, der zu einer entfernten Tabelle gehörte).

Legende: ✅ erledigt · 📝 als Limitation dokumentiert · ⏸ bewusst zurückgestellt
(mit Begründung) · ❌ Behauptung im Audit war falsch/bereits erledigt

## 1. Ground truth: was war wirklich da?

| ID | Behauptung (Audit) | Verdict im Code | Ort |
| --- | --- | --- | --- |
| BUG-01 | kein TLS, `https://` nicht nutzbar | ✅ wahr | `rustos-web/src/url.rs` (`UnsupportedScheme`), keine TLS-Crate |
| BUG-02 | Response-Header fehlen (Encoding/Connection) | ❌ **bereits erledigt** — `Accept-Encoding: identity` + `Connection: close` sind gesetzt | `rustos-web/src/http.rs:572,579` |
| BUG-03 | veralteter Doc-Kommentar über `enum HostLookup` | ✅ wahr | `kernel/src/desktop/browser.rs:27-31` |
| BUG-04 | vier unterschiedliche Body-Caps, stilles Kürzen | ✅ wahr, Decoder-Default (1 MiB) **kleiner** als Engine-Cap (2 MiB) | `http.rs:20`, `engine.rs:16`, `browser.rs:23`, `network/mod.rs:30` |
| BUG-05 | Links sind nicht klickbar | ✅ wahr — `MouseClick` wurde verworfen, Display-Liste kannte keine Links | `browser.rs:502`, `layout.rs` |
| BUG-06 | `font-family` wird ignoriert | ✅ wahr, aber **kein Bug**: es gibt genau eine Bitmap-Schrift | `rustos-web/src/` |
| BUG-07 | Descendant-Combinator (Whitespace) wird nicht gesplittet | ✅ wahr — `.nav a` wurde als Compound `a.nav` geparst | `stylesheet.rs:34` |
| BUG-08 | tolerante Clippy/Test-Steps unsichtbar | ✅ wahr (Schritt-Zustand nirgends sichtbar), Gate existiert aber schon (`verify.yml`) | `build.yml:47,60` |
| BUG-09 | Workflow überschreibt `dependabot.yml` | ✅ wahr — `cat >` + Push nach `main` bei jedem Lauf | `.github/workflows/dependabot.yml:36` |
| BUG-10 | Tippfehler im Workflow-Dateinamen | ✅ wahr (`ules-…`) | `.github/workflows/` |
| BUG-11 | Pages nicht erreichbar | ❌ **bereits erledigt** — Pages live, `build_type=workflow` | Repo-Settings |
| BUG-12 | Actions per Tag statt SHA gepinnt | ✅ wahr, inkl. `dtolnay/rust-toolchain@master` | alle Workflows |
| BUG-13 | `[profile.dev]` identisch zu Release | ✅ wahr, aber **Absicht** (CI bootet ein `cargo run`-Dev-Build) | `Cargo.toml:10-21` |
| BUG-14 | Cargo-Profil-Fallen nicht dokumentiert | ✅ wahr (`panic` gilt nicht für Tests) | `docs/build_tooling.md` |
| BUG-15 | dokumentierte Testzahlen falsch/ungeprüft | ✅ wahr — „83 lib tests" war schon beim Schreiben falsch | README, `docs/`, `site/` |
| BUG-16 | Parser ohne Fuzzing | ⚠️ teilweise — `tools/webprobe.py` prüft hostile Inputs, kein cargo-fuzz | `tools/webprobe.py` |
| BUG-17 | aufräumbare Branches/Issues | ❌ **bereits erledigt** — 0 offene Issues/PRs | GitHub |
| BUG-18 | nur e1000/rtl8139, kein virtio-net | ✅ wahr (bekannter P0-Punkt) | `kernel/src/hardware/` |

## 2. Queue

- [x] **BUG-07 · Selector-Parsing** — `is_combinator()` (`> + ~` **und** ASCII-Whitespace),
      rechtestes Compound bleibt Subjekt. 7 neue Tests (`.nav a`, `#main p`,
      `body > div.content ul li.item`, `div > p`, `h1 + p`, `h1 ~ p`, Regel stylt
      Kind statt Container, Specificity nur aus dem Subjekt).
      Quellen: MDN *Descendant combinator*, *Selector structure*, *Specificity*
      (Combinatoren zählen nicht zur Specificity → Reihenfolge bleibt korrekt).
- [x] **BUG-03 · Doc-Kommentar** — die zwei `///`-Zeilen der gelöschten
      „static host table" entfernt (nur Kommentar, kein Code).
- [x] **BUG-08 · tolerante Steps sichtbar** — `id: clippy` / `id: tests` plus
      `🧾 Tolerant checks summary` im Job-Summary. Bewusst **nicht** blockierend:
      `continue-on-error` hält den Log-/AI-Issue-Pfad am Leben, das Gate ist
      `verify.yml` (und der Release-Job verlangt einen grünen Verify-Run).
- [x] **BUG-09 · Dependabot-Config gehört dem Repo** — Datei wird nur noch
      erzeugt, wenn sie fehlt; sonst validiert (`version: 2`, ≥1 Ökosystem, Warnung
      ohne `github-actions`). Der `.gitignore`-`sed` ist durch eine echte Prüfung
      ersetzt, dass `Cargo.lock` getrackt ist. Beide Pfade in einem Scratch-Repo
      getestet (anlegen + hand-editierte Datei bleibt erhalten).
- [x] **BUG-10 · Dateiname** — `git mv ules-… → jules-brainstormer-orchestrator.yml`,
      `docs/ci.md`-Tabelle aktualisiert.
- [x] **BUG-04 · Body-Caps** — `http::DEFAULT_MAX_BODY_BYTES` = 2 MiB (= Engine-Cap,
      war 1 MiB und hat Seiten bei der Hälfte abgeschnitten). Regressionstest lädt
      1,5 MiB durch `ResponseParser::default()`. Kernel-Cap 1,5 MB bleibt (Socket-
      Budget, einzige Schicht, die den 16-MiB-Heap kennt) und ist jetzt so
      dokumentiert; `docs/webcore.md` hat die Tabelle aller vier Caps.
- [x] **BUG-15 · Testzahlen** — nicht korrigiert, sondern **abgeleitet**:
      `tools/rustos_lib.count_host_tests()` zählt `#[test]` in `rustos-web/src`,
      die Contract-Tests und `def test_` in `tools/tests`;
      `test_count_consistency()` lässt das `docs`-Gate fehlschlagen, wenn README,
      `docs/webcore.md`, `docs/status_analysis.md` oder `site/index.html`
      abweichen. Hat sofort 83→87 lib und 184→193 gesamt aufgedeckt.
- [x] **BUG-05 · klickbare Links** — `layout::LinkBox` + `Layout::links`
      (Cap 4 096) + `Layout::hyperlink_at`; `PageEngine::{link_at, resolve_href}`;
      `BrowserApp::follow_link_at` rechnet Fenster- in Seitenkoordinaten um
      (`rel_y - TOOLBAR_HEIGHT + scroll`) und folgt dem Link über `open()`.
      `DrawCmd` bleibt unverändert (Display-Liste und `webprobe`-Dump stabil).
      5 neue Tests (Geometrie, Treffer-Grenzen, umbrochener Link, `<a name>`,
      relatives `../other.html` → `/other.html`).
- [x] **BUG-12 · Action-Pins** — alle 61 `uses:`-Referenzen auf 40-Zeichen-SHA
      gepinnt (Tags als Kommentar), aufgelöst über die GitHub-API inkl.
      Dereferenzierung annotierter Tags. `check_action_pins()` verhindert Rückfall.
- [x] **BUG-14 · Profil-Fallen dokumentiert** — `docs/build_tooling.md`: warum
      `[profile.dev]` Release spiegelt, dass Tests/Benchmarks/Build-Scripts/Proc-
      Macros `panic` ignorieren (Cargo Book), und der Weg zu schnellerer Iteration.
- [x] **BUG-06 · `font-family`** — in `docs/webcore.md` als akzeptiert-und-ignoriert
      dokumentiert (eine 8×8-Bitmap-Schrift ⇒ alles ist monospace).
- [x] **Verifikations-Komfort** — `verify.yml` veröffentlicht den `cargo fmt`-Diff
      als Annotationen (`tools/rustos.py annotate`), weil Job-Logs vom Agenten nicht
      erreichbar sind. Das hat die Formatierungs-Iteration von Raten auf Lesen
      umgestellt.
- [ ] ⏸ **BUG-01 · TLS 1.3** — eigenes Design nötig: `embedded-tls` (klein, TLS 1.2/1.3,
      `no_std`) vs. `rustls` + `rustcrypto`-Provider. Braucht Entscheidung zu
      Zertifikats-Store, SNI und RAM-Budget (16 MiB Heap) und neue Dependencies —
      laut Nutzer-Vorgabe nicht ohne Rückfrage. Bleibt P0 in `docs/TODO.md`.
- [ ] ⏸ **BUG-13 · schnelleres Dev-Profil** — die Doppelung ist Absicht, solange die
      Pipeline `cargo run --bin builder` (Dev-Profil) baut und genau dieses Image in
      QEMU bootet. Ein schnelleres `[profile.dev]` verlangt zuerst
      `cargo run --release` in der Pipeline und eine Messung von Image-Größe und
      Boot-Zeit — sonst testet CI ein anderes Artefakt als das Release.
- [ ] ⏸ **BUG-16 · Fuzzing** — `cargo-fuzz` braucht nightly + libFuzzer und einen
      eigenen Job; `webprobe.py` deckt hostile HTML/CSS bereits als Smoke-Test ab.
      Sinnvoller nächster Schritt: `fuzz/` mit Targets für `html`, `stylesheet`,
      `http` und ein wöchentlicher Nightly-Job (nicht pro PR).
- [ ] ⏸ **BUG-18 · virtio-net** — eigener Treiber-PR (P0 in `docs/TODO.md`); hängt an
      PCI/MSI-X-Grundlagen und ist nicht Teil eines Doku-/Bugfix-Durchlaufs.
- ❌ **BUG-02, BUG-11, BUG-17** — im Audit als offen geführt, im Code/Repo aber
      bereits erledigt. Nicht doppelt gefixt, nur hier festgehalten.

## 3. Gates, die diesen Durchlauf absichern

```bash
python3 tools/rustos.py docs                  # Links, Doku-Index, Profil-Claims,
                                              # Testzahlen (abgeleitet), Action-Pins
python3 -m unittest discover -s tools/tests   # 75 Tests (5 skipped ohne rustc)
cargo fmt --all -- --check                    # nur in CI (Sandbox ohne Toolchain)
cargo clippy … -- -D warnings                 # nur in CI
cargo test --workspace --exclude kernel       # nur in CI
python3 tools/webprobe.py --check             # Display-Listen unverändert gültig
```

Rust lässt sich in dieser Sandbox nicht kompilieren (kein crates.io); die
Rust-Gates liefen deshalb in CI. Stand PR #167: `cargo fmt`, `Clippy (host)`,
`Clippy (kernel)`, `Tests`, `Tooling & Docs`, `PR 1-Click Suggestions & Clippy
SARIF` grün; `Build & Boot` (QEMU) und die Matrix-Builds laufen am Ende des
Durchlaufs.

## 4. Log

| Datum | Schritt | Ergebnis |
| --- | --- | --- |
| 2026-11-09 | Audit gelesen (313 Zeilen), 18 IDs extrahiert | vollständig |
| 2026-11-09 | Web-Recherche: MDN Selectors/Specificity, Cargo Profiles | Fix-Richtung bestätigt |
| 2026-11-09 | Ground-Truth-Tabelle gegen Code geprüft | 2 Claims falsch, 2 teilweise offen |
| 2026-11-09 | BUG-07 + BUG-03 gefixt, Tests, PR #167 | CI: `missing_docs` + fmt-Fehler gefunden |
| 2026-11-09 | Doc-Kommentar wiederhergestellt, fmt-Diff als Annotation publiziert | fmt/clippy/tests grün |
| 2026-11-09 | BUG-08/09/10 + `docs/ci.md`, `docs/build_tooling.md` | YAML + Shell beider Workflows validiert |
| 2026-11-09 | BUG-04 + BUG-15 (Zahlengate) | Gate deckte 83→87/184→193 auf |
| 2026-11-09 | BUG-05 (klickbare Links, Engine + Kernel) | 5 neue Tests, CI grün |
| 2026-11-09 | BUG-12 (61 Action-Pins) + `check_action_pins` | alle Workflows YAML-valide |
