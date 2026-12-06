/* RustOS Pages: dependency-free interactions; content remains usable without JS. */
(function () {
  "use strict";
  window.__rustosReady = true;

  var root = document.documentElement;
  var reduceQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var reduceMotion = reduceQuery.matches;
  var raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function (fn) { return window.setTimeout(fn, 16); };
  var caf = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : window.clearTimeout.bind(window);
  function all(selector, parent) { return Array.prototype.slice.call((parent || document).querySelectorAll(selector)); }
  function one(selector, parent) { return (parent || document).querySelector(selector); }

  /* Header, progress and current section. */
  var header = one("#siteHeader");
  var progress = one("#scrollProgress");
  var navLinks = all("#navLinks a");
  var sections = all("main section[id]");
  function updateScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progress) progress.style.width = Math.min(100, y / max * 100) + "%";
    if (header) header.classList.toggle("scrolled", y > 20);
  }
  updateScroll();
  window.addEventListener("scroll", updateScroll, { passive: true });

  if ("IntersectionObserver" in window) {
    var sectionObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (link) { link.classList.toggle("active", link.getAttribute("href") === "#" + entry.target.id); });
      });
    }, { rootMargin: "-42% 0px -50% 0px", threshold: 0 });
    sections.forEach(function (section) { sectionObserver.observe(section); });
  }

  var menuButton = one("#menuButton");
  var nav = one("#navLinks");
  function closeMobileMenu() {
    if (!menuButton || !nav) return;
    nav.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
  }
  if (menuButton && nav) {
    menuButton.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      menuButton.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", function (event) { if (event.target.closest("a")) closeMobileMenu(); });
  }

  /* Reveal only when elements enter the viewport. */
  var reveals = all("[data-reveal]");
  if ("IntersectionObserver" in window && !reduceMotion) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -9% 0px", threshold: .08 });
    reveals.forEach(function (element) { revealObserver.observe(element); });
  } else {
    reveals.forEach(function (element) { element.classList.add("is-visible"); });
  }

  /* Decorative signal field. It sleeps in hidden tabs and for reduced motion. */
  var canvas = one("#signalCanvas");
  var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  var particles = [];
  var fieldFrame = 0;
  var fieldRunning = false;
  function resizeField() {
    if (!canvas || !ctx) return;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    var count = Math.max(18, Math.min(48, Math.floor(window.innerWidth / 28)));
    particles = [];
    for (var i = 0; i < count; i += 1) {
      particles.push({ x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight, vx: (Math.random() - .5) * .16, vy: (Math.random() - .5) * .16, r: Math.random() * 1.3 + .4 });
    }
    drawField(true);
  }
  function drawField(staticOnly) {
    if (!ctx || !canvas) return;
    var w = window.innerWidth, h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    particles.forEach(function (p, index) {
      if (!staticOnly) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < -10) p.x = w + 10; if (p.x > w + 10) p.x = -10;
        if (p.y < -10) p.y = h + 10; if (p.y > h + 10) p.y = -10;
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fillStyle = index % 5 === 0 ? "rgba(255,120,73,.7)" : "rgba(87,230,214,.42)"; ctx.fill();
    });
    for (var a = 0; a < particles.length; a += 1) {
      for (var b = a + 1; b < particles.length; b += 1) {
        var dx = particles[a].x - particles[b].x, dy = particles[a].y - particles[b].y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 118) continue;
        ctx.beginPath(); ctx.moveTo(particles[a].x, particles[a].y); ctx.lineTo(particles[b].x, particles[b].y);
        ctx.strokeStyle = "rgba(87,230,214," + ((1 - dist / 118) * .12) + ")"; ctx.lineWidth = .6; ctx.stroke();
      }
    }
  }
  function fieldLoop() {
    if (!fieldRunning) return;
    drawField(false);
    fieldFrame = raf(fieldLoop);
  }
  function startField() { if (!ctx || reduceMotion || fieldRunning) return; fieldRunning = true; fieldLoop(); }
  function stopField() { fieldRunning = false; if (fieldFrame) caf(fieldFrame); }
  if (ctx) {
    resizeField(); startField();
    window.addEventListener("resize", resizeField, { passive: true });
    document.addEventListener("visibilitychange", function () { if (document.hidden) stopField(); else startField(); });
  }

  /* Desktop preview: switch applications and drag the active window. */
  var dockApps = all("[data-open-app]");
  var windows = all("[data-window]");
  var osStatus = one("#osStatus");
  var appStatus = { browser: "HTTP page rendered", terminal: "COM1 attached", tasks: "executor healthy" };
  dockApps.forEach(function (button) {
    button.addEventListener("click", function () {
      var target = button.getAttribute("data-open-app");
      dockApps.forEach(function (item) { item.classList.toggle("is-active", item === button); });
      windows.forEach(function (win) {
        var match = win.getAttribute("data-window") === target;
        win.hidden = !match; win.classList.toggle("is-active", match);
      });
      if (osStatus) osStatus.textContent = appStatus[target] || "system online";
    });
  });

  var desktop = one("#osDesktop");
  windows.forEach(function (win) {
    var handle = one("[data-drag-handle]", win);
    if (!handle || !desktop) return;
    var dragging = false, startX = 0, startY = 0, originX = 0, originY = 0;
    handle.addEventListener("pointerdown", function (event) {
      if (window.innerWidth < 600) return;
      dragging = true; startX = event.clientX; startY = event.clientY;
      var winRect = win.getBoundingClientRect(), deskRect = desktop.getBoundingClientRect();
      originX = winRect.left - deskRect.left; originY = winRect.top - deskRect.top;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", function (event) {
      if (!dragging) return;
      var deskRect = desktop.getBoundingClientRect();
      var maxX = Math.max(0, deskRect.width - win.offsetWidth), maxY = Math.max(0, deskRect.height - win.offsetHeight - 34);
      var x = Math.max(0, Math.min(maxX, originX + event.clientX - startX));
      var y = Math.max(0, Math.min(maxY, originY + event.clientY - startY));
      win.style.left = x + "px"; win.style.top = y + "px";
    });
    function endDrag() { dragging = false; }
    handle.addEventListener("pointerup", endDrag); handle.addEventListener("pointercancel", endDrag);
  });

  var osClock = one("#osClock");
  function tickClock() {
    if (!osClock) return;
    var date = new Date();
    osClock.textContent = String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
  }
  tickClock(); window.setInterval(tickClock, 15000);

  /* Component inspector. */
  var featureData = {
    compositor: { title: "Software compositor", text: "Draws windows, shadows and effects into a back buffer, then repaints damaged regions instead of redrawing the entire desktop.", link: "https://github.com/EZdev0/RustOS/tree/main/kernel/src/desktop", label: "Inspect desktop source ↗" },
    executor: { title: "Lock-free async executor", text: "Schedules tasks without a lock-based ready queue. Keyboard, mouse, timer and network work can progress without turning the kernel into callback chains.", link: "https://github.com/EZdev0/RustOS/tree/main/kernel/src/task", label: "Inspect executor source ↗" },
    filesystem: { title: "Panic-safe in-memory FS", text: "Normalises paths and returns explicit errors instead of panicking. Desktop apps can read and write without pulling a host filesystem into the kernel.", link: "https://github.com/EZdev0/RustOS/tree/main/kernel/src", label: "Inspect kernel source ↗" },
    apps: { title: "Desktop applications", text: "Browser, terminal, notepad, files, task manager, settings and updater exercise the same compositor and event paths instead of living in isolated demos.", link: "https://github.com/EZdev0/RustOS/tree/main/kernel/src/desktop", label: "Inspect app source ↗" }
  };
  var featureTitle = one("#featureTitle"), featureText = one("#featureText"), featureLink = one("#featureLink"), featureVisual = one("#featureVisual");
  all("[data-feature]").forEach(function (button) {
    button.addEventListener("click", function () {
      var key = button.getAttribute("data-feature"), data = featureData[key]; if (!data) return;
      all("[data-feature]").forEach(function (tab) { var active = tab === button; tab.classList.toggle("is-active", active); tab.setAttribute("aria-selected", String(active)); });
      featureTitle.textContent = data.title; featureText.textContent = data.text; featureLink.href = data.link; featureLink.textContent = data.label; featureVisual.setAttribute("data-mode", key);
    });
  });

  /* Boot playback and step markers. */
  var bootLines = [
    "[boot] RustOS 0.2.0 entering kernel_main",
    "[boot] physical memory mapped",
    "[boot] heap ready (16384 KiB)",
    "[boot] framebuffer 800x600",
    "[net] e1000 loopback: ok",
    "[net] dhcp: ip=10.0.2.15/24",
    "[net] online: 10.0.2.2 answered ping",
    "[boot] entering scheduler loop"
  ];
  var bootLog = one("#liveBootLog"), bootMeter = one("#bootMeter"), replayBoot = one("#replayBoot"), bootToken = 0;
  function markBootStep(index) {
    var map = [0, 1, 1, 2, 3, 3, 3, 4];
    all("[data-boot-step]").forEach(function (button) { button.classList.toggle("is-active", Number(button.getAttribute("data-boot-step")) === map[index]); });
  }
  function playBoot() {
    if (!bootLog || !bootMeter) return;
    bootToken += 1; var token = bootToken, line = 0; bootLog.textContent = ""; bootMeter.style.width = "0%";
    if (reduceMotion) { bootLog.textContent = bootLines.join("\n"); bootMeter.style.width = "100%"; markBootStep(bootLines.length - 1); return; }
    function addLine() {
      if (token !== bootToken || line >= bootLines.length) return;
      var span = document.createElement("span"); span.textContent = bootLines[line];
      if (bootLines[line].indexOf("[net]") === 0) span.className = "boot-net";
      if (line === bootLines.length - 1) span.className = "boot-ok";
      bootLog.appendChild(span); bootLog.appendChild(document.createTextNode("\n"));
      bootMeter.style.width = ((line + 1) / bootLines.length * 100) + "%"; markBootStep(line); line += 1; window.setTimeout(addLine, line < 4 ? 270 : 410);
    }
    addLine();
  }
  if (replayBoot) replayBoot.addEventListener("click", playBoot);
  if (bootLog) {
    if ("IntersectionObserver" in window) {
      var bootObserver = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) { playBoot(); bootObserver.disconnect(); } }, { threshold: .4 });
      bootObserver.observe(bootLog);
    } else playBoot();
  }
  all("[data-boot-step]").forEach(function (button) { button.addEventListener("click", function () { var target = Number(button.getAttribute("data-boot-step")); var lineMap = [0, 2, 3, 5, 7]; bootToken += 1; bootLog.textContent = bootLines.slice(0, lineMap[target] + 1).join("\n"); bootMeter.style.width = ((lineMap[target] + 1) / bootLines.length * 100) + "%"; markBootStep(lineMap[target]); }); });

  /* Browser pipeline inspector. */
  var stages = {
    url: { file: "url.rs", title: "Bounded URL parsing", description: "Parses and normalises HTTP URLs, resolves relative references and builds the Host header without depending on a standard library.", limit: "2,048 characters", code: '<span class="kw">let</span> target = Url::<span class="fn">parse</span>(input)?;\n<span class="kw">let</span> request = target.<span class="fn">request_target</span>();\n<span class="comment">// explicit bounds, no panic path</span>' },
    http: { file: "http.rs", title: "Incremental HTTP decoding", description: "Consumes arbitrary network chunks, validates framing and handles Content-Length, chunked bodies and read-until-close responses.", limit: "16 KiB headers", code: '<span class="kw">for</span> chunk <span class="kw">in</span> socket_chunks {\n  parser.<span class="fn">feed</span>(chunk)?;\n}\n<span class="comment">// split boundaries are not trusted</span>' },
    html: { file: "html.rs", title: "Forgiving document construction", description: "Tokenises hostile markup, repairs common structure errors and builds a bounded document tree suitable for a Ring-0 environment.", limit: "20,000 nodes", code: '<span class="kw">let</span> document = Document::<span class="fn">parse</span>(html);\n<span class="kw">for</span> node <span class="kw">in</span> document.nodes() {\n  <span class="fn">visit</span>(node);\n}' },
    css: { file: "stylesheet.rs", title: "Small, explicit CSS subset", description: "Applies tag, class, ID and compound selectors with specificity ordering. Unsupported browser features are ignored rather than guessed.", limit: "256 rules", code: '<span class="kw">let</span> sheet = StyleSheet::<span class="fn">parse</span>(css);\n<span class="kw">let</span> style = sheet.<span class="fn">cascade</span>(node);\n<span class="comment">// bounded rule set</span>' },
    layout: { file: "layout.rs", title: "Flat display-list output", description: "Flows block and inline content, wraps text and emits rectangles and glyph runs the kernel compositor can draw directly.", limit: "20,000 commands", code: '<span class="kw">let</span> layout = <span class="fn">layout</span>(&document, viewport);\n<span class="kw">for</span> cmd <span class="kw">in</span> layout.commands {\n  compositor.<span class="fn">draw</span>(cmd);\n}' }
  };
  var stageFile = one("#stageFile"), stageTitle = one("#stageTitle"), stageDescription = one("#stageDescription"), stageLimit = one("#stageLimit"), stageCode = one("#stageCode");
  all("[data-stage]").forEach(function (button) {
    button.addEventListener("click", function () {
      var key = button.getAttribute("data-stage"), data = stages[key]; if (!data) return;
      all("[data-stage]").forEach(function (item) { item.classList.toggle("is-active", item === button); });
      stageFile.textContent = data.file; stageTitle.textContent = data.title; stageDescription.textContent = data.description; stageLimit.textContent = data.limit; stageCode.innerHTML = data.code;
    });
  });

  /* Network nodes provide compact status feedback without changing claims. */
  var netStatus = { e1000: "Intel 8254x family · QEMU-tested", rtl8139: "Realtek RTL8139 · QEMU-tested", stack: "ARP · ICMP · DHCP · DNS · TCP", http: "HTTP/1.1 · port 80 · no TLS today" };
  all("[data-net]").forEach(function (button) {
    button.addEventListener("click", function () {
      all("[data-net]").forEach(function (node) { node.classList.toggle("is-active", node === button); });
      if (osStatus) osStatus.textContent = netStatus[button.getAttribute("data-net")];
    });
  });

  /* Run tabs and copy buttons. */
  all("[data-run-tab]").forEach(function (button) {
    button.addEventListener("click", function () {
      var target = button.getAttribute("data-run-tab");
      all("[data-run-tab]").forEach(function (tab) { var active = tab === button; tab.classList.toggle("is-active", active); tab.setAttribute("aria-selected", String(active)); });
      all("[data-run-panel]").forEach(function (panel) { var active = panel.getAttribute("data-run-panel") === target; panel.hidden = !active; panel.classList.toggle("is-active", active); });
    });
  });
  all("[data-copy]").forEach(function (button) {
    button.addEventListener("click", function () {
      var code = one("code", button.parentNode); if (!code) return;
      function done() { button.textContent = "Copied"; window.setTimeout(function () { button.textContent = "Copy"; }, 1300); }
      function fallback() { var area = document.createElement("textarea"); area.value = code.textContent; area.style.position = "fixed"; area.style.opacity = "0"; document.body.appendChild(area); area.select(); try { document.execCommand("copy"); done(); } catch (ignore) {} document.body.removeChild(area); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.textContent).then(done, fallback); else fallback();
    });
  });

  /* Keyboard command menu. */
  var command = one("#commandMenu"), commandButton = one("#commandButton"), commandClose = one("#commandClose");
  function openCommand() { if (!command) return; if (typeof command.showModal === "function") command.showModal(); else command.setAttribute("open", ""); }
  function closeCommand() { if (!command) return; if (typeof command.close === "function") command.close(); else command.removeAttribute("open"); }
  if (commandButton) commandButton.addEventListener("click", openCommand);
  if (commandClose) commandClose.addEventListener("click", closeCommand);
  if (command) command.addEventListener("click", function (event) { if (event.target.closest("a")) closeCommand(); });
  document.addEventListener("keydown", function (event) {
    if (event.key === "/" && !event.ctrlKey && !event.metaKey && !/input|textarea/i.test(document.activeElement.tagName)) { event.preventDefault(); openCommand(); }
    if (command && command.hasAttribute("open") && /^[1-5]$/.test(event.key)) { var link = all("a", command)[Number(event.key) - 1]; if (link) { link.click(); closeCommand(); } }
  });

  var footerYear = one("#footerYear"); if (footerYear) footerYear.textContent = String(new Date().getFullYear());
  root.classList.add("ready");
})();
