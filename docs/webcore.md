# `rustos-web` — the browser engine core

`rustos-web` turns a URL plus a stream of TCP segments into a display list that
the compositor can blit. It is `#![no_std]` (with `alloc`), has **zero
dependencies**, forbids `unsafe`, and runs its unit tests on the host.

```bash
cargo test -p rustos-web --lib   # 92 tests, no QEMU, no bare-metal target
```

---

## Modules

| Module | Responsibility | Key limits |
| --- | --- | --- |
| `url` | parse/normalise `http://` URLs, resolve relative references, `Host:` header | 2048 chars |
| `http` | incremental response decoder (status line, headers, `Content-Length`, chunked, until-close), request encoder, charset decoding | 16 KiB headers, 2 MiB body cap |
| `html` | forgiving tokenizer + tree builder, entity decoding, `<title>`/`<style>` capture | depth 64, 20 000 nodes, iterative parsing |
| `style` | UA stylesheet, `style="…"` declaration parser (integer only) | 512 px lengths |
| `stylesheet` | `<style>` parsing, tag/`.class`/`#id` selectors, specificity order | 256 rules |
| `layout` | block/inline layout, word wrap, lists, tables, `pre`, `hr`, `img` placeholders → `Vec<DrawCmd>` | 20 000 commands, 200 000 px page height |
| `engine` | `PageEngine`: one load = request → chunks → document → cached layout, redirects, status text | 4 redirects, 2 MiB body |

### Memory budgets, layer by layer

Four caps exist, because the layers have different information:

| Layer | Constant | Value | On overflow |
| --- | --- | --- | --- |
| kernel socket buffer | `kernel/src/desktop/browser.rs::MAX_PAGE_BYTES` | 1 500 000 B | transfer abandoned, `HttpState::Failed` |
| decoder default | `rustos-web/src/http.rs::DEFAULT_MAX_BODY_BYTES` | 2 MiB | `Response::truncated = true` |
| engine page cap | `rustos-web/src/engine.rs::MAX_PAGE_BYTES` | 2 MiB | parser stops, `truncated` |
| kernel response default | `kernel/src/network/mod.rs::DEFAULT_MAX_RESPONSE_BYTES` | 4 MiB | unused by the browser |

The kernel is the tightest layer because it is the only one that can see the
16 MiB heap; the decoder default used to be 1 MiB and therefore clipped bodies at
half the page budget without saying so. `http::DEFAULT_MAX_BODY_BYTES` is now
equal to `engine::MAX_PAGE_BYTES`, and an engine unit test fails if it ever drops
below it.

## Supported HTML

Structure: `html head body title meta link style script div span section article
header footer nav main aside h1..h6 p a b strong i em u code pre blockquote ul ol
li dl dt dd table tr td th thead tbody center br hr img input button select
textarea form label`.

* void elements, optional end tags, attribute quoting variants;
* automatic closing of `<p>`, `<li>`, `<td>`, `<tr>`, … so unclosed markup from
  real-world pages still produces a sane tree;
* comments, `doctype`, `<?…>` and a stray `<` never break the parse;
* `<script>`/`<noscript>` content is skipped entirely;
* unknown elements are treated as blocks — content is never dropped.

## Supported CSS

`display`, `color`, `background`/`background-color`, `font-size`,
`font-weight`, `text-align`, `text-decoration`, `margin`, `margin-top`,
`margin-bottom`, `padding`, `padding-left`, `border*`, `white-space`,
`list-style-type`.

Selectors: `tag`, `.class`, `#id`, compounds (`div.notice#main`), comma lists.
Specificity order: tag < class < id; inline `style=` wins over everything.

Complex selectors (`.nav a`, `div > p`, `ul li.item`, `h1 + p`) are **not
evaluated**: every combinator — including the whitespace of the descendant
combinator — only delimits, and the right-most compound is used as the subject.
So `.nav a` styles *every* `a` in the document, not only links inside the
navigation, and `#main p` styles every `p`. Combinators add no specificity
(CSS Selectors 4), which matches this model. A `font-family` declaration is
accepted and ignored: there is exactly one 8x8 bitmap font, so metrics are
monospace-only.

Not supported (silently ignored, never fatal): `@media` evaluation (blocks are
skipped), pseudo-classes, attribute selectors, combinators as conditions,
`!important`, `content`, flexbox/grid, transforms.

## Drawing contract

```rust
pub enum DrawCmd {
    FillRect { x: i32, y: i32, w: u32, h: u32, color: Color },
    Text { x: i32, y: i32, scale: u8, bold: bool, color: Color, text: String },
}
```

Links are a *parallel* list rather than a field of `DrawCmd`, so the display
list stays exactly as simple for the compositor and for
`tools/webprobe.py` (which validates the dumped commands):

```rust
pub struct LinkBox { x: i32, y: i32, w: u32, h: u32, href: String }
// Layout::links: Vec<LinkBox>   (≤ MAX_LINKS = 4096)
// Layout::hyperlink_at(x, y) -> Option<&str>
// PageEngine::link_at(x, y) / PageEngine::resolve_href(href) -> Option<Url>
```

Every text run of an `<a href>` becomes one box per line it occupies, in page
coordinates; a wrapped link therefore yields several boxes with the same href.
The kernel converts a click to page coordinates
(`page_y = rel_y - TOOLBAR_HEIGHT + scroll`) and calls `BrowserApp::open` with
the resolved URL. Anchors without `href` (`<a name=…>`) are not clickable.

* Coordinates are absolute page pixels; the app subtracts the scroll offset.
* Glyph advance is exactly `8 * scale` px, so the compositor can draw text with
  `draw_text(x, y, text, scale, bold, …)` and nothing will drift.
* `bold` means "draw twice, one pixel apart" — the bundled font has no bold face.
* Colors are RGB only; alpha blending stays in the compositor.

## Safety rules enforced in code

* `#![forbid(unsafe_code)]` — no pointer arithmetic in the engine.
* No `unwrap()`/`panic!` outside tests (`clippy::unwrap_used`,
  `clippy::panic` are denied for non-test builds).
* Every index is bounds-checked; parsing is iterative; all sizes are capped.
* Hostile-input tests feed unterminated tags, enormous entities, deep nesting,
  absurd font sizes, truncated HTTP framing and 30 000 paragraphs.

## Testing strategy

| Layer | How it is tested |
| --- | --- |
| `http` | responses split at every possible boundary, chunked byte-by-byte, malformed status lines, oversized headers/bodies |
| `html` | repair of unclosed tags, entity table, whitespace-only nodes, node/depth budgets, UTF-8 |
| `style`/`stylesheet` | specificity, malformed declarations, rule budget |
| `layout` | wrap measurements, alignment, markers, `pre`, tables, culling, budget, tiny viewports |
| `engine` | redirect loops, unsupported encodings/MIME types, truncation, request-once semantics |
| kernel side | the real `kernel/src/desktop/browser.rs` is type-checked on the host against mock compositor/network modules |

## Change log

* `0.3.0` — initial engine: URL/HTTP/HTML/CSS/layout, integrated browser app,
  idle-skip rendering.
