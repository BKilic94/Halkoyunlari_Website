/* Router, Menü und Seitensteuerung. */
(function (HD) {
  "use strict";

  var C = HD.core, t = C.t;
  var app = document.getElementById("app");
  var current = { view: null, page: null };

  /* ---------- Statische Texte ---------- */
  function applyStaticI18n() {
    document.documentElement.lang = C.state.lang;
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (el) {
      el.textContent = t(el.dataset.i18n);
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n-aria]"), function (el) {
      el.setAttribute("aria-label", t(el.dataset.i18nAria));
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-book-title]"), function (el) {
      el.textContent = C.title(HD.structure.book);
    });
    document.querySelector("[data-route-home]").setAttribute("href", C.href.home());
    document.querySelector('[data-nav="home"]').setAttribute("href", C.href.home());
    document.querySelector('[data-nav="toc"]').setAttribute("href", C.href.toc());
    document.querySelector("[data-drawer-nav]").innerHTML = HD.views.drawerNav();
  }

  /* ---------- Routing ---------- */
  function scrollToSection(section, smooth) {
    var el = section && document.getElementById("s-" + section.slug);
    if (!el) return;
    el.classList.add("is-visible");
    el.scrollIntoView({ behavior: smooth && !HD.motion.reduced() ? "smooth" : "auto", block: "start" });
  }

  function render() {
    var route = C.parseHash(location.hash);
    var langChanged = route.lang !== C.state.lang;
    /* Reiner Sprachwechsel auf derselben Seite: Scrollposition beibehalten */
    var keepScroll = langChanged && current.view === route.view && current.page === (route.page || null)
      ? window.scrollY : null;
    C.state.lang = route.lang;
    if (langChanged || !current.view) applyStaticI18n();
    updateLangSwitcher();

    if (route.view === "entry" && current.view === "entry" && current.page === route.page && !langChanged) {
      scrollToSection(route.section, true);
      HD.search.applyPending();
      return;
    }

    var html, docTitle = C.title(HD.structure.book);
    if (route.view === "home") html = HD.views.home();
    else if (route.view === "intro") html = HD.views.intro();
    else if (route.view === "toc") { html = HD.views.toc(); docTitle = t("navToc") + " – " + docTitle; }
    else if (route.view === "entry") {
      html = HD.views.entry(route.page);
      docTitle = route.page.number + " " + C.title(route.page) + " – " + docTitle;
    } else { html = HD.views.notFound(); docTitle = t("notFound") + " – " + docTitle; }

    var first = current.view === null;
    current = { view: route.view, page: route.page || null };

    app.innerHTML = html;
    document.title = docTitle;
    document.body.dataset.view = route.view;
    app.classList.remove("is-entering");
    void app.offsetWidth;
    app.classList.add("is-entering");

    setActiveNav(route);
    HD.motion.mount(app);
    bindPage();

    if (route.section) {
      requestAnimationFrame(function () { scrollToSection(route.section, false); });
    } else {
      window.scrollTo(0, keepScroll || 0);
    }
    if (!first && keepScroll === null) {
      var h1 = app.querySelector("h1");
      if (h1) h1.focus({ preventScroll: true });
    }
    HD.search.applyPending();
  }

  function setActiveNav(route) {
    var active = route.view === "home" ? "home" : route.view === "toc" ? "toc" : null;
    Array.prototype.forEach.call(document.querySelectorAll("[data-nav]"), function (a) {
      if (a.dataset.nav === active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  /* ---------- Seitenspezifische Bedienelemente ---------- */
  function bindPage() {
    HD.atlas.mount(app);
    HD.lightbox.mount(app);
    var filter = app.querySelector("[data-toc-filter]");
    if (filter) {
      var rootList = app.querySelector(".tree");
      filter.addEventListener("input", function () { filterTree(rootList, C.fold(filter.value.trim())); });
      app.querySelector("[data-toc-expand]").addEventListener("click", function () { toggleAll(true); });
      app.querySelector("[data-toc-collapse]").addEventListener("click", function () { toggleAll(false); });
    }
    var box = app.querySelector("[data-toc-box]");
    if (box && matchMedia("(max-width: 959px)").matches) box.open = false;
  }

  function toggleAll(open) {
    Array.prototype.forEach.call(app.querySelectorAll(".tree details"), function (d) { d.open = open; });
  }

  function filterTree(list, q) {
    var any = false;
    Array.prototype.forEach.call(list.children, function (li) {
      var own = !q || li.dataset.text.indexOf(q) >= 0;
      var sub = li.querySelector(":scope > details > ol");
      var childMatch = sub ? filterTree(sub, own ? "" : q) : false;
      var visible = own || childMatch;
      li.hidden = !visible;
      if (q && childMatch && !own) li.querySelector(":scope > details").open = true;
      any = any || visible;
    });
    return any;
  }

  /* ---------- Mobiles Menü ---------- */
  var drawer = document.querySelector("[data-drawer]");
  var menuBtn = document.querySelector("[data-menu-open]");

  function openDrawer() {
    drawer.hidden = false;
    menuBtn.setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("is-locked");
    requestAnimationFrame(function () { drawer.classList.add("is-open"); });
    drawer.querySelector("[data-menu-close].icon-btn").focus();
  }

  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("is-locked");
    setTimeout(function () { drawer.hidden = true; }, HD.motion.reduced() ? 0 : 300);
    menuBtn.focus();
  }

  menuBtn.addEventListener("click", openDrawer);
  drawer.addEventListener("click", function (e) {
    if (e.target.closest("[data-menu-close]") || e.target.closest("a")) closeDrawer();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrawer(); });

  /* Klick auf bereits aktiven Abschnittslink: trotzdem hinscrollen */
  document.addEventListener("click", function (e) {
    var a = e.target.closest('a[href^="#/"]');
    if (a && a.getAttribute("href") === location.hash) {
      var route = C.parseHash(location.hash);
      if (route.section) { e.preventDefault(); scrollToSection(route.section, true); }
    }
  });

  /* ---------- Hell/Dunkel ---------- */
  var themeBtn = document.querySelector("[data-theme-toggle]");
  var darkQuery = matchMedia("(prefers-color-scheme: dark)");

  function setTheme(theme, store) {
    document.documentElement.dataset.theme = theme;
    themeBtn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    if (store) {
      try { localStorage.setItem("hd-theme", theme); } catch (err) { /* z. B. privater Modus */ }
    }
  }

  function storedTheme() {
    try { return localStorage.getItem("hd-theme"); } catch (err) { return null; }
  }

  setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light", false);
  themeBtn.addEventListener("click", function () {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
  });
  /* Ohne eigene Wahl folgt die Seite der Systemeinstellung */
  var onSystemChange = function (e) { if (!storedTheme()) setTheme(e.matches ? "dark" : "light", false); };
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", onSystemChange);
  else if (darkQuery.addListener) darkQuery.addListener(onSystemChange);

  /* ---------- Sprache ---------- */
  var langBox = document.querySelector("[data-lang]");
  var langBtn = langBox.querySelector("[data-lang-toggle]");
  var langMenu = langBox.querySelector("[data-lang-menu]");
  var langNames = HD.site.languageNames || {};

  function storedLang() {
    var lang;
    try { lang = localStorage.getItem("hd-lang"); } catch (err) { return null; }
    return HD.site.languages.indexOf(lang) >= 0 ? lang : null;
  }

  /* Gleiche Seite in einer anderen Sprache: nur das Sprachpräfix der Adresse tauschen */
  function langHref(lang) {
    var parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (HD.site.languages.indexOf(parts[0]) >= 0) parts.shift();
    return "#/" + [lang].concat(parts).join("/");
  }

  function updateLangSwitcher() {
    var lang = C.state.lang;
    langBox.querySelector("[data-lang-code]").textContent = lang.toUpperCase();
    langBox.querySelector("[data-lang-label]").textContent = t("language") + ": " + (langNames[lang] || lang);
    langBtn.title = t("language");
    langMenu.setAttribute("aria-label", t("language"));
    langMenu.innerHTML = HD.site.languages.map(function (code) {
      return '<li><a href="' + C.esc(langHref(code)) + '" hreflang="' + code + '" lang="' + code + '" data-lang-option="' + code + '"' +
        (code === lang ? ' aria-current="true"' : "") + ">" +
        '<span>' + C.esc(langNames[code] || code) + '</span><span class="lang-menu__code" aria-hidden="true">' + code.toUpperCase() + "</span></a></li>";
    }).join("");
  }

  function openLangMenu() {
    langMenu.hidden = false;
    langBtn.setAttribute("aria-expanded", "true");
    var active = langMenu.querySelector('[aria-current="true"]') || langMenu.querySelector("a");
    if (active) active.focus({ preventScroll: true });
  }

  function closeLangMenu(focusBtn) {
    if (langMenu.hidden) return;
    langMenu.hidden = true;
    langBtn.setAttribute("aria-expanded", "false");
    if (focusBtn) langBtn.focus({ preventScroll: true });
  }

  langBtn.addEventListener("click", function () {
    if (langMenu.hidden) openLangMenu(); else closeLangMenu(false);
  });
  langMenu.addEventListener("click", function (e) {
    var a = e.target.closest("[data-lang-option]");
    if (!a) return;
    try { localStorage.setItem("hd-lang", a.dataset.langOption); } catch (err) { /* z. B. privater Modus */ }
    closeLangMenu(true);
  });
  langMenu.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var links = Array.prototype.slice.call(langMenu.querySelectorAll("a"));
    var i = links.indexOf(document.activeElement);
    e.preventDefault();
    links[(i + (e.key === "ArrowDown" ? 1 : links.length - 1)) % links.length].focus({ preventScroll: true });
  });
  document.addEventListener("click", function (e) {
    if (!langBox.contains(e.target)) closeLangMenu(false);
  });
  langBox.addEventListener("focusout", function (e) {
    if (e.relatedTarget && !langBox.contains(e.relatedTarget)) closeLangMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !langMenu.hidden) closeLangMenu(true);
  });

  /* ---------- Start ---------- */
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-intro-enter]")) {
      try { localStorage.setItem("hd-intro-seen", "1"); } catch (err) { /* z. B. privater Modus */ }
    }
  });

  function shouldShowIntro() {
    var route = C.parseHash(location.hash);
    if (HD.site.intro === "off" || route.view === "intro") return false;
    if (HD.site.intro === "always") return true;
    if (route.view !== "home") return false;
    try { return !localStorage.getItem("hd-intro-seen"); } catch (err) { return false; }
  }

  HD.search.init();
  window.addEventListener("hashchange", render);
  /* Adresse ohne Sprachpräfix: gespeicherte Sprachwahl verwenden */
  var startLang = storedLang();
  var hashLang = location.hash.replace(/^#\/?/, "").split("/")[0];
  if (HD.site.languages.indexOf(hashLang) >= 0) C.state.lang = hashLang;
  else if (startLang) {
    C.state.lang = startLang;
    if (location.hash.replace(/^#\/?/, "")) history.replaceState(null, "", langHref(startLang));
  }
  if (shouldShowIntro()) history.replaceState(null, "", C.href.intro());
  else if (!location.hash.replace(/^#\/?/, "")) history.replaceState(null, "", C.href.home());
  render();
})(window.HD);
