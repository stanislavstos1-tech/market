/* ==========================================================================
   Логика сайта: каталог, калькулятор, наборы, корзина КП, форма, печать.
   Данные и цены берутся из js/config.js (window.SITE_CONFIG).
   ========================================================================== */
(function () {
  "use strict";

  var CFG = window.SITE_CONFIG;
  var MP = window.MerchPreview;
  if (!CFG || !MP) {
    console.error("Не загружен config.js или preview.js");
    return;
  }

  var STORAGE_KEY = "tirazh_kp_v1";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ============================== утилиты ============================== */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var nf0 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function money(v) { return nf0.format(Math.round(v)); }
  function unitMoney(v) { return v < 100 ? nf2.format(v) : nf0.format(Math.round(v)); }

  function plural(n, one, few, many) {
    var m10 = n % 10;
    var m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (e) { /* приватный режим — работаем без сохранения */ }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-on"); }, 2800);
  }

  function tweenNumber(el, to, format) {
    if (!el) return;
    var from = typeof el._val === "number" ? el._val : 0;
    el._val = to;
    if (reduceMotion || from === to) {
      el.textContent = format(to);
      return;
    }
    if (el._raf) cancelAnimationFrame(el._raf);
    var start = null;
    var dur = 450;
    function step(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      var e = 1 - Math.pow(1 - t, 4);
      el.textContent = format(from + (to - from) * e);
      if (t < 1) el._raf = requestAnimationFrame(step);
    }
    el._raf = requestAnimationFrame(step);
  }

  /* ============================== данные ============================== */
  var TIERS = CFG.tiers;
  var productsById = {};
  CFG.products.forEach(function (p) { productsById[p.id] = p; });
  var categoriesById = {};
  CFG.categories.forEach(function (c) { categoriesById[c.id] = c; });

  function getProduct(id) { return productsById[id] || CFG.products[0]; }
  function paletteOf(p) { return CFG.palettes[p.palette] || CFG.palettes.textile; }
  function colorOf(p, idx) {
    var pal = paletteOf(p);
    return pal[clamp(idx | 0, 0, pal.length - 1)];
  }

  function tierIndex(qty) {
    var idx = 0;
    for (var i = 0; i < TIERS.length; i++) if (qty >= TIERS[i]) idx = i;
    return idx;
  }

  function methodPrice(p, mKey, ti) {
    var arr = (p.methodPrices && p.methodPrices[mKey]) || CFG.methods[mKey].perUnit;
    return arr[ti];
  }

  function minQtyFor(p, mKey) {
    return Math.max(p.minQty || 1, (CFG.methods[mKey] && CFG.methods[mKey].minQty) || 1);
  }

  function leadExtra(qty) {
    var extra = 0;
    for (var i = 0; i < CFG.leadTimeExtra.length; i++) {
      if (qty >= CFG.leadTimeExtra[i].fromQty) { extra = CFG.leadTimeExtra[i].days; break; }
    }
    return extra;
  }

  function leadText(days, express) {
    return (express ? "от " : "") + days + " " + plural(days, "рабочий день", "рабочих дня", "рабочих дней");
  }

  /* Главная функция расчёта одной позиции */
  function calc(spec) {
    var p = getProduct(spec.productId);
    var mKey = p.methods.indexOf(spec.method) >= 0 ? spec.method : p.methods[0];
    var m = CFG.methods[mKey];
    var qty = Math.max(1, Math.round(Number(spec.qty) || 1));
    var ti = tierIndex(qty);
    var isScreen = mKey === "screen";
    var colors = isScreen ? clamp(spec.colors | 0 || 1, 1, m.maxColors || 6) : 1;
    var placements = clamp(spec.placements | 0 || 1, 1, p.maxPlacements || 1);

    var unit = p.blank[ti] + methodPrice(p, mKey, ti) * placements;
    if (isScreen) unit += m.extraColorPerUnit[ti] * (colors - 1) * placements;

    var setup = (m.setup || 0) * placements;
    if (isScreen) setup += m.setupPerColor * colors * placements;

    var expressOk = m.expressDays != null && qty <= CFG.express.maxQty;
    var express = !!spec.express && expressOk;
    var mult = express ? CFG.express.multiplier : 1;

    var total = Math.round((unit * qty + setup) * mult);
    var days = express ? m.expressDays : m.leadDays + leadExtra(qty);
    var minQ = minQtyFor(p, mKey);

    return {
      product: p,
      methodKey: mKey,
      method: m,
      qty: qty,
      ti: ti,
      colors: colors,
      placements: placements,
      unitBase: unit * mult,
      unitEff: total / qty,
      setup: Math.round(setup * mult),
      total: total,
      express: express,
      expressOk: expressOk,
      days: days,
      lead: leadText(days, express),
      minQ: minQ,
      belowMin: qty < minQ
    };
  }

  /* Минимальная цена «от» для карточки каталога — на максимальном тираже */
  function fromPrice(p) {
    var best = Infinity;
    p.methods.forEach(function (mKey) {
      var r = calc({ productId: p.id, method: mKey, qty: TIERS[TIERS.length - 1], colors: 1, placements: 1 });
      if (r.unitEff < best) best = r.unitEff;
    });
    return best;
  }

  function fastestDays(p) {
    var best = Infinity;
    p.methods.forEach(function (mKey) {
      var m = CFG.methods[mKey];
      var d = m.expressDays != null ? m.expressDays : m.leadDays;
      if (d < best) best = d;
    });
    return best;
  }

  function specDetails(r, spec) {
    var c = colorOf(r.product, spec.colorIdx);
    var parts = [c.name, r.method.short || r.method.name];
    if (r.methodKey === "screen") parts.push(r.colors + " " + plural(r.colors, "цвет", "цвета", "цветов"));
    if (r.placements > 1) parts.push(r.placements + " " + plural(r.placements, "место", "места", "мест"));
    if (r.express) parts.push("срочно");
    return parts.join(" · ");
  }

  /* ============================== контакты ============================== */
  function fillContacts() {
    var co = CFG.company;
    $$("[data-contact]").forEach(function (el) {
      var key = el.getAttribute("data-contact");
      switch (key) {
        case "phone":
          el.textContent = co.phone;
          el.setAttribute("href", "tel:" + co.phoneHref);
          break;
        case "email":
          el.textContent = co.email;
          el.setAttribute("href", "mailto:" + co.email);
          break;
        case "telegram":
          el.setAttribute("href", "https://t.me/" + co.telegram);
          break;
        case "max":
          el.setAttribute("href", co.max || "#");
          break;
        case "whatsapp":
          el.setAttribute("href", "https://wa.me/" + co.whatsapp);
          break;
        case "legalName":
          el.textContent = co.legalName;
          break;
        default:
          if (co[key] != null) el.textContent = co[key];
      }
    });

    var r = CFG.requisites;
    var rows = [
      ["Компания", co.legalName],
      ["ИНН / КПП", r.inn + " / " + r.kpp],
      ["ОГРН", r.ogrn],
      ["Р/с", r.account],
      ["Банк", r.bank],
      ["БИК", r.bik],
      ["К/с", r.corrAccount]
    ];
    $("#footerRequisites").innerHTML = rows.map(function (row) {
      return "<div><dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>";
    }).join("");

    $("#year").textContent = new Date().getFullYear();
  }

  /* ============================== шапка ============================== */
  function initHeader() {
    var hdr = $("#hdr");
    var ticking = false;
    var onScroll = function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        hdr.classList.toggle("is-scrolled", window.scrollY > 12);
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    var burger = $("#burger");
    var nav = $("#nav");
    burger.addEventListener("click", function () {
      var open = !nav.classList.contains("is-open");
      nav.classList.toggle("is-open", open);
      burger.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", String(open));
      burger.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    });
    $$("a", nav).forEach(function (a) {
      a.addEventListener("click", function () {
        nav.classList.remove("is-open");
        burger.classList.remove("is-open");
        burger.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ============================== появление при скролле ============================== */
  function initReveal() {
    var items = $$(".reveal");
    if (!("IntersectionObserver" in window) || reduceMotion) {
      items.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  }

  function observeNew(root) {
    $$(".reveal", root).forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ============================== HERO ============================== */
  var HERO_SLIDES = [
    { productId: "tshirt", method: "dtf", colorIdx: 1 },
    { productId: "lanyard", method: "sublimation", colorIdx: 3 },
    { productId: "tumbler", method: "engrave", colorIdx: 0 },
    { productId: "hoodie", method: "embroidery", colorIdx: 4 },
    { productId: "notebook", method: "engrave", colorIdx: 4 },
    { productId: "shopper", method: "screen", colorIdx: 0 }
  ];

  function initHero() {
    var stage = $("#heroPreview");
    var idx = 0;
    var timer = null;
    $("#heroTotal").textContent = String(HERO_SLIDES.length).padStart(2, "0");

    function show(i) {
      var s = HERO_SLIDES[i];
      var p = getProduct(s.productId);
      var r = calc({ productId: p.id, method: s.method, qty: 300, colors: 1, placements: 1 });
      var c = colorOf(p, s.colorIdx);

      var next = document.createElement("div");
      next.className = "hero-card__svg";
      next.innerHTML = MP.render(p.shape, { lite: true, color: c.hex, method: s.method, label: p.name });
      var old = $$(".hero-card__svg", stage);
      stage.appendChild(next);
      requestAnimationFrame(function () { next.classList.add("is-on"); });
      old.forEach(function (o) {
        o.classList.remove("is-on");
        setTimeout(function () { if (o.parentNode) o.parentNode.removeChild(o); }, 600);
      });

      $("#heroIdx").textContent = String(i + 1).padStart(2, "0");
      $("#heroMethod").textContent = r.method.name;
      $("#heroName").textContent = p.name;
      $("#heroQty").textContent = "при 300 шт, за 1 шт";
      tweenNumber($("#heroPrice"), r.unitEff, function (v) { return unitMoney(v) + " ₽"; });
      $("#heroDots").innerHTML = paletteOf(p).slice(0, 6).map(function (pc, k) {
        return '<span style="background:' + pc.hex + '" class="' + (k === s.colorIdx ? "is-on" : "") + '" title="' + esc(pc.name) + '"></span>';
      }).join("");
      $("#heroConfigure").onclick = function () {
        setCalc({ productId: p.id, method: s.method, colorIdx: s.colorIdx });
      };
    }

    function play() {
      stop();
      if (reduceMotion) return;
      timer = setInterval(function () {
        idx = (idx + 1) % HERO_SLIDES.length;
        show(idx);
      }, 3400);
    }
    function stop() { if (timer) clearInterval(timer); timer = null; }

    var card = $(".hero-card");
    card.addEventListener("mouseenter", stop);
    card.addEventListener("mouseleave", play);
    card.addEventListener("focusin", stop);
    card.addEventListener("focusout", play);
    document.addEventListener("visibilitychange", function () { document.hidden ? stop() : play(); });

    show(0);
    play();
  }

  /* ============================== КАТАЛОГ ============================== */
  var catFilter = "all";

  function renderCatalog() {
    var tabs = [{ id: "all", name: "Все изделия" }].concat(CFG.categories);
    $("#catTabs").innerHTML = tabs.map(function (t) {
      var count = t.id === "all" ? CFG.products.length : CFG.products.filter(function (p) { return p.category === t.id; }).length;
      return '<button type="button" role="tab" class="tab' + (t.id === catFilter ? " is-on" : "") + '" aria-selected="' + (t.id === catFilter) + '" data-cat="' + t.id + '">' +
        esc(t.name) + ' <span class="mono">' + count + "</span></button>";
    }).join("");

    var list = CFG.products.filter(function (p) { return catFilter === "all" || p.category === catFilter; });
    $("#catGrid").innerHTML = list.map(function (p) {
      var cat = categoriesById[p.category];
      var methods = p.methods.map(function (m) { return "<li>" + esc(CFG.methods[m].short) + "</li>"; }).join("");
      var minAll = Math.min.apply(null, p.methods.map(function (m) { return minQtyFor(p, m); }));
      var fd = fastestDays(p);
      return (
        '<article class="pcard">' +
          '<div class="pcard__media">' +
            (p.image
              ? '<img class="pcard__img" src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" />'
              : MP.render(p.shape, { lite: true, color: paletteOf(p)[0].hex, method: p.methods[0], label: p.name })) +
            '<span class="pcard__cat mono">' + esc(cat ? cat.code + " · " + cat.name : "") + "</span>" +
            (fd <= 1 ? '<span class="pcard__badge mono">от 1 дня</span>' : "") +
          "</div>" +
          '<div class="pcard__body">' +
            '<h3 class="pcard__name">' + esc(p.name) + "</h3>" +
            '<p class="pcard__spec">' + esc(p.description || p.spec) + "</p>" +
            '<ul class="pcard__methods mono">' + methods + "</ul>" +
            '<dl class="pcard__facts mono">' +
              "<div><dt>Цена за 1 шт</dt><dd>от " + money(fromPrice(p)) + " ₽</dd></div>" +
              "<div><dt>Тираж</dt><dd>от " + minAll + " шт</dd></div>" +
              "<div><dt>Срок</dt><dd>от " + fd + " " + plural(fd, "дня", "дней", "дней") + "</dd></div>" +
            "</dl>" +
            '<button type="button" class="btn btn--line btn--sm" data-calc="' + p.id + '">Рассчитать тираж</button>' +
          "</div>" +
        "</article>"
      );
    }).join("");
  }

  function initCatalog() {
    renderCatalog();
    $("#catTabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat]");
      if (!b) return;
      catFilter = b.getAttribute("data-cat");
      renderCatalog();
    });
    $("#catGrid").addEventListener("click", function (e) {
      var b = e.target.closest("[data-calc]");
      if (!b) return;
      setCalc({ productId: b.getAttribute("data-calc") });
    });
  }

  /* ============================== КАЛЬКУЛЯТОР ============================== */
  var state = {
    productId: CFG.products[0].id,
    colorIdx: 0,
    method: CFG.products[0].methods[0],
    colors: 1,
    placements: 1,
    qty: 100,
    express: false,
    logoUrl: null
  };

  function currentSpec() {
    return {
      productId: state.productId,
      colorIdx: state.colorIdx,
      method: state.method,
      colors: state.colors,
      placements: state.placements,
      qty: state.qty,
      express: state.express
    };
  }

  /* Внешний вызов: переключить калькулятор на изделие и прокрутить к нему */
  function setCalc(opts) {
    var p = getProduct(opts.productId);
    state.productId = p.id;
    state.colorIdx = opts.colorIdx != null ? opts.colorIdx : 0;
    state.method = opts.method && p.methods.indexOf(opts.method) >= 0 ? opts.method : p.methods[0];
    state.placements = 1;
    state.colors = 1;
    if (state.qty < minQtyFor(p, state.method)) state.qty = minQtyFor(p, state.method);
    renderCalc(true);
    var target = $("#calc");
    if (target) target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function renderPreview() {
    var p = getProduct(state.productId);
    var c = colorOf(p, state.colorIdx);
    var stage = $("#calcPreview");
    stage.innerHTML = MP.render(p.shape, { color: c.hex, method: CFG.methods[state.method].preview, logoUrl: state.logoUrl, label: p.name + ", " + c.name });
    stage.classList.remove("is-pulse");
    void stage.offsetWidth;
    stage.classList.add("is-pulse");
  }

  function renderCalc(full) {
    var p = getProduct(state.productId);
    var pal = paletteOf(p);
    if (state.colorIdx >= pal.length) state.colorIdx = 0;
    if (p.methods.indexOf(state.method) < 0) state.method = p.methods[0];
    state.placements = clamp(state.placements, 1, p.maxPlacements || 1);

    if (full) {
      $("#calcCats").innerHTML = CFG.categories.map(function (c) {
        return '<button type="button" class="chip' + (c.id === p.category ? " is-on" : "") + '" data-cat="' + c.id + '" aria-pressed="' + (c.id === p.category) + '">' + esc(c.name) + "</button>";
      }).join("");

      $("#calcProducts").innerHTML = CFG.products.filter(function (x) { return x.category === p.category; }).map(function (x) {
        return '<button type="button" class="chip chip--prod' + (x.id === p.id ? " is-on" : "") + '" data-prod="' + x.id + '" aria-pressed="' + (x.id === p.id) + '">' +
          '<span class="chip__thumb">' + MP.render(x.shape, { lite: true, color: paletteOf(x)[0].hex, method: x.methods[0] }) + "</span>" +
          "<span>" + esc(x.name) + "</span></button>";
      }).join("");

      $("#calcMethods").innerHTML = p.methods.map(function (mKey) {
        return '<button type="button" class="seg__btn" data-method="' + mKey + '">' + esc(CFG.methods[mKey].name) + "</button>";
      }).join("");

      $("#calcQtyQuick").innerHTML = CFG.quickQty.map(function (q) {
        return '<button type="button" class="qchip mono" data-qty="' + q + '">' + nf0.format(q) + "</button>";
      }).join("");

      var range = $("#calcQtyRange");
      range.min = String(Math.min.apply(null, p.methods.map(function (m) { return minQtyFor(p, m); })));
      range.max = String(CFG.sliderMax);
    }

    /* цвета */
    $("#calcColors").innerHTML = pal.map(function (c, i) {
      return '<button type="button" class="sw' + (i === state.colorIdx ? " is-on" : "") + '" data-color="' + i + '" style="--c:' + c.hex + '" aria-label="' + esc(c.name) + '" aria-pressed="' + (i === state.colorIdx) + '" title="' + esc(c.name) + '"></button>';
    }).join("");
    $("#calcColorName").textContent = pal[state.colorIdx].name;

    /* технология */
    $$("#calcMethods .seg__btn").forEach(function (b) {
      var on = b.getAttribute("data-method") === state.method;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    var m = CFG.methods[state.method];
    $("#calcMethodDesc").textContent = m.desc + (m.minQty > 20 ? " Минимум " + m.minQty + " шт." : "");

    /* степперы */
    var isScreen = state.method === "screen";
    $("#screenBlock").classList.toggle("is-disabled", !isScreen);
    if (!isScreen) state.colors = 1;
    $("#calcColorsCount").textContent = state.colors;
    $("#calcPlacements").textContent = state.placements;
    $$('[data-stepper="colors"] button').forEach(function (b) { b.disabled = !isScreen; });

    /* тираж */
    $$("#calcQtyQuick .qchip").forEach(function (b) {
      b.classList.toggle("is-on", Number(b.getAttribute("data-qty")) === state.qty);
    });
    var range = $("#calcQtyRange");
    range.value = String(clamp(state.qty, Number(range.min), Number(range.max)));
    range.style.setProperty("--fill", ((Number(range.value) - Number(range.min)) / (Number(range.max) - Number(range.min)) * 100).toFixed(1) + "%");
    var qi = $("#calcQtyInput");
    if (document.activeElement !== qi) qi.value = String(state.qty);

    /* расчёт */
    var r = calc(currentSpec());
    var exp = $("#calcExpress");
    exp.disabled = !r.expressOk;
    if (!r.expressOk) { exp.checked = false; state.express = false; }
    $("#calcExpressNote").textContent = r.expressOk
      ? "+" + Math.round((CFG.express.multiplier - 1) * 100) + "% к стоимости, " + leadText(m.expressDays, true)
      : (m.expressDays == null ? "недоступно для этой технологии" : "доступно для тиража до " + nf0.format(CFG.express.maxQty) + " шт");

    tweenNumber($("#calcUnit"), r.unitEff, unitMoney);
    tweenNumber($("#calcTotal"), r.total, money);
    $("#calcSetup").textContent = r.setup ? money(r.setup) + " ₽ (входит в итог)" : "не требуется";
    $("#calcLead").textContent = r.lead;
    $("#calcSku").textContent = p.sku;
    $("#calcPreviewMethod").textContent = m.name;
    $("#calcSpec").innerHTML =
      "<span>" + esc(p.name) + "</span><span>" + esc(p.spec) + "</span>";

    var warn = $("#calcWarn");
    var add = $("#calcAdd");
    if (r.belowMin) {
      warn.hidden = false;
      warn.innerHTML = "Минимальный тираж для «" + esc(m.name) + "» на этом изделии — " + r.minQ + " шт. " +
        '<button type="button" class="link-btn mono" data-setqty="' + r.minQ + '">Установить ' + r.minQ + " шт</button>";
      add.disabled = true;
    } else {
      warn.hidden = true;
      add.disabled = false;
    }

    /* подсказка про следующий порог */
    var next = $("#calcNext");
    var nextTier = null;
    for (var i = 0; i < TIERS.length; i++) {
      if (TIERS[i] > r.qty && TIERS[i] >= r.minQ) { nextTier = TIERS[i]; break; }
    }
    if (nextTier && !r.belowMin) {
      var rn = calc({ productId: p.id, method: state.method, colors: state.colors, placements: state.placements, qty: nextTier, express: state.express });
      var save = (1 - rn.unitEff / r.unitEff) * 100;
      if (save >= 1) {
        next.hidden = false;
        next.innerHTML = "При тираже <b>" + nf0.format(nextTier) + " шт</b> цена за штуку снизится до <b>" + unitMoney(rn.unitEff) + " ₽</b> (−" + Math.round(save) + "%). " +
          '<button type="button" class="link-btn mono" data-setqty="' + nextTier + '">Пересчитать</button>';
      } else {
        next.hidden = true;
      }
    } else {
      next.hidden = true;
    }

    renderTiers(r);
    renderPreview();
  }

  function renderTiers(cur) {
    var p = cur.product;
    var head = "<th scope=\"row\">Тираж</th>";
    var price = "<th scope=\"row\">₽ / шт</th>";
    var saveRow = "<th scope=\"row\">Выгода</th>";
    var base = null;
    TIERS.forEach(function (t, i) {
      var r = calc({ productId: p.id, method: state.method, colors: state.colors, placements: state.placements, qty: t, express: false });
      var disabled = t < r.minQ;
      if (!disabled && base == null) base = r.unitEff;
      var on = i === cur.ti && !cur.belowMin;
      var cls = (on ? "is-on" : "") + (disabled ? " is-off" : "");
      head += '<th class="' + cls + '"><button type="button" data-setqty="' + t + '"' + (disabled ? " disabled" : "") + ">" + nf0.format(t) + (i === TIERS.length - 1 ? "+" : "") + "</button></th>";
      price += '<td class="' + cls + '">' + (disabled ? "—" : unitMoney(r.unitEff)) + "</td>";
      var s = !disabled && base ? Math.round((1 - r.unitEff / base) * 100) : 0;
      saveRow += '<td class="' + cls + '">' + (disabled ? "мин. " + r.minQ : s > 0 ? "−" + s + "%" : "база") + "</td>";
    });
    $("#tiersHead").innerHTML = head;
    $("#tiersPrice").innerHTML = price;
    $("#tiersSave").innerHTML = saveRow;
    $("#tiersCaption").textContent = "Цена за 1 шт с нанесением: " + p.name.toLowerCase() + ", " + CFG.methods[state.method].name.toLowerCase() +
      (state.placements > 1 ? ", " + state.placements + " " + plural(state.placements, "место", "места", "мест") : "") + ". Подготовка распределена по тиражу.";
  }

  /* Тираж обновляем не чаще одного раза за кадр: ползунок не тормозит */
  var pendingCalcFrame = 0;
  function setQty(q) {
    state.qty = clamp(Math.round(Number(q) || 0), 1, 100000);
    if (pendingCalcFrame) return;
    pendingCalcFrame = requestAnimationFrame(function () {
      pendingCalcFrame = 0;
      renderCalc(false);
    });
  }

  function initCalc() {
    renderCalc(true);

    $("#calcCats").addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat]");
      if (!b) return;
      var first = CFG.products.filter(function (x) { return x.category === b.getAttribute("data-cat"); })[0];
      if (!first) return;
      state.productId = first.id;
      state.colorIdx = 0;
      state.method = first.methods[0];
      state.placements = 1;
      state.colors = 1;
      renderCalc(true);
    });

    $("#calcProducts").addEventListener("click", function (e) {
      var b = e.target.closest("[data-prod]");
      if (!b) return;
      var p = getProduct(b.getAttribute("data-prod"));
      state.productId = p.id;
      state.colorIdx = 0;
      state.method = p.methods[0];
      state.placements = 1;
      state.colors = 1;
      renderCalc(true);
    });

    $("#calcColors").addEventListener("click", function (e) {
      var b = e.target.closest("[data-color]");
      if (!b) return;
      state.colorIdx = Number(b.getAttribute("data-color"));
      renderCalc(false);
    });

    $("#calcMethods").addEventListener("click", function (e) {
      var b = e.target.closest("[data-method]");
      if (!b) return;
      state.method = b.getAttribute("data-method");
      renderCalc(false);
    });

    $$("[data-stepper]").forEach(function (box) {
      box.addEventListener("click", function (e) {
        var b = e.target.closest("[data-step]");
        if (!b || b.disabled) return;
        var d = Number(b.getAttribute("data-step"));
        var p = getProduct(state.productId);
        if (box.getAttribute("data-stepper") === "colors") {
          state.colors = clamp(state.colors + d, 1, CFG.methods.screen.maxColors || 6);
        } else {
          var before = state.placements;
          state.placements = clamp(state.placements + d, 1, p.maxPlacements || 1);
          if (before === state.placements && d > 0) toast("Для этого изделия доступно мест нанесения: " + (p.maxPlacements || 1));
        }
        renderCalc(false);
      });
    });

    $("#calcQtyQuick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-qty]");
      if (b) setQty(b.getAttribute("data-qty"));
    });

    $("#calcQtyRange").addEventListener("input", function (e) {
      var v = Number(e.target.value);
      /* «Магнит» к быстрым значениям, чтобы ползунком было легко попасть в порог */
      CFG.quickQty.forEach(function (q) { if (Math.abs(v - q) <= 15) v = q; });
      setQty(v);
    });

    var qi = $("#calcQtyInput");
    qi.addEventListener("input", function () {
      var v = parseInt(qi.value, 10);
      if (!isNaN(v) && v > 0) setQty(v);
    });
    qi.addEventListener("blur", function () { qi.value = String(state.qty); });

    $("#calcExpress").addEventListener("change", function (e) {
      state.express = e.target.checked;
      renderCalc(false);
    });

    /* кнопки «Установить N шт» внутри подсказок и таблицы */
    $("#calc").addEventListener("click", function (e) {
      var b = e.target.closest("[data-setqty]");
      if (b && !b.disabled) setQty(b.getAttribute("data-setqty"));
    });

    /* примерка своего логотипа */
    var logoInput = $("#calcLogoInput");
    logoInput.addEventListener("change", function () {
      var f = logoInput.files && logoInput.files[0];
      if (!f) return;
      if (!/\.(png|jpe?g|svg)$/i.test(f.name)) { toast("Для превью подойдёт PNG, JPG или SVG"); return; }
      if (f.size > 8 * 1024 * 1024) { toast("Файл для превью — до 8 МБ"); return; }
      var reader = new FileReader();
      reader.onload = function () {
        state.logoUrl = String(reader.result);
        $("#calcLogoLabel").textContent = f.name;
        $("#calcLogoReset").hidden = false;
        renderPreview();
      };
      reader.readAsDataURL(f);
    });
    $("#calcLogoReset").addEventListener("click", function () {
      state.logoUrl = null;
      logoInput.value = "";
      $("#calcLogoLabel").textContent = "Примерить свой логотип (PNG, SVG, JPG)";
      $("#calcLogoReset").hidden = true;
      renderPreview();
    });

    $("#calcAdd").addEventListener("click", function () {
      var r = calc(currentSpec());
      if (r.belowMin) return;
      addToCart([currentSpec()]);
      toast("«" + r.product.name + "» — " + nf0.format(r.qty) + " шт добавлено в КП");
      bumpCart();
    });

    $("#calcMockup").addEventListener("click", function () {
      var spec = currentSpec();
      var r = calc(spec);
      if (!r.belowMin && !cartHas(spec)) addToCart([spec]);
      openDrawer("mockup");
    });
  }

  /* ============================== НАБОРЫ ============================== */
  var packPeople = {};

  function packMin(pack) {
    var m = 1;
    pack.items.forEach(function (it) {
      var p = getProduct(it.product);
      m = Math.max(m, Math.ceil(minQtyFor(p, it.method) / (it.perKit || 1)));
    });
    return m;
  }

  function packCalc(pack, people) {
    var perKit = 0;
    var total = 0;
    var specs = pack.items.map(function (it) {
      var spec = { productId: it.product, colorIdx: it.color || 0, method: it.method, colors: 1, placements: 1, qty: people * (it.perKit || 1), express: false, group: pack.name };
      var r = calc(spec);
      perKit += r.unitEff * (it.perKit || 1);
      total += r.total;
      return spec;
    });
    return { perKit: perKit, total: total, specs: specs };
  }

  function renderPacks() {
    $("#packsGrid").innerHTML = CFG.packs.map(function (pack) {
      var min = packMin(pack);
      var people = Math.max(packPeople[pack.id] || pack.people, min);
      packPeople[pack.id] = people;
      var pc = packCalc(pack, people);
      var items = pack.items.map(function (it) {
        var p = getProduct(it.product);
        var c = colorOf(p, it.color || 0);
        return '<li><span class="pk__thumb">' + MP.render(p.shape, { lite: true, color: c.hex, method: CFG.methods[it.method].preview }) + "</span>" +
          '<span class="pk__iname">' + esc(p.name) + '<small class="mono">' + esc(CFG.methods[it.method].short) + " · " + esc(c.name) + "</small></span></li>";
      }).join("");
      var opts = CFG.packPeopleOptions.map(function (n) {
        var dis = n < min;
        return '<button type="button" class="qchip mono' + (n === people ? " is-on" : "") + '" data-pack="' + pack.id + '" data-people="' + n + '"' + (dis ? ' disabled title="Минимум ' + min + ' комплектов"' : "") + ">" + n + "</button>";
      }).join("");
      return (
        '<article class="pk">' +
          '<div class="pk__head"><span class="mono acc">' + esc(pack.tag) + '</span><span class="mono muted">' + pack.items.length + " " + plural(pack.items.length, "позиция", "позиции", "позиций") + "</span></div>" +
          '<h3 class="pk__name">' + esc(pack.name) + "</h3>" +
          '<p class="pk__desc">' + esc(pack.desc) + "</p>" +
          '<ul class="pk__items">' + items + "</ul>" +
          '<div class="pk__qty"><span class="mono muted">Комплектов</span><div class="pk__opts">' + opts + "</div></div>" +
          '<div class="pk__price">' +
            '<div><span class="mono muted">За комплект</span><b class="mono">' + money(pc.perKit) + " ₽</b></div>" +
            '<div><span class="mono muted">Итого за ' + people + " компл.</span><b class=\"mono\">" + money(pc.total) + " ₽</b></div>" +
          "</div>" +
          '<button type="button" class="btn btn--acc btn--full" data-addpack="' + pack.id + '">Добавить набор в КП</button>' +
        "</article>"
      );
    }).join("");
  }

  function initPacks() {
    renderPacks();
    $("#packsGrid").addEventListener("click", function (e) {
      var b = e.target.closest("[data-people]");
      if (b && !b.disabled) {
        packPeople[b.getAttribute("data-pack")] = Number(b.getAttribute("data-people"));
        renderPacks();
        return;
      }
      var add = e.target.closest("[data-addpack]");
      if (add) {
        var pack = CFG.packs.filter(function (p) { return p.id === add.getAttribute("data-addpack"); })[0];
        if (!pack) return;
        var pc = packCalc(pack, packPeople[pack.id]);
        addToCart(pc.specs);
        toast("Набор «" + pack.name + "» × " + packPeople[pack.id] + " добавлен в КП");
        bumpCart();
      }
    });
  }

  /* ============================== КОРЗИНА КП ============================== */
  var cart = [];

  function sanitizeItem(it) {
    if (!it || !productsById[it.productId]) return null;
    var p = productsById[it.productId];
    var method = p.methods.indexOf(it.method) >= 0 ? it.method : p.methods[0];
    return {
      id: typeof it.id === "string" ? it.id : uid(),
      productId: p.id,
      colorIdx: clamp(Number(it.colorIdx) || 0, 0, paletteOf(p).length - 1),
      method: method,
      colors: clamp(Number(it.colors) || 1, 1, 6),
      placements: clamp(Number(it.placements) || 1, 1, p.maxPlacements || 1),
      qty: clamp(Math.round(Number(it.qty) || 1), 1, 100000),
      express: !!it.express,
      group: typeof it.group === "string" ? it.group.slice(0, 60) : ""
    };
  }

  function loadCart() {
    var raw = storageGet(STORAGE_KEY);
    if (!raw) return;
    try {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) cart = arr.map(sanitizeItem).filter(Boolean);
    } catch (e) { cart = []; }
  }

  function saveCart() { storageSet(STORAGE_KEY, JSON.stringify(cart)); }

  function sameSpec(a, b) {
    return a.productId === b.productId && a.colorIdx === b.colorIdx && a.method === b.method &&
      a.colors === b.colors && a.placements === b.placements && !!a.express === !!b.express && (a.group || "") === (b.group || "");
  }

  function cartHas(spec) {
    return cart.some(function (it) { return sameSpec(it, spec) && it.qty === spec.qty; });
  }

  function addToCart(specs) {
    specs.forEach(function (s) {
      var item = sanitizeItem(Object.assign({ id: uid() }, s));
      if (!item) return;
      var existing = cart.filter(function (it) { return sameSpec(it, item); })[0];
      if (existing) existing.qty = clamp(existing.qty + item.qty, 1, 100000);
      else cart.push(item);
    });
    saveCart();
    renderCart();
  }

  function cartRows() {
    return cart.map(function (it) {
      var r = calc(it);
      return { item: it, r: r, color: colorOf(r.product, it.colorIdx) };
    });
  }

  function cartTotal(rows) {
    return rows.reduce(function (s, x) { return s + x.r.total; }, 0);
  }

  function bumpCart() {
    var b = $("#cartBtn");
    b.classList.remove("is-bump");
    void b.offsetWidth;
    b.classList.add("is-bump");
  }

  function renderCart() {
    var rows = cartRows();
    var count = rows.length;
    $("#cartCount").textContent = count;
    $("#cartBtn").classList.toggle("has-items", count > 0);
    $("#cartEmpty").hidden = count > 0;
    $("#cartSum").hidden = count === 0;
    $("#cartLines").textContent = count;
    tweenNumber($("#cartTotal"), cartTotal(rows), money);

    var lastGroup = null;
    $("#cartList").innerHTML = rows.map(function (x) {
      var it = x.item;
      var r = x.r;
      var groupHead = "";
      if (it.group && it.group !== lastGroup) groupHead = '<li class="cart-group mono">Набор · ' + esc(it.group) + "</li>";
      lastGroup = it.group || null;
      return groupHead +
        '<li class="ci" data-id="' + esc(it.id) + '">' +
          '<span class="ci__thumb">' + MP.render(r.product.shape, { lite: true, color: x.color.hex, method: r.method.preview }) + "</span>" +
          '<div class="ci__main">' +
            '<p class="ci__name">' + esc(r.product.name) + "</p>" +
            '<p class="ci__meta">' + esc(specDetails(r, it)) + "</p>" +
            '<div class="ci__row">' +
              '<label class="ci__qty"><span class="sr">Тираж</span><input class="mono" type="number" min="1" max="100000" value="' + it.qty + '" data-qty-id="' + esc(it.id) + '" inputmode="numeric" /><span class="mono muted">шт</span></label>' +
              '<span class="mono muted">× ' + unitMoney(r.unitEff) + " ₽</span>" +
              '<b class="mono ci__sum">' + money(r.total) + " ₽</b>" +
            "</div>" +
            (r.belowMin ? '<p class="ci__warn">Минимум для этой позиции — ' + r.minQ + " шт</p>" : "") +
          "</div>" +
          '<button type="button" class="ci__del" data-del="' + esc(it.id) + '" aria-label="Удалить позицию">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
          "</button>" +
        "</li>";
    }).join("");
  }

  /* ============================== DRAWER ============================== */
  var lastFocus = null;
  var leadMode = "kp";

  function openDrawer(mode) {
    leadMode = mode || "kp";
    var d = $("#drawer");
    var o = $("#drawerOverlay");
    lastFocus = document.activeElement;
    $("#leadTitle").textContent = leadMode === "mockup" ? "Заявка на бесплатный макет" : "Отправить заявку на КП";
    $("#leadSubmit").textContent = leadMode === "mockup" ? "Получить макет за 30 минут" : "Отправить заявку";
    o.hidden = false;
    requestAnimationFrame(function () {
      o.classList.add("is-on");
      d.classList.add("is-open");
    });
    d.setAttribute("aria-hidden", "false");
    document.body.classList.add("no-scroll");
    setTimeout(function () {
      if (leadMode === "mockup") {
        $("#leadForm").scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
        $("#leadName").focus({ preventScroll: true });
      } else {
        $("#drawerClose").focus();
      }
    }, 320);
  }

  function closeDrawer() {
    var d = $("#drawer");
    var o = $("#drawerOverlay");
    d.classList.remove("is-open");
    o.classList.remove("is-on");
    d.setAttribute("aria-hidden", "true");
    document.body.classList.remove("no-scroll");
    setTimeout(function () { o.hidden = true; }, 350);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function initDrawer() {
    $("#cartBtn").addEventListener("click", function () { openDrawer("kp"); });
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#drawerOverlay").addEventListener("click", closeDrawer);
    $$("[data-open-mockup]").forEach(function (b) {
      b.addEventListener("click", function () { openDrawer("mockup"); });
    });
    $$("[data-close-drawer]").forEach(function (a) { a.addEventListener("click", closeDrawer); });

    document.addEventListener("keydown", function (e) {
      var d = $("#drawer");
      if (!d.classList.contains("is-open")) return;
      if (e.key === "Escape") { closeDrawer(); return; }
      if (e.key === "Tab") {
        var f = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea, [tabindex="0"]', d)
          .filter(function (el) { return el.offsetParent !== null && !el.closest(".hp"); });
        if (!f.length) return;
        var first = f[0];
        var last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    var list = $("#cartList");
    list.addEventListener("click", function (e) {
      var del = e.target.closest("[data-del]");
      if (!del) return;
      var id = del.getAttribute("data-del");
      cart = cart.filter(function (it) { return it.id !== id; });
      saveCart();
      renderCart();
    });
    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-qty-id]");
      if (!inp) return;
      var id = inp.getAttribute("data-qty-id");
      var v = clamp(parseInt(inp.value, 10) || 1, 1, 100000);
      cart.forEach(function (it) { if (it.id === id) it.qty = v; });
      saveCart();
      renderCart();
    });

    $("#clearCart").addEventListener("click", function () {
      if (!cart.length) return;
      if (!window.confirm("Очистить спецификацию КП?")) return;
      cart = [];
      saveCart();
      renderCart();
    });

    $("#printBtn").addEventListener("click", printKP);
  }

  /* ============================== ПЕЧАТЬ КП ============================== */
  function kpNumber() {
    var d = new Date();
    function p2(n) { return String(n).padStart(2, "0"); }
    return "КП-" + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "-" + p2(d.getHours()) + p2(d.getMinutes());
  }

  function printKP() {
    var rows = cartRows();
    if (!rows.length) { toast("Добавьте позиции в КП, чтобы распечатать расчёт"); return; }
    var co = CFG.company;
    var rq = CFG.requisites;
    var date = new Date().toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
    var body = rows.map(function (x, i) {
      return "<tr>" +
        "<td>" + (i + 1) + "</td>" +
        "<td><b>" + esc(x.r.product.name) + "</b><br><small>" + esc(x.item.group ? "Набор «" + x.item.group + "» · " : "") + esc(x.r.product.spec) + "</small></td>" +
        "<td>" + esc(x.r.product.sku) + "</td>" +
        "<td>" + esc(specDetails(x.r, x.item)) + "<br><small>Срок: " + esc(x.r.lead) + (x.r.setup ? " · подготовка " + money(x.r.setup) + " ₽" : "") + "</small></td>" +
        '<td class="num">' + nf0.format(x.r.qty) + "</td>" +
        '<td class="num">' + unitMoney(x.r.unitEff) + "</td>" +
        '<td class="num">' + money(x.r.total) + "</td>" +
        "</tr>";
    }).join("");

    $("#printSheet").innerHTML =
      '<header class="ps__head">' +
        '<div><div class="ps__brand">' + esc(co.brand) + "</div><div>" + esc(co.legalName) + "</div><div>" + esc(co.address) + "</div></div>" +
        '<div class="ps__contacts"><div>' + esc(co.phone) + "</div><div>" + esc(co.email) + "</div><div>t.me/" + esc(co.telegram) + "</div><div>" + esc(co.site) + "</div></div>" +
      "</header>" +
      '<h1 class="ps__title">Предварительный расчёт ' + esc(kpNumber()) + "</h1>" +
      '<p class="ps__date">от ' + esc(date) + "</p>" +
      '<table class="ps__table"><thead><tr><th>№</th><th>Наименование</th><th>Артикул</th><th>Параметры</th><th class="num">Тираж, шт</th><th class="num">Цена, ₽</th><th class="num">Сумма, ₽</th></tr></thead>' +
      "<tbody>" + body + "</tbody>" +
      '<tfoot><tr><td colspan="6">Итого (предварительно)</td><td class="num">' + money(cartTotal(rows)) + " ₽</td></tr></tfoot></table>" +
      '<ul class="ps__notes">' +
        "<li>Расчёт предварительный и не является публичной офертой. Окончательная стоимость фиксируется в счёте после согласования макета.</li>" +
        "<li>Цена за штуку включает изделие, нанесение и разовую подготовку (сетки, программа вышивки), распределённую по тиражу.</li>" +
        "<li>Сроки указаны в рабочих днях с момента согласования макета и оплаты, при наличии изделий на складе.</li>" +
        "<li>Бесплатный 3D-макет — в течение 30 минут в рабочее время.</li>" +
      "</ul>" +
      '<footer class="ps__req">' + esc(co.legalName) + " · ИНН " + esc(rq.inn) + " · КПП " + esc(rq.kpp) + " · ОГРН " + esc(rq.ogrn) +
        "<br>Р/с " + esc(rq.account) + " · " + esc(rq.bank) + " · БИК " + esc(rq.bik) + " · К/с " + esc(rq.corrAccount) + "</footer>";

    window.print();
  }

  /* ============================== ФОРМА ЗАЯВКИ ============================== */
  var attachedFile = null;

  function formatPhone(value) {
    var d = String(value).replace(/\D/g, "");
    if (!d) return "";
    if (d[0] === "8") d = "7" + d.slice(1);
    if (d[0] !== "7") d = "7" + d;
    d = d.slice(0, 11);
    var out = "+7";
    if (d.length > 1) out += " (" + d.slice(1, 4);
    if (d.length >= 4) out += ")";
    if (d.length > 4) out += " " + d.slice(4, 7);
    if (d.length > 7) out += "-" + d.slice(7, 9);
    if (d.length > 9) out += "-" + d.slice(9, 11);
    return out;
  }

  function phoneDigits(v) { return String(v).replace(/\D/g, ""); }

  function setErr(name, msg) {
    var el = $('[data-err="' + name + '"]');
    if (el) el.textContent = msg || "";
    var field = $("#leadForm [name='" + name + "']");
    if (field) field.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validateFile(f) {
    var ext = (f.name.split(".").pop() || "").toLowerCase();
    if (CFG.lead.allowedExt.indexOf(ext) < 0) return "Формат ." + ext + " не поддерживается. Подойдут: " + CFG.lead.allowedExt.join(", ");
    if (f.size > CFG.lead.maxFileMB * 1024 * 1024) return "Файл больше " + CFG.lead.maxFileMB + " МБ. Пришлите архив поменьше или ссылку на облако в комментарии.";
    return "";
  }

  function setFile(f) {
    if (!f) return;
    var err = validateFile(f);
    if (err) {
      setErr("file", err);
      attachedFile = null;
      $("#fileInfo").hidden = true;
      return;
    }
    setErr("file", "");
    attachedFile = f;
    var info = $("#fileInfo");
    info.hidden = false;
    info.innerHTML = esc(f.name) + " · " + (f.size / 1024 / 1024).toFixed(2) + " МБ " +
      '<button type="button" class="link-btn mono" id="fileRemove">убрать</button>';
  }

  function buildLeadMessage() {
    var f = $("#leadForm");
    var rows = cartRows();
    var lines = [];
    lines.push(leadMode === "mockup" ? "Заявка на бесплатный макет" : "Заявка на КП");
    lines.push("Имя: " + f.name.value.trim());
    lines.push("Телефон: " + f.phone.value.trim());
    if (f.contact.value.trim()) lines.push("Связь: " + f.contact.value.trim());
    if (f.company.value.trim()) lines.push("Компания/ИНН: " + f.company.value.trim());
    if (f.comment.value.trim()) lines.push("Комментарий: " + f.comment.value.trim());
    if (rows.length) {
      lines.push("");
      lines.push("Спецификация:");
      rows.forEach(function (x, i) {
        lines.push((i + 1) + ". " + x.r.product.name + " (" + x.r.product.sku + ") — " + specDetails(x.r, x.item) +
          ", " + x.r.qty + " шт × " + unitMoney(x.r.unitEff) + " ₽ = " + money(x.r.total) + " ₽" + (x.item.group ? " [набор «" + x.item.group + "»]" : ""));
      });
      lines.push("Итого (предварительно): " + money(cartTotal(rows)) + " ₽");
    }
    if (attachedFile) lines.push("", "Файл макета: " + attachedFile.name + " (приложу в чат)");
    return lines.join("\n");
  }

  function showDone(sent, text) {
    var co = CFG.company;
    $("#leadForm").hidden = true;
    var done = $("#leadDone");
    done.hidden = false;
    var actions = $("#leadDoneActions");
    if (sent) {
      $("#leadDoneTitle").textContent = "Спасибо! Заявка отправлена.";
      $("#leadDoneText").textContent = "Менеджер свяжется с вами в рабочее время в течение 30 минут. Если вопрос срочный — напишите нам в мессенджер.";
      actions.innerHTML =
        '<a class="btn btn--ghost btn--sm" href="https://t.me/' + esc(co.telegram) + '" target="_blank" rel="noopener">Telegram</a>' +
        '<a class="btn btn--ghost btn--sm" href="https://wa.me/' + esc(co.whatsapp) + '" target="_blank" rel="noopener">WhatsApp</a>';
    } else {
      $("#leadDoneTitle").textContent = "Остался один шаг — отправьте заявку в удобный мессенджер";
      $("#leadDoneText").textContent = "Текст заявки со спецификацией уже собран. Выберите канал — он откроется с готовым сообщением" + (attachedFile ? ", а файл логотипа прикрепите в чат." : ".");
      actions.innerHTML =
        '<a class="btn btn--acc btn--sm" href="https://wa.me/' + esc(co.whatsapp) + "?text=" + encodeURIComponent(text) + '" target="_blank" rel="noopener">Отправить в WhatsApp</a>' +
        '<a class="btn btn--ghost btn--sm" href="https://t.me/' + esc(co.telegram) + '" target="_blank" rel="noopener" data-copy-lead>Открыть Telegram</a>' +
        '<a class="btn btn--ghost btn--sm" href="mailto:' + esc(co.email) + "?subject=" + encodeURIComponent("Заявка с сайта") + "&body=" + encodeURIComponent(text) + '">На почту</a>' +
        '<button type="button" class="btn btn--line btn--sm" data-copy-lead>Скопировать текст</button>';
      $$("[data-copy-lead]", actions).forEach(function (b) {
        b.addEventListener("click", function () {
          copyText(text);
          toast(b.tagName === "A" ? "Текст заявки скопирован — вставьте его в чат" : "Текст заявки скопирован");
        });
      });
    }
    done.scrollIntoView({ block: "nearest" });
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    } else {
      legacyCopy(text);
    }
  }

  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* игнорируем */ }
    document.body.removeChild(ta);
  }

  function initForm() {
    var form = $("#leadForm");
    var phone = $("#leadPhone");

    phone.addEventListener("focus", function () { if (!phone.value) phone.value = "+7 ("; });
    phone.addEventListener("blur", function () { if (phoneDigits(phone.value).length <= 1) phone.value = ""; });
    phone.addEventListener("input", function () {
      phone.value = formatPhone(phone.value);
      if (phoneDigits(phone.value).length === 11) setErr("phone", "");
    });

    var drop = $("#dropzone");
    var fileInput = $("#fileInput");
    drop.addEventListener("click", function (e) {
      if (e.target === fileInput) return;
      if (e.target.closest("#fileRemove")) {
        attachedFile = null;
        fileInput.value = "";
        $("#fileInfo").hidden = true;
        setErr("file", "");
        return;
      }
      fileInput.click();
    });
    drop.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener("change", function () { setFile(fileInput.files && fileInput.files[0]); });
    ["dragenter", "dragover"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); });
    });
    drop.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      setFile(f);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = true;
      var name = form.name.value.trim();
      var contact = form.contact.value.trim();

      if (name.length < 2) { setErr("name", "Укажите имя"); ok = false; } else setErr("name", "");
      if (phoneDigits(form.phone.value).length !== 11) { setErr("phone", "Введите номер полностью: +7 (XXX) XXX-XX-XX"); ok = false; } else setErr("phone", "");
      if (contact && !/^@?[A-Za-z0-9_]{4,32}$/.test(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) {
        setErr("contact", "Укажите @username в Telegram или email"); ok = false;
      } else setErr("contact", "");
      if (!form.consent.checked) { setErr("consent", "Нужно согласие, чтобы мы могли ответить"); ok = false; } else setErr("consent", "");

      if (!ok) {
        var firstErr = $('#leadForm [aria-invalid="true"]');
        if (firstErr) firstErr.focus();
        return;
      }

      var text = buildLeadMessage();

      /* honeypot: бот заполнил скрытое поле — делаем вид, что всё прошло */
      if (form.website.value) { showDone(true, text); return; }

      var endpoint = (CFG.lead.endpoint || "").trim();
      if (!endpoint) { showDone(false, text); return; }

      var rows = cartRows();
      var fd = new FormData();
      fd.append("name", name);
      fd.append("phone", form.phone.value.trim());
      fd.append("contact", contact);
      fd.append("company", form.company.value.trim());
      fd.append("comment", form.comment.value.trim());
      fd.append("mode", leadMode);
      fd.append("website", form.website.value);
      fd.append("page", window.location.href);
      fd.append("text", text);
      fd.append("total", String(cartTotal(rows)));
      fd.append("cart", JSON.stringify(rows.map(function (x) {
        return {
          product: x.r.product.name,
          sku: x.r.product.sku,
          details: specDetails(x.r, x.item),
          group: x.item.group || "",
          qty: x.r.qty,
          unit: Math.round(x.r.unitEff * 100) / 100,
          total: x.r.total,
          lead: x.r.lead
        };
      })));
      if (attachedFile) fd.append("file", attachedFile, attachedFile.name);

      var btn = $("#leadSubmit");
      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Отправляем…";

      fetch(endpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok || data.ok === false) throw new Error(data.error || "HTTP " + res.status);
            return data;
          });
        })
        .then(function () { showDone(true, text); })
        .catch(function (err) {
          console.error("Ошибка отправки заявки:", err);
          toast("Не удалось отправить через сайт — отправьте заявку в мессенджер");
          showDone(false, text);
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = label;
        });
    });

    $("#leadAgain").addEventListener("click", function () {
      $("#leadDone").hidden = true;
      form.hidden = false;
      form.comment.value = "";
      attachedFile = null;
      fileInput.value = "";
      $("#fileInfo").hidden = true;
    });
  }

  /* ============================== запуск ============================== */
  function init() {
    fillContacts();
    initHeader();
    loadCart();
    renderCart();
    initHero();
    initCatalog();
    initCalc();
    initPacks();
    initDrawer();
    initForm();
    initReveal();
    observeNew(document.getElementById("catGrid"));
    observeNew(document.getElementById("packsGrid"));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
