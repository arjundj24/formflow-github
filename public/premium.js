/* ============================================================================
   FormFlow — premium behaviour
   ----------------------------------------------------------------------------
   Three jobs, all independent of app.js internals:
     1. theme switch (light / dark), remembered per browser and honoured from
        the operating system on first visit
     2. route transitions — one hyperspace tunnel on the way out, then the new
        page rises in. One transition only: the brushstroke sweep used to run
        at the same moment and the two read as visual noise, not polish.
     3. small live touches: counting numbers, staggered entrances

   Nothing here renders content. If this file fails, the app still works.
   ========================================================================== */
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------- theme */
  var STORE_KEY = 'ff-theme';

  function stored() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function remember(v) {
    try { localStorage.setItem(STORE_KEY, v); } catch (e) {}
  }
  function systemPref() {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (e) { return 'light'; }
  }
  function applyTheme(v) {
    document.documentElement.setAttribute('data-theme', v);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', v === 'dark' ? '#0b0f0d' : '#f4f3ef');
    document.documentElement.style.colorScheme = v === 'dark' ? 'dark' : 'light';
  }

  var theme = stored() || systemPref();
  applyTheme(theme);

  function toggleTheme(ev) {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    remember(next);
    /* a quick flash from the button makes the switch feel physical */
    if (ev && ev.currentTarget && !reduce) {
      var r = ev.currentTarget.getBoundingClientRect();
      ripple(r.left + r.width / 2, r.top + r.height / 2, next === 'dark'
        ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.5)');
    }
    syncToggles();
  }

  function syncToggles() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.querySelectorAll('.ff-theme').forEach(function (b) {
      b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      b.setAttribute('title', dark ? 'Light theme' : 'Dark theme');
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    });
  }

  /* follow the OS only while the person has never chosen explicitly */
  try {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onSys = function () { if (!stored()) { applyTheme(systemPref()); syncToggles(); } };
    if (mq.addEventListener) mq.addEventListener('change', onSys);
    else if (mq.addListener) mq.addListener(onSys);
  } catch (e) {}

  /* ------------------------------------------------------------- overlays */
  var tunnel, brush, flashLayer;

  function build() {
    if (tunnel) return;
    tunnel = document.createElement('div');
    tunnel.id = 'ff-tunnel';
    tunnel.setAttribute('aria-hidden', 'true');
    tunnel.innerHTML = '<div class="core"></div>';
    for (var i = 0; i < 7; i++) {
      var ring = document.createElement('div');
      ring.className = 'ring';
      tunnel.appendChild(ring);
    }
    document.body.appendChild(tunnel);
    /* The brushstroke layer is deliberately not created. Keeping the code was
       tempting, but dead animation code in the boot path is how a "removed"
       effect comes back six months later. */
    brush = null;
  }

  /* A ring count that scales outward from the centre point of the click, like
     flying into a tunnel. Each ring starts small and near-invisible and is
     thrown outward with a slightly different delay so they read as depth. */
  function tunnelIn(origin) {
    build();
    var rings = tunnel.querySelectorAll('.ring');
    var vase = Math.max(window.innerWidth, window.innerHeight);
    tunnel.style.opacity = '1';
    var core = tunnel.querySelector('.core');
    if (core) {
      core.style.left = (origin.x - 32) + 'px';
      core.style.top = (origin.y - 32) + 'px';
      core.style.position = 'absolute';
      core.animate(
        [{ opacity: .95, transform: 'scale(.4)' }, { opacity: 0, transform: 'scale(2.4)' }],
        { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
      );
    }
    rings.forEach(function (ring, i) {
      var d = (i + 1) * 90;
      ring.style.width = d + 'px';
      ring.style.height = d + 'px';
      ring.style.left = (origin.x - d / 2) + 'px';
      ring.style.top = (origin.y - d / 2) + 'px';
      var delay = i * 38;
      ring.animate(
        [
          { opacity: 0, transform: 'scale(.15)' },
          { opacity: .8, transform: 'scale(1)', offset: .18 },
          { opacity: 0, transform: 'scale(' + (vase / d) * 1.6 + ')' }
        ],
        { duration: 620, delay: delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }
      );
    });
    tunnel.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 520 });
  }

  function tunnelOut() {
    if (!tunnel) return;
    tunnel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' })
      .onfinish = function () { tunnel.style.opacity = '0'; };
  }

  /* Removed. A brushstroke sweep across the join ran on top of the tunnel and
     the two together were too busy. Kept as an explicit no-op so any caller
     still compiles and the removal is obvious rather than silent. */
  function brushSweep() {}

  var layer;
  function ripple(x, y, color) {
    if (!layer) {
      layer = document.createElement('div');
      layer.style.cssText = 'position:fixed;inset:0;z-index:9300;pointer-events:none';
      document.body.appendChild(layer);
    }
    var el = document.createElement('span');
    el.style.cssText = 'position:absolute;border-radius:50%;background:' + color +
      ';width:18px;height:18px;left:' + (x - 9) + 'px;top:' + (y - 9) + 'px;opacity:.55';
    layer.appendChild(el);
    var d = Math.hypot(window.innerWidth, window.innerHeight) * 2.2;
    el.animate(
      [{ transform: 'scale(1)', opacity: .5 }, { transform: 'scale(' + (d / 18) + ')', opacity: 0 }],
      { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)' }
    ).onfinish = function () { el.remove(); };
  }

  /* ------------------------------------------------------------ entrance */
  function reveal() {
    if (reduce) return;
    var content = document.querySelector('.content');
    if (content && !content.dataset.ffShown) {
      content.classList.remove('ff-enter');
      void content.offsetWidth;              /* restart the animation */
      content.classList.add('ff-enter');
      content.dataset.ffShown = '1';
      setTimeout(function () { delete content.dataset.ffShown; }, 700);
    }
    document.querySelectorAll('.stat-grid,.event-grid,.feature-grid').forEach(function (g) {
      if (!g.classList.contains('ff-stagger')) g.classList.add('ff-stagger');
    });
    countUp();
  }

  /* numbers tick up once per page, never on every re-render of the same view */
  function countUp() {
    if (reduce) return;
    document.querySelectorAll('.stat-value').forEach(function (el) {
      if (el.dataset.ffCounted) return;
      var raw = el.textContent.trim();
      var m = raw.match(/^(\d[\d,]*)/);
      if (!m) return;
      var target = Number(m[1].replace(/,/g, ''));
      if (!isFinite(target) || target <= 0 || target > 100000) return;
      el.dataset.ffCounted = '1';
      var suffix = raw.slice(m[1].length);
      var start = performance.now();
      var dur = 900;
      function tick(now) {
        var p = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        var v = Math.round(target * eased);
        el.textContent = v.toLocaleString('en-IN') + suffix;
        if (p < 1) requestAnimationFrame(tick);
        else el.textContent = raw;
      }
      el.textContent = '0' + suffix;
      requestAnimationFrame(tick);
    });
  }

  /* ------------------------------------------------------------ routing */
  var flying = false;

  function originOf(ev) {
    if (ev && typeof ev.clientX === 'number' && (ev.clientX || ev.clientY)) {
      return { x: ev.clientX, y: ev.clientY };
    }
    var t = ev && ev.currentTarget && ev.currentTarget.getBoundingClientRect
      ? ev.currentTarget.getBoundingClientRect() : null;
    if (t) return { x: t.left + t.width / 2, y: t.top + t.height / 2 };
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  /* The transition and the navigation run at the same time. The overlay is
     opaque by ~260ms; nav() renders synchronously, so by the time the cover
     lifts the new page is already painted underneath. Nothing is delayed, so a
     slow server can never leave the user staring at an animation. */
  function fly(ev) {
    if (reduce || flying) return;
    flying = true;
    var o = originOf(ev);
    tunnelIn(o);
    setTimeout(function () { tunnelOut(); }, 340);
    setTimeout(function () {
      flying = false;
      reveal();
      syncToggles();
    }, 620);
  }

  var NAV_SEL = '[data-nav],.side-link,.event-card,.quick-card,.card-link,.land-cta,a[href^="/app"]';

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest(NAV_SEL);
    if (!t) return;
    fly(ev);
  }, true);

  /* Back and forward get the same single tunnel, aimed at the middle of the
     screen because there is no click to take an origin from. */
  window.addEventListener('popstate', function () {
    if (reduce || flying) return;
    flying = true;
    tunnelIn({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    setTimeout(function () { tunnelOut(); }, 260);
    setTimeout(function () { flying = false; reveal(); syncToggles(); }, 540);
  });

  /* ------------------------------------------------------------- chrome */
  var SUN = '<svg class="sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6"/></svg>';
  var MOON = '<svg class="moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 14.6A8.4 8.4 0 019.4 3.8a8.4 8.4 0 1010.8 10.8z"/></svg>';

  /* The button is injected wherever a header exposes a slot for it, so the
     console, the auth screen and the landing page all get it without app.js
     knowing anything about themes. */
  function placeToggle() {
    document.querySelectorAll('.top-actions').forEach(function (slot) {
      if (slot.querySelector('.ff-theme')) return;
      var b = document.createElement('button');
      b.className = 'ff-theme';
      b.type = 'button';
      b.innerHTML = SUN + MOON;
      b.addEventListener('click', toggleTheme);
      slot.insertBefore(b, slot.firstChild);
      /* a visible affordance for the palette: a shortcut nobody knows about
         is a shortcut nobody uses */
      if (!slot.querySelector('.ff-kbd-hint')) {
        var h = document.createElement('button');
        h.className = 'ff-kbd-hint';
        h.type = 'button';
        h.innerHTML = '<span style="opacity:.8">Jump to</span><kbd>⌘K</kbd>';
        h.addEventListener('click', function () {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
        });
        slot.insertBefore(h, b);
      }
    });
    /* The auth and landing screens have no .top-actions slot, so a floating
       toggle is placed top-right instead — otherwise the person who prefers
       dark mode cannot reach the switch until after they sign in. */
    /* The participant form has its own header bar; put the switch inside it so
       it cannot sit on top of the club name. */
    /* the participant form's header is `.top` (its own page, not the console) */
    document.querySelectorAll('.public-top, .top').forEach(function (bar) {
      if (bar.querySelector('.ff-theme')) return;
      var b = document.createElement('button');
      b.className = 'ff-theme';
      b.type = 'button';
      b.style.marginRight = '4px';
      b.style.width = '32px'; b.style.height = '32px'; b.style.borderRadius = '8px';
      b.innerHTML = SUN + MOON;
      b.addEventListener('click', toggleTheme);
      /* last, so the club name keeps its natural width and truncates instead
         of being overlapped */
      bar.appendChild(b);
    });
    /* Once a real header slot exists, the floating switch from the sign-in
       screen must go — otherwise the console shows two theme buttons. */
    var hasSlot = document.querySelector('.top-actions .ff-theme, .public-top .ff-theme, .top .ff-theme, .land-nav .ff-theme');
    if (hasSlot) {
      document.querySelectorAll('.ff-theme-float').forEach(function (n) { n.remove(); });
    }
    if (!hasSlot && !document.querySelector('.ff-theme') && !document.querySelector('.ff-theme-float')) {
      var f = document.createElement('button');
      f.className = 'ff-theme ff-theme-float';
      f.type = 'button';
      f.innerHTML = SUN + MOON;
      f.style.cssText = 'position:fixed;top:18px;right:20px;z-index:60;box-shadow:0 4px 16px rgba(20,27,24,.12)';
      f.addEventListener('click', toggleTheme);
      document.body.appendChild(f);
    }
    document.querySelectorAll('.land-nav').forEach(function (nav) {
      if (nav.querySelector('.ff-theme')) return;
      var b = document.createElement('button');
      b.className = 'ff-theme';
      b.type = 'button';
      b.style.marginRight = '8px';
      b.innerHTML = SUN + MOON;
      b.addEventListener('click', toggleTheme);
      nav.appendChild(b);
    });
    syncToggles();
  }

  /* app.js replaces #root.innerHTML on every render, so the observer re-adds
     the toggle and re-runs the entrance for genuinely new views. */
  var pending = null;
  function schedule() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      placeToggle();
      reveal();
    }, 30);
  }

  function boot() {
    if (!document.body) return;
    var mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    placeToggle();
    reveal();
    /* keep the shell stable during a theme flip */
    document.documentElement.classList.add('ff-ready');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.FFP = { todark: function () { applyTheme('dark'); remember('dark'); syncToggles(); },
                 tolight: function () { applyTheme('light'); remember('light'); syncToggles(); } };
})();

/* ==========================================================================
   Hyperspace field
   --------------------------------------------------------------------------
   A slow drift of points that streak toward the viewer. It is deliberately
   cheap: one canvas, ~70 points, capped at 30fps, paused when the tab is
   hidden or the element scrolls away. It sits behind content and never
   intercepts a click.
   ======================================================================== */
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;

  function field(host) {
    if (host.dataset.ffField) return;
    host.dataset.ffField = '1';
    var cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:.55;z-index:0';
    host.appendChild(cv);
    var ctx = cv.getContext('2d');
    var pts = [], w = 0, h = 0, dpr = Math.min(2, window.devicePixelRatio || 1);

    function size() {
      var r = host.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function seed() {
      pts = [];
      var n = 74;
      for (var i = 0; i < n; i++) {
        pts.push({
          x: Math.random() * w,
          y: Math.random() * h,
          z: 0.25 + Math.random() * 0.75,
          s: 0.4 + Math.random() * 1.6
        });
      }
    }
    size(); seed();

    var raf = null, last = 0, live = true;
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (!live || t - last < 33) return;      /* ~30fps */
      last = t;
      ctx.clearRect(0, 0, w, h);
      var cx = w / 2, cy = h / 2;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        /* points drift outward from the centre: the tunnel read, very slowly */
        var dx = p.x - cx, dy = p.y - cy;
        var d = Math.hypot(dx, dy) || 1;
        var speed = 0.16 + p.z * 0.5;
        p.x += (dx / d) * speed;
        p.y += (dy / d) * speed;
        if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
          p.x = cx + (Math.random() - 0.5) * 24;
          p.y = cy + (Math.random() - 0.5) * 24;
        }
        var fade = Math.min(1, d / (Math.min(w, h) / 2));
        ctx.globalAlpha = 0.10 + fade * 0.35 * p.z;
        ctx.fillStyle = '#7df0c4';
        /* a short streak, not a dot: it reads as motion at a glance */
        var len = 1 + p.z * 3.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s, 0, 6.2832);
        ctx.fill();
        ctx.globalAlpha *= 0.5;
        ctx.strokeStyle = '#7df0c4';
        ctx.lineWidth = p.s * 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - (dx / d) * len * 4, p.y - (dy / d) * len * 4);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(frame);

    document.addEventListener('visibilitychange', function () {
      live = !document.hidden;
    });
    window.addEventListener('resize', function () { size(); seed(); });
  }

  function attach() {
    document.querySelectorAll('.auth-side,.land-hero,.hero-dark').forEach(field);
  }
  document.addEventListener('DOMContentLoaded', attach);
  var mo = new MutationObserver(function () { attach(); });
  document.addEventListener('DOMContentLoaded', function () {
    mo.observe(document.body, { childList: true, subtree: true });
  });
  if (document.readyState !== 'loading') attach();
})();

/* ==========================================================================
   Command palette (⌘K / Ctrl+K)
   --------------------------------------------------------------------------
   One keyboard shortcut to reach anything: every event, every section, the
   theme switch. It reads the same links the sidebar renders, so it can never
   drift out of sync with what actually exists in this workspace.
   ======================================================================== */
(function () {
  var open = false, box, input, list, items = [], active = 0;

  function currentLinks() {
    var out = [];
    document.querySelectorAll('.side-link[data-nav], .side-link[href], [data-nav][data-nav]').forEach(function (a) {
      var label = (a.textContent || '').trim().replace(/\s+/g, ' ');
      var to = a.getAttribute('data-nav') || a.getAttribute('href');
      if (!label || !to || label.length > 46) return;
      if (out.some(function (o) { return o.to === to; })) return;
      out.push({ label: label, to: to, kind: 'Go' });
    });
    out.push({ label: 'Toggle light / dark theme', to: '__theme', kind: 'Action' });
    out.push({ label: 'Sign out', to: '__out', kind: 'Action' });
    return out;
  }

  function build() {
    if (box) return;
    box = document.createElement('div');
    box.id = 'ff-cmd';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Jump to');
    box.innerHTML =
      '<div class="ff-cmd-panel">' +
        '<div class="ff-cmd-top">' +
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>' +
          '<input class="ff-cmd-input" placeholder="Jump to an event, a section, or an action…" aria-label="Search">' +
          '<kbd>ESC</kbd>' +
        '</div>' +
        '<div class="ff-cmd-list" role="listbox"></div>' +
        '<div class="ff-cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>⌘K</kbd> close</span></div>' +
      '</div>';
    document.body.appendChild(box);
    input = box.querySelector('.ff-cmd-input');
    list = box.querySelector('.ff-cmd-list');
    input.addEventListener('input', render);
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
  }

  function score(item, q) {
    var l = item.label.toLowerCase(), s = q.toLowerCase();
    if (!s) return 1;
    if (l.indexOf(s) === 0) return 100;
    if (l.indexOf(s) > -1) return 60;
    /* loose subsequence match, so "hk27" finds "Hackathon 2027" */
    var i = 0;
    for (var c = 0; c < l.length && i < s.length; c++) if (l[c] === s[i]) i++;
    return i === s.length ? 25 : 0;
  }

  function render() {
    var q = input.value.trim();
    items = currentLinks()
      .map(function (it) { return { it: it, sc: score(it, q) }; })
      .filter(function (x) { return x.sc > 0; })
      .sort(function (a, b) { return b.sc - a.sc; })
      .map(function (x) { return x.it; })
      .slice(0, 9);
    active = 0;
    if (!items.length) {
      list.innerHTML = '<div class="ff-cmd-empty">Nothing matches that.</div>';
      return;
    }
    list.innerHTML = items.map(function (it, i) {
      return '<button class="ff-cmd-item' + (i === 0 ? ' on' : '') + '" data-i="' + i + '" role="option">' +
        '<span class="ff-cmd-kind">' + it.kind + '</span>' +
        '<span class="ff-cmd-label">' + it.label.replace(/[<>&]/g, '') + '</span>' +
        '<span class="ff-cmd-go">↵</span></button>';
    }).join('');
    list.querySelectorAll('.ff-cmd-item').forEach(function (b) {
      b.addEventListener('click', function () { pick(Number(b.dataset.i)); });
      b.addEventListener('mouseenter', function () { setActive(Number(b.dataset.i)); });
    });
  }

  function setActive(i) {
    active = i;
    list.querySelectorAll('.ff-cmd-item').forEach(function (b, j) {
      b.classList.toggle('on', j === i);
    });
  }

  function pick(i) {
    var it = items[i];
    if (!it) return;
    close();
    if (it.to === '__theme') {
      var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      if (t === 'dark') window.FFP.todark(); else window.FFP.tolight();
      return;
    }
    if (it.to === '__out') {
      var out = document.querySelector('#signOut,#mobileOut,[data-signout]');
      if (out) out.click();
      return;
    }
    /* reuse the app's own router: a synthetic click on the real link keeps
       every guard, transition and permission check in one place */
    var link = document.querySelector('.side-link[data-nav="' + it.to + '"]');
    if (link) link.click();
    else if (window.history) { window.history.pushState({}, '', it.to); window.dispatchEvent(new PopStateEvent('popstate')); }
  }

  function show() {
    build();
    open = true;
    box.classList.add('on');
    input.value = '';
    render();
    setTimeout(function () { input.focus(); }, 30);
  }
  function close() {
    if (!box) return;
    open = false;
    box.classList.remove('on');
  }

  document.addEventListener('keydown', function (e) {
    var k = e.key && e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'k') {
      e.preventDefault();
      open ? close() : show();
      return;
    }
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(items.length - 1, active + 1)); scrollOn(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, active - 1)); scrollOn(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(active); }
  });

  function scrollOn() {
    var el = list.querySelectorAll('.ff-cmd-item')[active];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
})();
