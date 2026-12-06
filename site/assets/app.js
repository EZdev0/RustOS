/* RustOS product page — tiny, dependency-free interactions. */
(function () {
  "use strict";

  window.__rustosReady = true;

  var reduceMotion = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

  // every browser has these; the fallbacks keep the page working in old or
  // embedded webviews (and in DOM test harnesses) instead of throwing.
  var raf = typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame.bind(window)
    : function (fn) { return window.setTimeout(function () { fn(now()); }, 16); };
  function now() {
    return window.performance && window.performance.now ? window.performance.now() : Date.now();
  }

  /* ── boot log typewriter ─────────────────────────────────────────────── */
  var BOOT_LINES = [
    // Verbatim lines from the kernel's COM1 banner and the e1000 bring-up log
    // (see docs/ci.md and docs/network_debugging.md).
    ["dim", "[boot] RustOS 0.2.0 entering kernel_main"],
    ["dim", "[boot] physical memory mapped at 0x..."],
    ["dim", "[boot] heap ready (16384 KiB)"],
    ["dim", "[boot] framebuffer 800x600 (3 bpp)"],
    ["dim", "[net] e1000 pci: command=0x0007 master=yes memory=yes"],
    ["dim", "[net] e1000 up (device 100e): bar=0xfeb80000 mmio=0x... mac=52:54:00:12:34:56"],
    ["dim", "[net] e1000 loopback: ok (tdh=1 rdh=1 tx_status=0x01 rx_status=0x01)"],
    ["net", "[net] rx frame #0 len=64 ethertype=0x0806"],
    ["net", "[net] dhcp: ip=10.0.2.15/24 gw=10.0.2.2 dns=10.0.2.3"],
    ["net", "[net] online: 10.0.2.2 answered ping seq=0 (e1000)"],
    ["ok", "[boot] entering scheduler loop"]
  ];

  var logEl = document.getElementById("bootLog");
  var caretEl = document.createElement("span");
  caretEl.className = "caret";
  caretEl.setAttribute("aria-hidden", "true");

  function typeBootLog() {
    if (!logEl) return;
    logEl.textContent = "";
    logEl.appendChild(caretEl);

    if (reduceMotion) {
      BOOT_LINES.forEach(function (line) {
        appendLine(line[0], line[1], true);
      });
      return;
    }

    var line = 0;
    var char = 0;
    var current = null;

    function step() {
      if (line >= BOOT_LINES.length) {
        window.setTimeout(typeBootLog, 5200);
        return;
      }
      if (!current) {
        current = appendLine(BOOT_LINES[line][0], "", false);
      }
      var text = BOOT_LINES[line][1];
      if (char < text.length) {
        char += 2;
        current.textContent = text.slice(0, char);
        window.setTimeout(step, 8);
      } else {
        current.textContent = text;
        line += 1;
        char = 0;
        current = null;
        window.setTimeout(step, 170);
      }
    }
    step();
  }

  function appendLine(kind, text, instant) {
    var span = document.createElement("span");
    span.className = kind === "net" ? "ln-net" : kind === "ok" ? "ln-ok" : "ln-dim";
    span.textContent = instant ? text : "";
    // keep the blinking caret as the last child of the <pre>
    logEl.insertBefore(span, caretEl);
    logEl.insertBefore(document.createTextNode("\n"), caretEl);
    return span;
  }

  typeBootLog();

  /* ── clocks ──────────────────────────────────────────────────────────── */
  var clockEl = document.getElementById("deskClock");
  function tickClock() {
    if (!clockEl) return;
    var now = new Date();
    var hh = String(now.getHours()).padStart(2, "0");
    var mm = String(now.getMinutes()).padStart(2, "0");
    clockEl.textContent = hh + ":" + mm;
  }
  tickClock();
  window.setInterval(tickClock, 15000);

  var yearEl = document.getElementById("footYear");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ── scroll reveal ───────────────────────────────────────────────────── */
  var revealables = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
  if ("IntersectionObserver" in window && !reduceMotion) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var el = entry.target;
          var siblings = Array.prototype.slice.call(el.parentNode.children);
          var index = siblings.indexOf(el);
          el.style.transitionDelay = Math.min(index, 6) * 60 + "ms";
          el.classList.add("in");
          revealObserver.unobserve(el);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.12 });
    revealables.forEach(function (el) { revealObserver.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add("in"); });
  }

  /* ── animated counters ───────────────────────────────────────────────── */
  var counters = Array.prototype.slice.call(document.querySelectorAll("[data-count]"));
  function countUp(el) {
    var target = parseInt(el.getAttribute("data-count"), 10) || 0;
    var suffix = el.getAttribute("data-suffix") || "";
    if (reduceMotion || target === 0) {
      el.textContent = format(target) + suffix;
      return;
    }
    var start = now();
    var duration = 1400;
    function frame(now) {
      var t = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = format(Math.round(target * eased)) + suffix;
      if (t < 1) raf(frame);
      else el.textContent = format(target) + suffix;
    }
    raf(frame);
  }
  function format(n) {
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  if ("IntersectionObserver" in window) {
    var countObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          countUp(entry.target);
          countObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
    counters.forEach(function (el) { countObserver.observe(el); });
  } else {
    counters.forEach(countUp);
  }

  /* ── nav state ───────────────────────────────────────────────────────── */
  var nav = document.getElementById("nav");
  function onScroll() {
    if (!nav) return;
    if (window.scrollY > 12) nav.classList.add("scrolled");
    else nav.classList.remove("scrolled");
  }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  var burger = document.getElementById("navBurger");
  var links = document.getElementById("navLinks");
  if (burger && links) {
    burger.addEventListener("click", function () {
      var open = links.classList.toggle("open");
      burger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    links.addEventListener("click", function (event) {
      if (event.target.tagName === "A") {
        links.classList.remove("open");
        burger.setAttribute("aria-expanded", "false");
      }
    });
  }

  var sections = Array.prototype.slice.call(document.querySelectorAll("main section[id]"));
  var navAnchors = links ? Array.prototype.slice.call(links.querySelectorAll("a")) : [];
  if ("IntersectionObserver" in window && sections.length) {
    var sectionObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id;
        navAnchors.forEach(function (a) {
          a.classList.toggle("active", a.getAttribute("href") === "#" + id);
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach(function (section) { sectionObserver.observe(section); });
  }

  /* ── cursor glow on cards ────────────────────────────────────────────── */
  if (!reduceMotion) {
    document.querySelectorAll(".card").forEach(function (card) {
      card.addEventListener("pointermove", function (event) {
        var rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", (event.clientX - rect.left) + "px");
        card.style.setProperty("--my", (event.clientY - rect.top) + "px");
      });
    });
  }

  /* ── tabs ────────────────────────────────────────────────────────────── */
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll(".tab-btn"));
  var tabPanels = Array.prototype.slice.call(document.querySelectorAll(".tab-panel"));
  tabButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      var target = button.getAttribute("data-tab");
      tabButtons.forEach(function (b) {
        b.classList.toggle("is-active", b === button);
        b.setAttribute("aria-selected", b === button ? "true" : "false");
      });
      tabPanels.forEach(function (panel) {
        panel.classList.toggle("is-active", panel.getAttribute("data-panel") === target);
      });
    });
  });

  /* ── copy buttons ────────────────────────────────────────────────────── */
  Array.prototype.slice.call(document.querySelectorAll("[data-copy]")).forEach(function (button) {
    button.addEventListener("click", function () {
      var panel = button.closest(".tab-panel");
      var text = panel ? panel.querySelector("code").textContent : "";
      function done() {
        button.textContent = "Copied";
        button.classList.add("done");
        window.setTimeout(function () {
          button.textContent = "Copy";
          button.classList.remove("done");
        }, 1600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
      function fallback() {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        try { document.execCommand("copy"); done(); } catch (err) { /* ignore */ }
        document.body.removeChild(area);
      }
    });
  });

  /* ── dock: bring windows forward ─────────────────────────────────────── */
  var wins = Array.prototype.slice.call(document.querySelectorAll("[data-win]"));
  var z = 10;
  wins.forEach(function (win) {
    win.addEventListener("pointerdown", function () {
      z += 1;
      win.style.zIndex = String(z);
    });
    win.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        z += 1;
        win.style.zIndex = String(z);
      }
    });
  });
})();
