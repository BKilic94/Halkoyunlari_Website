/* Suche in Überschriften und Kapiteltexten (Dialog, Tastatur: "/" oder Strg/Cmd+K). */
(function (HD) {
  "use strict";

  var C = HD.core, esc = C.esc;
  var root, input, list, meta, active = -1, results = [], lastFocus = null, index = null;
  var pending = null, hits = [], hitPos = -1, bar = null;

  /* Markdown der Kapiteltexte zu reinem Text */
  function plain(md) {
    return md
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/^\s*\|?\s*:?-{3,}.*$/gm, " ")
      .replace(/\|/g, " ")
      .replace(/^\s*(#{1,6}|\d+\.|[-*]|:::.*|>>>)\s*/gm, "")
      .replace(/\\(.)/g, "$1")
      .replace(/\*+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildIndex() {
    var all = HD.content || {};
    var own = all[C.state.lang] || {}, def = all[HD.site.defaultLang] || {};
    var items = C.all.map(function (n) {
      var md = typeof own[n.number] === "string" ? own[n.number] : def[n.number];
      var page = C.pageOf(n);
      return item(C.title(n), typeof md === "string" ? plain(md) : "", {
        href: C.href.node(n),
        num: n.number,
        level: n.level,
        scope: n === page ? null : "#s-" + n.slug,
        path: C.ancestors(n).map(function (a) { return a.number + " " + C.title(a); }).join(" › ")
      });
    });
    return frontItems().concat(items);
  }

  /* Texte der Startseite: Hinweis, Autor, Vorwort */
  function frontItems() {
    var f = HD.front && (HD.front[C.state.lang] || HD.front[HD.site.defaultLang]);
    if (!f) return [];
    var base = { href: C.href.home(), num: "", level: 1, path: C.t("navHome") };
    var list = [];
    function add(label, paras, scope) {
      list.push(item(label, plain(paras.join(" ")), Object.assign({ scope: scope }, base)));
    }
    if (f.notice) add(f.notice.title, f.notice.paragraphs, ".notice");
    add(HD.structure.book.author, f.bio, ".author");
    add(f.preface.title, f.preface.paragraphs.concat(f.preface.signature), ".preface");
    return list;
  }

  function item(label, text, props) {
    props.label = label;
    props.folded = norm(label);
    props.text = text;
    props.textFolded = norm(text);
    return props;
  }

  /* Wie C.fold, aber Leerraum zu einem Leerzeichen zusammengefasst */
  function norm(s) { return C.fold(String(s).replace(/\s+/g, " ")); }

  /* Die eingegebene Phrase muss genau so (zusammenhängend) vorkommen; Titeltreffer zählen mehr */
  function score(item, q) {
    var s = 0;
    if (item.num === q) s += 30;
    var pos = item.folded.indexOf(q);
    if (pos >= 0) {
      s += 10;
      if (item.folded === q) s += 20;
      else if (pos === 0) s += 6;
      else if (/[\s(’'-]/.test(item.folded[pos - 1])) s += 4;
    }
    var hits = countOf(item.textFolded, q);
    if (!s && !hits) return -1;
    s += Math.min(hits, 5) * 0.2;
    return { s: s - item.level * 0.5, inText: hits > 0 };
  }

  function countOf(hay, term) {
    var n = 0, from = 0, pos;
    while ((pos = hay.indexOf(term, from)) >= 0 && n < 50) { n++; from = pos + term.length; }
    return n;
  }

  /* Textausschnitt um den ersten Treffer */
  function snippet(item, terms) {
    var first = -1;
    terms.forEach(function (t) {
      var p = item.textFolded.indexOf(t);
      if (p >= 0 && (first < 0 || p < first)) first = p;
    });
    if (first < 0) return "";
    var start = Math.max(0, first - 60), end = Math.min(item.text.length, first + 140);
    if (start > 0) start = item.text.lastIndexOf(" ", start) + 1;
    var part = item.text.slice(start, end), partFolded = item.textFolded.slice(start, end);
    var html = part.length === partFolded.length ? highlight(part, partFolded, terms) : esc(part);
    return (start > 0 ? "…" : "") + html + (end < item.text.length ? "…" : "");
  }

  function highlight(label, folded, terms) {
    if (label.length !== folded.length) return esc(label);
    var marks = new Array(label.length).fill(false);
    terms.forEach(function (term) {
      var from = 0, pos;
      while ((pos = folded.indexOf(term, from)) >= 0) {
        for (var i = pos; i < pos + term.length; i++) marks[i] = true;
        from = pos + term.length;
      }
    });
    var out = "", open = false;
    for (var i = 0; i < label.length; i++) {
      if (marks[i] !== open) { out += marks[i] ? "<mark>" : "</mark>"; open = marks[i]; }
      out += esc(label[i]);
    }
    return out + (open ? "</mark>" : "");
  }

  function run() {
    if (!index || index.lang !== C.state.lang) { index = buildIndex(); index.lang = C.state.lang; }
    var q = norm(input.value.trim());
    var terms = q ? [q] : [];
    if (!q) {
      results = [];
    } else {
      results = index
        .map(function (it) { var r = score(it, q); return r === -1 ? null : { it: it, s: r.s, inText: r.inText }; })
        .filter(Boolean)
        .sort(function (a, b) { return b.s - a.s; });
    }
    meta.textContent = terms.length
      ? (results.length ? C.t("searchCount", { n: results.length }) : C.t("searchEmpty"))
      : C.t("searchHint");
    list.innerHTML = results.map(function (r, i) {
      var it = r.it;
      var snip = r.inText ? snippet(it, terms) : "";
      return '<li role="option" id="sr-' + i + '" aria-selected="false">' +
        '<a href="' + it.href + '" tabindex="-1">' +
        '<span class="num">' + esc(it.num) + "</span>" +
        '<span class="search__text"><span class="search__title">' + highlight(it.label, it.folded, terms) + "</span>" +
        (it.path ? '<span class="search__path">' + esc(it.path) + "</span>" : "") +
        (snip ? '<span class="search__snippet">' + snip + "</span>" : "") + "</span></a></li>";
    }).join("");
    setActive(results.length ? 0 : -1);
  }

  function setActive(i) {
    var items = list.children;
    if (active >= 0 && items[active]) items[active].setAttribute("aria-selected", "false");
    active = i;
    if (i >= 0 && items[i]) {
      items[i].setAttribute("aria-selected", "true");
      items[i].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", "sr-" + i);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function open() {
    if (!root.hidden) return;
    lastFocus = document.activeElement;
    root.hidden = false;
    document.documentElement.classList.add("is-locked");
    requestAnimationFrame(function () { root.classList.add("is-open"); });
    input.placeholder = C.t("searchPlaceholder");
    input.select();
    input.focus();
    run();
  }

  function close() {
    if (root.hidden) return;
    root.classList.remove("is-open");
    document.documentElement.classList.remove("is-locked");
    root.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function go(i) {
    var r = results[i];
    if (!r) return;
    pending = { q: norm(input.value.trim()), scope: r.it.scope };
    close();
    if (location.hash === r.it.href) applyPending();
    else location.hash = r.it.href;
  }

  /* ---------- Fundstellen auf der Seite markieren ---------- */
  var BLOCK = "p,li,td,th,h1,h2,h3,h4,figcaption,blockquote,summary";
  var HIT_SCOPE = ".entry__title, .entry__content, .notice, .author, .preface";

  /* Wird nach jedem Seitenaufbau von app.js aufgerufen */
  function applyPending() {
    if (!pending) {
      if (!document.querySelector("#app mark.search-hit")) { hits = []; hitPos = -1; hideBar(); }
      return;
    }
    var p = pending, app = document.getElementById("app");
    pending = null;
    clearHits();
    Array.prototype.forEach.call(app.querySelectorAll(HIT_SCOPE), function (el) { markIn(el, p.q); });
    hits = groupHits(app);
    if (!hits.length) { hideBar(); return; }
    var scopeEl = p.scope && app.querySelector(p.scope);
    var start = 0;
    if (scopeEl) {
      for (var i = 0; i < hits.length; i++) if (scopeEl.contains(hits[i][0])) { start = i; break; }
    }
    showBar(input.value.trim());
    /* Nach dem Abschnitts-Scroll von app.js springen */
    requestAnimationFrame(function () { requestAnimationFrame(function () { focusHit(start); }); });
  }

  function markIn(container, q) {
    var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return n.data && !n.parentNode.closest("script, style, svg, mark.search-hit")
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    /* Fließtext über Elementgrenzen hinweg (z. B. fett gesetzte Wortteile), Leerraum zusammengefasst */
    var str = "", map = [], lastBlock = null, node;
    while ((node = walker.nextNode())) {
      var block = node.parentNode.closest(BLOCK) || container;
      if (block !== lastBlock && str) { str += "\u0000"; map.push(null); }
      lastBlock = block;
      for (var i = 0; i < node.data.length; i++) {
        var ch = node.data[i];
        if (/\s/.test(ch)) {
          if (str[str.length - 1] === " ") continue;
          ch = " ";
        } else {
          var f = C.fold(ch);
          ch = f.length === 1 ? f : ch;
        }
        str += ch;
        map.push({ node: node, off: i });
      }
    }
    var segs = [], from = 0, pos, id = 0;
    while (q && (pos = str.indexOf(q, from)) >= 0) {
      var byNode = [];
      for (var k = pos; k < pos + q.length; k++) {
        var m = map[k];
        var last = byNode[byNode.length - 1];
        if (last && last.node === m.node) last.to = m.off + 1;
        else byNode.push({ node: m.node, from: m.off, to: m.off + 1, id: id });
      }
      segs = segs.concat(byNode);
      id++;
      from = pos + q.length;
    }
    /* Pro Textknoten von hinten nach vorn einfügen, damit die Offsets gültig bleiben */
    var grouped = new Map();
    segs.forEach(function (s) {
      if (!grouped.has(s.node)) grouped.set(s.node, []);
      grouped.get(s.node).push(s);
    });
    grouped.forEach(function (list, textNode) {
      list.sort(function (a, b) { return b.from - a.from; });
      list.forEach(function (s) {
        textNode.splitText(s.to);
        var mid = textNode.splitText(s.from);
        var mark = document.createElement("mark");
        mark.className = "search-hit";
        mark.dataset.hit = scopeIndex(container) + ":" + s.id;
        mid.parentNode.replaceChild(mark, mid);
        mark.appendChild(mid);
      });
    });
  }

  var scopes = [];
  function scopeIndex(el) {
    var i = scopes.indexOf(el);
    if (i < 0) { scopes.push(el); i = scopes.length - 1; }
    return i;
  }

  /* Markierungen in Dokumentreihenfolge zu Treffern zusammenfassen */
  function groupHits(app) {
    var out = [], key = {};
    Array.prototype.forEach.call(app.querySelectorAll("mark.search-hit"), function (m) {
      var k = m.dataset.hit;
      if (!key[k]) { key[k] = []; out.push(key[k]); }
      key[k].push(m);
    });
    return out;
  }

  function focusHit(i) {
    if (!hits.length) return;
    i = (i + hits.length) % hits.length;
    if (hits[hitPos]) hits[hitPos].forEach(function (m) { m.classList.remove("is-current"); });
    hitPos = i;
    hits[i].forEach(function (m) { m.classList.add("is-current"); });
    var el = hits[i][0];
    for (var p = el.parentNode; p && p !== document.body; p = p.parentNode) {
      if (p.classList && (p.classList.contains("reveal") || p.classList.contains("entry-section"))) p.classList.add("is-visible");
      if (p.tagName === "DETAILS") p.open = true;
    }
    el.scrollIntoView({ behavior: HD.motion.reduced() ? "auto" : "smooth", block: "center" });
    bar.querySelector("[data-hit-count]").textContent = C.t("searchHitCount", { i: i + 1, n: hits.length });
  }

  function clearHits() {
    var app = document.getElementById("app");
    Array.prototype.forEach.call(app.querySelectorAll("mark.search-hit"), function (m) {
      var parent = m.parentNode;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize();
    });
    hits = [];
    hitPos = -1;
    scopes = [];
  }

  function showBar(term) {
    bar.querySelector("[data-hit-term]").textContent = "„" + term + "“";
    bar.querySelector("[data-hit-prev]").setAttribute("aria-label", C.t("searchHitPrev"));
    bar.querySelector("[data-hit-next]").setAttribute("aria-label", C.t("searchHitNext"));
    bar.querySelector("[data-hit-close]").setAttribute("aria-label", C.t("searchHitClose"));
    bar.hidden = false;
  }

  function hideBar() {
    if (bar) bar.hidden = true;
  }

  function buildBar() {
    var icon = function (d) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
    };
    bar = document.createElement("div");
    bar.className = "hitbar";
    bar.hidden = true;
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-live", "polite");
    bar.innerHTML =
      '<span class="hitbar__term" data-hit-term></span>' +
      '<span class="hitbar__count" data-hit-count></span>' +
      '<button type="button" class="icon-btn" data-hit-prev>' + icon("m18 15-6-6-6 6") + "</button>" +
      '<button type="button" class="icon-btn" data-hit-next>' + icon("m6 9 6 6 6-6") + "</button>" +
      '<button type="button" class="icon-btn" data-hit-close>' + icon("M18 6 6 18M6 6l12 12") + "</button>";
    document.body.appendChild(bar);
    bar.addEventListener("click", function (e) {
      if (e.target.closest("[data-hit-prev]")) focusHit(hitPos - 1);
      else if (e.target.closest("[data-hit-next]")) focusHit(hitPos + 1);
      else if (e.target.closest("[data-hit-close]")) { clearHits(); hideBar(); }
    });
  }

  function init() {
    root = document.querySelector("[data-search]");
    input = root.querySelector("[data-search-input]");
    list = root.querySelector("[data-search-results]");
    meta = root.querySelector("[data-search-meta]");

    input.addEventListener("input", run);
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(active + 1, results.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); go(active); }
    });
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li");
      if (!li) return;
      e.preventDefault();
      go(Array.prototype.indexOf.call(list.children, li));
    });
    list.addEventListener("mousemove", function (e) {
      var li = e.target.closest("li");
      if (li) setActive(Array.prototype.indexOf.call(list.children, li));
    });

    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-search-open]")) { e.preventDefault(); open(); }
      else if (e.target.closest("[data-search-close]")) close();
    });
    document.addEventListener("keydown", function (e) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); open(); }
      else if (e.key === "/" && !typing) { e.preventDefault(); open(); }
      else if (e.key === "Escape" && !root.hidden) close();
      else if (e.key === "Escape" && !bar.hidden) { clearHits(); hideBar(); }
      else if (e.key === "F3" && !bar.hidden) { e.preventDefault(); focusHit(hitPos + (e.shiftKey ? -1 : 1)); }
      else if (e.key === "Tab" && !root.hidden) {
        var focusables = root.querySelectorAll("input, button");
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    buildBar();
  }

  HD.search = { init: init, open: open, close: close, applyPending: applyPending };
})(window.HD);
