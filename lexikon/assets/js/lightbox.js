/* Bildansicht: Bilder im Text antippen, zoomen (Pinch, Doppeltipp, Mausrad), verschieben und durchwischen. */
(function (HD) {
  "use strict";

  var C = HD.core, t = C.t;
  var SELECTOR = ".prose-figure img";
  var MAX_SCALE = 5, DOUBLE_TAP_SCALE = 2.5;

  var box, stage, img, counter, caption, btnPrev, btnNext, btnClose, btnZoom;
  var items = [], index = 0, opener = null;
  var scale = 1, tx = 0, ty = 0;
  var pointers = {}, gesture = null, lastTap = null;

  function build() {
    box = document.createElement("div");
    box.className = "lightbox";
    box.hidden = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.innerHTML =
      '<div class="lightbox__stage" tabindex="-1" data-lb-stage><img class="lightbox__img" alt="" draggable="false"></div>' +
      '<div class="lightbox__bar">' +
        '<span class="lightbox__count" aria-live="polite" data-lb-count></span>' +
        '<button class="icon-btn" type="button" data-lb-zoom><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2M8 11h6M11 8v6" data-lb-zoom-plus/></svg><span class="visually-hidden" data-lb-zoom-label></span></button>' +
        '<button class="icon-btn" type="button" data-lb-close><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg><span class="visually-hidden" data-lb-close-label></span></button>' +
      "</div>" +
      '<button class="icon-btn lightbox__nav lightbox__nav--prev" type="button" data-lb-prev><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span class="visually-hidden" data-lb-prev-label></span></button>' +
      '<button class="icon-btn lightbox__nav lightbox__nav--next" type="button" data-lb-next><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg><span class="visually-hidden" data-lb-next-label></span></button>' +
      '<p class="lightbox__caption" data-lb-caption></p>';
    document.body.appendChild(box);

    stage = box.querySelector("[data-lb-stage]");
    img = stage.querySelector("img");
    counter = box.querySelector("[data-lb-count]");
    caption = box.querySelector("[data-lb-caption]");
    btnPrev = box.querySelector("[data-lb-prev]");
    btnNext = box.querySelector("[data-lb-next]");
    btnClose = box.querySelector("[data-lb-close]");
    btnZoom = box.querySelector("[data-lb-zoom]");

    btnPrev.addEventListener("click", function () { go(-1); });
    btnNext.addEventListener("click", function () { go(1); });
    btnClose.addEventListener("click", close);
    btnZoom.addEventListener("click", function () { zoomTo(scale > 1 ? 1 : DOUBLE_TAP_SCALE, 0, 0, true); });
    box.addEventListener("pointerdown", function () { if (!box.contains(document.activeElement)) stage.focus({ preventScroll: true }); });
    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    stage.addEventListener("wheel", onWheel, { passive: false });
    img.addEventListener("load", function () { box.classList.remove("is-loading"); fit(); });
  }

  /* Bild in die Bühne einpassen; kleine Bilder werden dabei bis max. 3-fach hochskaliert */
  function fit() {
    var w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return;
    var cs = getComputedStyle(stage);
    var aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var f = Math.min(aw / w, ah / h, 3);
    img.style.width = Math.round(w * f) + "px";
    img.style.height = Math.round(h * f) + "px";
  }

  function labels() {
    box.setAttribute("aria-label", t("lightbox"));
    box.querySelector("[data-lb-close-label]").textContent = t("close");
    box.querySelector("[data-lb-prev-label]").textContent = t("imgPrev");
    box.querySelector("[data-lb-next-label]").textContent = t("imgNext");
    btnPrev.title = t("imgPrev");
    btnNext.title = t("imgNext");
    btnClose.title = t("close");
  }

  /* ---------- Öffnen, Schließen, Blättern ---------- */
  function open(target) {
    if (!box) build();
    labels();
    items = Array.prototype.slice.call(document.querySelectorAll("#app " + SELECTOR));
    index = Math.max(0, items.indexOf(target));
    opener = target;
    box.hidden = false;
    box.classList.toggle("is-single", items.length < 2);
    document.documentElement.classList.add("is-locked");
    show(0);
    requestAnimationFrame(function () { box.classList.add("is-open"); });
    btnClose.focus({ preventScroll: true });
  }

  function close() {
    if (!box || box.hidden) return;
    box.classList.remove("is-open");
    document.documentElement.classList.remove("is-locked");
    pointers = {};
    gesture = null;
    setTimeout(function () {
      box.hidden = true;
      box.style.removeProperty("--lb-fade");
      img.removeAttribute("src");
    }, HD.motion.reduced() ? 0 : 220);
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
  }

  function show(dir) {
    var src = items[index];
    if (!src) return;
    box.classList.add("is-loading");
    img.style.width = img.style.height = "";
    img.src = src.currentSrc || src.src;
    img.alt = src.alt;
    if (img.complete) { box.classList.remove("is-loading"); fit(); }
    caption.textContent = src.alt;
    caption.hidden = !src.alt;
    counter.textContent = items.length > 1 ? t("searchHitCount", { i: index + 1, n: items.length }) : "";
    btnPrev.disabled = index === 0;
    btnNext.disabled = index === items.length - 1;
    opener = src;
    setTransform(1, dir ? dir * stage.clientWidth * 0.3 : 0, 0, false);
    box.style.removeProperty("--lb-fade");
    img.style.opacity = dir ? "0" : "";
    if (dir) requestAnimationFrame(function () {
      img.style.opacity = "";
      setTransform(1, 0, 0, true);
    });
    [index - 1, index + 1].forEach(function (i) { if (items[i]) new Image().src = items[i].currentSrc || items[i].src; });
  }

  function go(dir) {
    var next = index + dir;
    if (next < 0 || next >= items.length) { setTransform(1, 0, 0, true); return; }
    index = next;
    if (HD.motion.reduced()) { show(0); return; }
    setTransform(1, -dir * stage.clientWidth * 0.3, 0, true);
    img.style.opacity = "0";
    setTimeout(function () { show(dir); }, 140);
  }

  /* ---------- Transformation ---------- */
  function bounds(s) {
    return {
      x: Math.max(0, (img.offsetWidth * s - stage.clientWidth) / 2),
      y: Math.max(0, (img.offsetHeight * s - stage.clientHeight) / 2)
    };
  }

  function clampPos(s, x, y) {
    var b = bounds(s);
    return { x: Math.min(b.x, Math.max(-b.x, x)), y: Math.min(b.y, Math.max(-b.y, y)) };
  }

  function setTransform(s, x, y, animate) {
    scale = s; tx = x; ty = y;
    img.classList.toggle("is-animating", !!animate && !HD.motion.reduced());
    img.style.transform = "translate3d(" + x + "px," + y + "px,0) scale(" + s + ")";
    box.classList.toggle("is-zoomed", s > 1.01);
    var zoomed = s > 1.01;
    box.querySelector("[data-lb-zoom-plus]").setAttribute("d", zoomed ? "m20 20-4.2-4.2M8 11h6" : "m20 20-4.2-4.2M8 11h6M11 8v6");
    box.querySelector("[data-lb-zoom-label]").textContent = t(zoomed ? "zoomOut" : "zoomIn");
    btnZoom.title = t(zoomed ? "zoomOut" : "zoomIn");
  }

  /* Zoomt so, dass der Punkt (px, py) – relativ zur Bühnenmitte – an seiner Stelle bleibt */
  function zoomTo(s, px, py, animate) {
    s = Math.min(MAX_SCALE, Math.max(1, s));
    var x = px - (px - tx) * (s / scale);
    var y = py - (py - ty) * (s / scale);
    var p = clampPos(s, x, y);
    setTransform(s, p.x, p.y, animate);
  }

  function local(e) {
    var r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  /* ---------- Gesten ---------- */
  function pointerList() {
    return Object.keys(pointers).map(function (k) { return pointers[k]; });
  }

  function onDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* Zeiger bereits beendet */ }
    pointers[e.pointerId] = local(e);
    var list = pointerList();
    if (list.length === 2) {
      var a = list[0], b = list[1];
      gesture = {
        type: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s: scale, tx: tx, ty: ty
      };
    } else if (list.length === 1) {
      gesture = {
        type: "pending", start: pointers[e.pointerId], tx: tx, ty: ty, time: Date.now(),
        onImg: e.target === img, mouse: e.pointerType === "mouse", moved: false
      };
    }
  }

  function onMove(e) {
    if (!pointers[e.pointerId] || !gesture) return;
    pointers[e.pointerId] = local(e);
    var list = pointerList();

    if (gesture.type === "pinch" && list.length >= 2) {
      var a = list[0], b = list[1];
      var s = Math.min(MAX_SCALE * 1.2, Math.max(0.8, gesture.s * Math.hypot(a.x - b.x, a.y - b.y) / gesture.dist));
      var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      var cx = (gesture.mid.x - gesture.tx) / gesture.s, cy = (gesture.mid.y - gesture.ty) / gesture.s;
      setTransform(s, mid.x - cx * s, mid.y - cy * s, false);
      return;
    }
    if (list.length !== 1) return;

    var p = list[0], dx = p.x - gesture.start.x, dy = p.y - gesture.start.y;
    if (gesture.type === "pending") {
      if (Math.hypot(dx, dy) < 8) return;
      gesture.moved = true;
      gesture.type = scale > 1.01 ? "pan" : Math.abs(dx) > Math.abs(dy) ? "swipe" : "dismiss";
    }
    if (gesture.type === "pan") {
      var c = clampPos(scale, gesture.tx + dx, gesture.ty + dy);
      setTransform(scale, c.x, c.y, false);
    } else if (gesture.type === "swipe") {
      var edge = (index === 0 && dx > 0) || (index === items.length - 1 && dx < 0);
      setTransform(1, edge ? dx * 0.3 : dx, 0, false);
    } else if (gesture.type === "dismiss") {
      setTransform(1, 0, dy, false);
      box.style.setProperty("--lb-fade", Math.max(0.2, 1 - Math.abs(dy) / 400).toFixed(3));
    }
  }

  function onUp(e) {
    if (!pointers[e.pointerId]) return;
    var p = pointers[e.pointerId];
    delete pointers[e.pointerId];
    var g = gesture, rest = pointerList();
    if (!g) return;

    if (g.type === "pinch") {
      if (rest.length === 1) {
        // Ein Finger bleibt liegen: nahtlos weiter verschieben
        gesture = { type: "pan", start: rest[0], tx: tx, ty: ty, moved: true };
        return;
      }
      gesture = null;
      if (scale <= 1.01) setTransform(1, 0, 0, true);
      else zoomTo(Math.min(scale, MAX_SCALE), 0, 0, true);
      return;
    }
    gesture = null;
    if (rest.length) return;

    var dx = p.x - g.start.x, dy = p.y - g.start.y, dt = Math.max(1, Date.now() - g.time);
    if (g.type === "swipe") {
      if (Math.abs(dx) > Math.min(90, stage.clientWidth * 0.18) || Math.abs(dx) / dt > 0.5) go(dx < 0 ? 1 : -1);
      else setTransform(1, 0, 0, true);
    } else if (g.type === "dismiss") {
      if (Math.abs(dy) > 110 || Math.abs(dy) / dt > 0.6) close();
      else { box.style.removeProperty("--lb-fade"); setTransform(1, 0, 0, true); }
    } else if (g.type === "pending" && !g.moved) {
      onTap(p, g.onImg, g.mouse);
    }
  }

  function onTap(p, onImg, mouse) {
    if (mouse) {
      if (!onImg && scale <= 1.01) close();
      else if (scale > 1.01) setTransform(1, 0, 0, true);
      else zoomTo(DOUBLE_TAP_SCALE, p.x, p.y, true);
      return;
    }
    var now = Date.now();
    if (lastTap && now - lastTap.time < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
      clearTimeout(lastTap.timer);
      lastTap = null;
      if (scale > 1.01) setTransform(1, 0, 0, true);
      else zoomTo(DOUBLE_TAP_SCALE, p.x, p.y, true);
      return;
    }
    // Einfacher Tipp neben das Bild schließt – erst nach der Doppeltipp-Frist
    var timer = !onImg && scale <= 1.01 ? setTimeout(close, 320) : null;
    lastTap = { time: now, x: p.x, y: p.y, timer: timer };
  }

  function onWheel(e) {
    e.preventDefault();
    var p = local(e);
    zoomTo(scale * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)), p.x, p.y, false);
    if (scale <= 1.01) setTransform(1, 0, 0, false);
  }

  /* ---------- Tastatur ---------- */
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowLeft" && scale <= 1.01) { e.preventDefault(); go(-1); }
    else if (e.key === "ArrowRight" && scale <= 1.01) { e.preventDefault(); go(1); }
    else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(scale * 1.5, 0, 0, true); }
    else if (e.key === "-") { e.preventDefault(); zoomTo(scale / 1.5, 0, 0, true); }
    else if (e.key === "0") { e.preventDefault(); setTransform(1, 0, 0, true); }
    else if (/^Arrow/.test(e.key) && scale > 1.01) {
      e.preventDefault();
      var step = 60, d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      var c = clampPos(scale, tx + d[0], ty + d[1]);
      setTransform(scale, c.x, c.y, true);
    } else if (e.key === "Tab") {
      var focusable = Array.prototype.filter.call(box.querySelectorAll("button"), function (b) {
        return !b.disabled && b.offsetParent !== null;
      });
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (focusable.indexOf(document.activeElement) < 0) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  /* ---------- Auslöser im Text ---------- */
  function decorate(root) {
    Array.prototype.forEach.call(root.querySelectorAll(SELECTOR), function (el) {
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", el.alt ? t("imgOpen") + ": " + el.alt : t("imgOpen"));
    });
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest(SELECTOR);
    if (el && el.closest("#app")) { e.preventDefault(); open(el); }
  });
  /* Solange die Ansicht offen ist, gehören alle Tasten ihr (kein Suchkürzel, kein Menü-Esc) */
  document.addEventListener("keydown", function (e) {
    if (!box || box.hidden) return;
    e.stopPropagation();
    onKey(e);
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var el = e.target.closest && e.target.closest(SELECTOR);
    if (el && el.closest("#app")) { e.preventDefault(); open(el); }
  });
  window.addEventListener("hashchange", close);
  window.addEventListener("resize", function () {
    if (box && !box.hidden) { fit(); var c = clampPos(scale, tx, ty); setTransform(scale, c.x, c.y, false); }
  });

  HD.lightbox = { mount: decorate, close: close };
})(window.HD);
