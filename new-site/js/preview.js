/* ==========================================================================
   Векторное превью изделий.
   MerchPreview.render(shape, { color, method, logoUrl }) → строка <svg>.
   Каждое изделие — набор контуров в поле 400×400 и «зона нанесения»,
   в которую рисуется логотип. Технология нанесения меняет вид логотипа:
   шелкография — плоская плашка, DTF/сублимация — полноцвет, УФ — полноцвет
   с бликом, гравировка — тон материала, вышивка — стежки с объёмом.
   ========================================================================== */
(function () {
  "use strict";

  var uidCounter = 0;

  /* ----------------------------- цвет ----------------------------------- */
  function hexToRgb(hex) {
    var h = String(hex || "#000000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) n = 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    function c(v) {
      var s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return s.length === 1 ? "0" + s : s;
    }
    return "#" + c(r) + c(g) + c(b);
  }

  function mix(a, b, t) {
    var x = hexToRgb(a);
    var y = hexToRgb(b);
    return rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
  }

  /* amt < 0 — темнее, amt > 0 — светлее */
  function shade(hex, amt) {
    return amt < 0 ? mix(hex, "#000000", -amt) : mix(hex, "#ffffff", amt);
  }

  function lum(hex) {
    var c = hexToRgb(hex);
    function ch(v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function contrastInk(hex) {
    return lum(hex) > 0.36 ? "#17140F" : "#F5F1E8";
  }

  var METALLIC = { tumbler: true, bottle: true, pen: true };

  function engraveTone(hex, shape) {
    var l = lum(hex);
    if (METALLIC[shape]) {
      return l < 0.45 ? "#D3CEC4" : shade(hex, -0.42);
    }
    return l < 0.25 ? shade(hex, 0.38) : shade(hex, -0.36);
  }

  function threadColor(hex) {
    var l = lum(hex);
    if (l > 0.55) return "#1F2A44";
    if (l < 0.08) return "#F4B06A";
    return "#F3EEE4";
  }

  /* ----------------------------- изделия -------------------------------- */
  /* Каждая функция возвращает { body, overlay, area }.
     area.kind: "block" — логотип + подпись, "strip" — повтор вдоль ленты,
     "hstrip" — горизонтальная надпись (ручка). */
  var SHAPES = {
    tshirt: function (c, id) {
      var d = shade(c, -0.12);
      var dd = shade(c, -0.24);
      return {
        body:
          '<path d="M140 64 L104 76 L52 108 L76 176 L114 162 L114 344 Q200 356 286 344 L286 162 L324 176 L348 108 L296 76 L260 64 Q200 104 140 64 Z" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M148 66 Q200 100 252 66 Q236 90 200 92 Q164 90 148 66 Z" fill="' + d + '"/>' +
          '<path d="M140 64 Q200 112 260 64" fill="none" stroke="' + dd + '" stroke-width="5" stroke-linecap="round"/>' +
          '<path d="M114 162 L114 200 M286 162 L286 200" stroke="' + d + '" stroke-width="1.5" opacity=".6"/>' +
          '<path d="M78 170 L114 158 M322 170 L286 158" stroke="' + dd + '" stroke-width="2" opacity=".5"/>' +
          '<path d="M150 300 Q170 320 160 340 M250 290 Q238 316 246 342" stroke="' + d + '" stroke-width="1.5" fill="none" opacity=".45"/>',
        overlay: '<path d="M114 162 L114 344 Q140 348 160 349 L160 150 Z" fill="#000" opacity=".06"/>',
        area: { kind: "block", x: 160, y: 132, w: 80, h: 84 }
      };
    },

    hoodie: function (c) {
      var d = shade(c, -0.12);
      var dd = shade(c, -0.26);
      return {
        body:
          '<path d="M134 86 L94 100 L56 150 L44 300 L80 306 L100 192 L104 342 Q200 354 296 342 L300 192 L320 306 L356 300 L344 150 L306 100 L266 86 Z" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M134 88 Q138 38 200 36 Q262 38 266 88 Q232 114 200 116 Q168 114 134 88 Z" fill="' + d + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M164 88 Q200 64 236 88 Q218 106 200 108 Q182 106 164 88 Z" fill="' + shade(c, -0.38) + '"/>' +
          '<path d="M190 108 L186 156 M210 108 L214 156" stroke="' + shade(c, 0.5) + '" stroke-width="2.5" stroke-linecap="round"/>' +
          '<circle cx="186" cy="158" r="3" fill="' + shade(c, 0.5) + '"/><circle cx="214" cy="158" r="3" fill="' + shade(c, 0.5) + '"/>' +
          '<path d="M138 262 L262 262 L284 330 L116 330 Z" fill="none" stroke="' + dd + '" stroke-width="1.5" opacity=".7"/>' +
          '<path d="M104 330 Q200 340 296 330" stroke="' + dd + '" stroke-width="6" opacity=".35" fill="none"/>' +
          '<path d="M44 300 L80 306" stroke="' + dd + '" stroke-width="8" opacity=".35"/><path d="M320 306 L356 300" stroke="' + dd + '" stroke-width="8" opacity=".35"/>',
        overlay: '<path d="M104 192 L104 342 Q130 347 150 348 L150 170 Z" fill="#000" opacity=".06"/>',
        area: { kind: "block", x: 162, y: 168, w: 76, h: 80 }
      };
    },

    cap: function (c) {
      var d = shade(c, -0.14);
      var dd = shade(c, -0.28);
      return {
        body:
          '<path d="M96 246 Q200 222 334 252 Q346 280 304 286 Q200 268 92 270 Q78 258 96 246 Z" fill="' + d + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M108 248 Q104 130 200 122 Q296 130 292 248 Q200 236 108 248 Z" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M200 122 L200 238 M152 136 Q138 190 142 244 M248 136 Q262 190 258 244" stroke="' + dd + '" stroke-width="1.5" fill="none" opacity=".55"/>' +
          '<path d="M112 238 Q200 226 288 238" stroke="' + dd + '" stroke-width="1.2" stroke-dasharray="3 3" fill="none" opacity=".6"/>' +
          '<ellipse cx="200" cy="124" rx="9" ry="5" fill="' + dd + '"/>',
        overlay: '<path d="M108 248 Q104 130 200 122 L200 238 Q150 240 108 248 Z" fill="#000" opacity=".05"/>',
        area: { kind: "block", x: 160, y: 150, w: 80, h: 66 }
      };
    },

    lanyard: function (c) {
      var d = shade(c, -0.2);
      var metal = "#B9BCC2";
      var metalD = "#7F838A";
      return {
        body:
          '<polygon points="252,14 282,14 214,264 186,264" fill="' + d + '"/>' +
          '<polygon points="118,14 148,14 214,264 186,264" fill="' + c + '"/>' +
          '<path d="M118 14 L186 264 M148 14 L214 264" stroke="' + shade(c, -0.3) + '" stroke-width="1" opacity=".5"/>' +
          '<rect x="186" y="258" width="28" height="16" rx="3" fill="' + metal + '" stroke="' + metalD + '"/>' +
          '<path d="M200 274 L200 284" stroke="' + metalD + '" stroke-width="3"/>' +
          '<path d="M190 284 h20 v18 a10 10 0 0 1 -20 0 z" fill="none" stroke="' + metal + '" stroke-width="5"/>' +
          '<path d="M190 292 L200 286" stroke="' + metalD + '" stroke-width="2"/>' +
          '<rect x="150" y="314" width="100" height="70" rx="5" fill="#F4F2EE" stroke="#CFCBC2"/>' +
          '<rect x="182" y="320" width="36" height="6" rx="3" fill="#CFCBC2"/>' +
          '<rect x="164" y="340" width="28" height="28" rx="2" fill="#E1DDD4"/>' +
          '<rect x="200" y="344" width="38" height="5" rx="2" fill="#CFCBC2"/>' +
          '<rect x="200" y="356" width="28" height="5" rx="2" fill="#E1DDD4"/>',
        overlay: "",
        area: { kind: "strip", transform: "translate(133 18) rotate(-15)", x: -12, y: 14, w: 24, h: 226 }
      };
    },

    badgeCard: function (c) {
      var dd = shade(c, -0.22);
      var lineC = lum(c) > 0.36 ? "#B8B3A8" : shade(c, 0.35);
      return {
        body:
          '<rect x="186" y="44" width="28" height="44" rx="4" fill="#C9CCD1" stroke="#8C9096"/>' +
          '<rect x="193" y="60" width="14" height="16" rx="2" fill="#8C9096"/>' +
          '<rect x="124" y="84" width="152" height="244" rx="10" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<rect x="176" y="98" width="48" height="9" rx="4.5" fill="' + shade(c, -0.4) + '"/>' +
          '<rect x="150" y="262" width="100" height="9" rx="2" fill="' + lineC + '"/>' +
          '<rect x="164" y="280" width="72" height="7" rx="2" fill="' + lineC + '" opacity=".6"/>',
        overlay: '<rect x="124" y="84" width="152" height="244" rx="10" fill="url(#gloss)" opacity=".5"/>',
        area: { kind: "block", x: 150, y: 128, w: 100, h: 112 }
      };
    },

    pin: function (c) {
      var dd = shade(c, -0.25);
      return {
        body:
          '<circle cx="200" cy="200" r="136" fill="' + dd + '"/>' +
          '<circle cx="200" cy="196" r="132" fill="' + c + '"/>' +
          '<circle cx="200" cy="196" r="124" fill="none" stroke="' + shade(c, -0.08) + '" stroke-width="2"/>',
        overlay:
          '<path d="M104 140 A112 112 0 0 1 260 92" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".22"/>' +
          '<circle cx="200" cy="196" r="132" fill="url(#gloss)" opacity=".35"/>',
        area: { kind: "block", x: 132, y: 128, w: 136, h: 136 }
      };
    },

    notebook: function (c) {
      var d = shade(c, -0.18);
      var dd = shade(c, -0.32);
      return {
        body:
          '<rect x="296" y="66" width="12" height="270" rx="3" fill="#ECE7DC" stroke="#CFC8B9"/>' +
          '<path d="M300 72 v258 M304 72 v258" stroke="#D8D1C2" stroke-width="1"/>' +
          '<rect x="108" y="56" width="192" height="288" rx="8" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<rect x="108" y="56" width="20" height="288" rx="6" fill="' + d + '"/>' +
          '<rect x="262" y="56" width="11" height="288" fill="' + shade(c, -0.42) + '"/>' +
          '<path d="M228 344 L228 384 L236 376 L244 384 L244 344 Z" fill="#B3542A"/>' +
          '<rect x="140" y="80" width="112" height="1" fill="' + shade(c, 0.12) + '" opacity=".5"/>',
        overlay: '<rect x="128" y="56" width="134" height="288" fill="url(#gloss)" opacity=".18"/>',
        area: { kind: "block", x: 142, y: 136, w: 112, h: 116 }
      };
    },

    pen: function (c) {
      var metal = "#C6C9CE";
      var metalD = "#8A8E95";
      return {
        body:
          '<rect x="34" y="182" width="296" height="38" rx="19" fill="' + c + '" stroke="' + shade(c, -0.3) + '" stroke-width="1.5"/>' +
          '<path d="M330 188 L372 201 L330 214 Z" fill="' + metal + '" stroke="' + metalD + '"/>' +
          '<path d="M372 201 L380 201" stroke="#2B2E33" stroke-width="3" stroke-linecap="round"/>' +
          '<rect x="292" y="182" width="12" height="38" fill="' + metal + '"/>' +
          '<rect x="60" y="166" width="132" height="12" rx="6" fill="' + metal + '" stroke="' + metalD + '"/>' +
          '<rect x="60" y="166" width="14" height="22" rx="4" fill="' + metal + '" stroke="' + metalD + '"/>' +
          '<rect x="26" y="186" width="14" height="30" rx="6" fill="' + metal + '" stroke="' + metalD + '"/>',
        overlay: '<rect x="34" y="186" width="296" height="10" rx="5" fill="#fff" opacity=".18"/>',
        area: { kind: "hstrip", x: 150, y: 189, w: 132, h: 24 }
      };
    },

    shopper: function (c) {
      var d = shade(c, -0.16);
      var dd = shade(c, -0.3);
      return {
        body:
          '<path d="M132 156 C132 54 186 54 186 156" fill="none" stroke="' + d + '" stroke-width="12" stroke-linecap="round"/>' +
          '<path d="M214 156 C214 54 268 54 268 156" fill="none" stroke="' + d + '" stroke-width="12" stroke-linecap="round"/>' +
          '<rect x="96" y="146" width="208" height="230" rx="3" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M96 162 H304" stroke="' + dd + '" stroke-width="1.2" stroke-dasharray="4 3" opacity=".6"/>' +
          '<rect x="126" y="146" width="12" height="22" fill="' + d + '"/><rect x="176" y="146" width="12" height="22" fill="' + d + '"/>' +
          '<rect x="212" y="146" width="12" height="22" fill="' + d + '"/><rect x="262" y="146" width="12" height="22" fill="' + d + '"/>',
        overlay: '<path d="M96 146 L130 146 L118 376 L96 376 Z" fill="#000" opacity=".05"/>',
        area: { kind: "block", x: 142, y: 196, w: 116, h: 132 }
      };
    },

    backpack: function (c) {
      var d = shade(c, -0.12);
      var dd = shade(c, -0.3);
      return {
        body:
          '<path d="M176 92 Q176 54 200 54 Q224 54 224 92" fill="none" stroke="' + dd + '" stroke-width="9" stroke-linecap="round"/>' +
          '<rect x="104" y="86" width="192" height="282" rx="44" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M124 132 Q200 104 276 132" fill="none" stroke="' + dd + '" stroke-width="2" opacity=".6"/>' +
          '<rect x="132" y="232" width="136" height="116" rx="20" fill="' + d + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<path d="M146 254 H254" stroke="' + dd + '" stroke-width="3" stroke-linecap="round"/>' +
          '<rect x="246" y="250" width="12" height="18" rx="3" fill="#B9BCC2"/>' +
          '<rect x="252" y="128" width="10" height="16" rx="3" fill="#B9BCC2"/>',
        overlay: '<rect x="104" y="86" width="40" height="282" rx="20" fill="#000" opacity=".05"/>',
        area: { kind: "block", x: 156, y: 138, w: 88, h: 82 }
      };
    },

    tumbler: function (c) {
      return {
        body:
          '<path d="M140 116 L260 116 L246 352 Q200 362 154 352 Z" fill="' + c + '" stroke="' + shade(c, -0.3) + '" stroke-width="1.5"/>' +
          '<rect x="130" y="84" width="140" height="36" rx="6" fill="#2A2A2D"/>' +
          '<rect x="150" y="70" width="100" height="18" rx="5" fill="#38383C"/>' +
          '<rect x="214" y="72" width="26" height="8" rx="3" fill="#1C1C1F"/>' +
          '<path d="M140 120 L260 120" stroke="#111" stroke-width="2" opacity=".5"/>',
        overlay:
          '<path d="M152 124 L170 124 L166 348 L157 346 Z" fill="#fff" opacity=".16"/>' +
          '<path d="M232 124 L252 124 L242 350 L230 352 Z" fill="#000" opacity=".1"/>',
        area: { kind: "block", x: 168, y: 170, w: 66, h: 96 }
      };
    },

    bottle: function (c) {
      return {
        body:
          '<rect x="164" y="40" width="72" height="46" rx="9" fill="' + shade(c, -0.28) + '"/>' +
          '<path d="M164 54 H236 M164 64 H236 M164 74 H236" stroke="#000" stroke-width="1" opacity=".2"/>' +
          '<rect x="170" y="84" width="60" height="22" rx="4" fill="#B9BCC2"/>' +
          '<path d="M170 106 Q150 116 150 146 L150 352 Q150 372 170 372 L230 372 Q250 372 250 352 L250 146 Q250 116 230 106 Z" fill="' + c + '" stroke="' + shade(c, -0.3) + '" stroke-width="1.5"/>',
        overlay:
          '<rect x="160" y="140" width="14" height="216" rx="7" fill="#fff" opacity=".16"/>' +
          '<rect x="228" y="140" width="14" height="216" rx="7" fill="#000" opacity=".1"/>',
        area: { kind: "block", x: 168, y: 184, w: 64, h: 110 }
      };
    },

    mug: function (c) {
      var dd = shade(c, -0.25);
      return {
        body:
          '<path d="M278 168 C346 168 346 290 278 290" fill="none" stroke="' + dd + '" stroke-width="26"/>' +
          '<path d="M278 168 C340 168 340 290 278 290" fill="none" stroke="' + c + '" stroke-width="18"/>' +
          '<path d="M120 124 L120 318 Q120 334 136 334 L264 334 Q280 334 280 318 L280 124 Z" fill="' + c + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<ellipse cx="200" cy="124" rx="80" ry="13" fill="' + shade(c, -0.12) + '" stroke="' + dd + '" stroke-width="1.5"/>' +
          '<ellipse cx="200" cy="126" rx="70" ry="9" fill="' + shade(c, -0.45) + '"/>',
        overlay:
          '<rect x="132" y="140" width="12" height="180" rx="6" fill="#fff" opacity=".22"/>' +
          '<rect x="256" y="140" width="14" height="180" rx="6" fill="#000" opacity=".08"/>',
        area: { kind: "block", x: 150, y: 164, w: 100, h: 112 }
      };
    }
  };

  /* --------------------------- логотип ---------------------------------- */
  function markPath(cx, cy, s) {
    /* Абстрактный знак-плейсхолдер: ромб с круглым окном и засечкой */
    var r = s / 2;
    var hole = s * 0.17;
    return (
      "M" + cx + " " + (cy - r) +
      " L" + (cx + r) + " " + cy +
      " L" + cx + " " + (cy + r) +
      " L" + (cx - r) + " " + cy + " Z " +
      "M" + (cx + hole) + " " + cy +
      " A" + hole + " " + hole + " 0 1 0 " + (cx - hole) + " " + cy +
      " A" + hole + " " + hole + " 0 1 0 " + (cx + hole) + " " + cy + " Z"
    );
  }

  function logoBlockShapes(a, fill, extraAttr) {
    var s = Math.min(a.w, a.h);
    var cx = a.x + a.w / 2;
    var markSize = s * 0.5;
    var cy = a.y + a.h * 0.4;
    var fs = Math.max(7, s * 0.135);
    return (
      '<path d="' + markPath(cx, cy, markSize) + '" fill="' + fill + '" fill-rule="evenodd" ' + (extraAttr || "") + "/>" +
      '<text x="' + cx + '" y="' + (a.y + a.h * 0.86) + '" text-anchor="middle" font-family="Onest, Inter, Arial, sans-serif" font-weight="800" font-size="' + fs.toFixed(1) + '" letter-spacing="' + (fs * 0.08).toFixed(2) + '" fill="' + fill + '" ' + (extraAttr || "") + ">ВАШ ЛОГО</text>"
    );
  }

  function logoStripShapes(a, fill, extraAttr) {
    var out = "";
    var step = 76;
    var cx = a.x + a.w / 2;
    for (var y = a.y + 30; y < a.y + a.h; y += step) {
      out +=
        '<path d="' + markPath(cx, y - 18, 13) + '" fill="' + fill + '" fill-rule="evenodd" ' + (extraAttr || "") + "/>" +
        '<text x="' + cx + '" y="' + (y + 22) + '" transform="rotate(90 ' + cx + " " + (y + 22) + ')" text-anchor="middle" dominant-baseline="central" font-family="Onest, Inter, Arial, sans-serif" font-weight="800" font-size="10" letter-spacing="1" fill="' + fill + '" ' + (extraAttr || "") + ">ЛОГО</text>";
    }
    return out;
  }

  function logoHStripShapes(a, fill, extraAttr) {
    var cy = a.y + a.h / 2;
    return (
      '<path d="' + markPath(a.x + 10, cy, 15) + '" fill="' + fill + '" fill-rule="evenodd" ' + (extraAttr || "") + "/>" +
      '<text x="' + (a.x + 24) + '" y="' + cy + '" dominant-baseline="central" font-family="Onest, Inter, Arial, sans-serif" font-weight="800" font-size="13" letter-spacing="1.5" fill="' + fill + '" ' + (extraAttr || "") + ">ВАШ ЛОГО</text>"
    );
  }

  function logoShapes(a, fill, extraAttr) {
    if (a.kind === "strip") return logoStripShapes(a, fill, extraAttr);
    if (a.kind === "hstrip") return logoHStripShapes(a, fill, extraAttr);
    return logoBlockShapes(a, fill, extraAttr);
  }

  function imageLogo(a, url, filterAttr) {
    var safe = String(url).replace(/"/g, "&quot;");
    if (a.kind === "strip") {
      var out = "";
      for (var y = a.y + 4; y + a.w <= a.y + a.h; y += a.w + 26) {
        out += '<image href="' + safe + '" x="' + a.x + '" y="' + y + '" width="' + a.w + '" height="' + a.w + '" preserveAspectRatio="xMidYMid meet" ' + filterAttr + "/>";
      }
      return out;
    }
    return '<image href="' + safe + '" x="' + a.x + '" y="' + a.y + '" width="' + a.w + '" height="' + a.h + '" preserveAspectRatio="xMidYMid meet" ' + filterAttr + "/>";
  }

  /* --------------------------- рендер ----------------------------------- */
  function render(shape, opts) {
    opts = opts || {};
    var draw = SHAPES[shape] || SHAPES.tshirt;
    var color = opts.color || "#F4F2EE";
    var method = opts.method || "screen";
    var uid = "mp" + ++uidCounter;
    var parts = draw(color, uid);
    var a = parts.area;

    var defs =
      '<linearGradient id="' + uid + 'gloss" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="' + uid + 'full" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#F4B06A"/><stop offset=".5" stop-color="#E5483A"/><stop offset="1" stop-color="#3D5BD9"/></linearGradient>' +
      '<linearGradient id="' + uid + 'uvhi" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<filter id="' + uid + 'raise" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.4" stdDeviation=".8" flood-color="#000" flood-opacity=".45"/></filter>' +
      '<filter id="' + uid + 'emb" x="-20%" y="-20%" width="140%" height="140%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" result="t"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="t" scale="1.6" result="d"/>' +
      '<feDropShadow in="d" dx="0" dy="1.4" stdDeviation=".7" flood-color="#000" flood-opacity=".5"/></filter>' +
      '<pattern id="' + uid + 'stitch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">' +
      '<rect width="3" height="3" fill="none"/><path d="M0 0 V3" stroke="#000" stroke-opacity=".28" stroke-width="1"/></pattern>';

    var tone = engraveTone(color, shape);
    defs +=
      '<filter id="' + uid + 'engr" x="0" y="0" width="100%" height="100%">' +
      '<feFlood flood-color="' + tone + '" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in"/></filter>';

    var logo = "";
    if (opts.logoUrl) {
      var fAttr = "";
      if (method === "engrave") fAttr = 'filter="url(#' + uid + 'engr)" opacity=".92"';
      else if (method === "embroidery") fAttr = 'filter="url(#' + uid + 'emb)"';
      else if (method === "uv") fAttr = 'filter="url(#' + uid + 'raise)"';
      logo = imageLogo(a, opts.logoUrl, fAttr);
      if (method === "uv" && a.kind === "block") {
        logo += '<rect x="' + a.x + '" y="' + a.y + '" width="' + a.w + '" height="' + a.h * 0.45 + '" fill="url(#' + uid + 'uvhi)" opacity=".35"/>';
      }
    } else if (method === "screen") {
      logo = logoShapes(a, contrastInk(color), "");
    } else if (method === "dtf") {
      logo = logoShapes(a, "url(#" + uid + "full)", "");
    } else if (method === "uv") {
      logo =
        '<g filter="url(#' + uid + 'raise)">' + logoShapes(a, "url(#" + uid + "full)", "") + "</g>" +
        logoShapes(a, "url(#" + uid + "uvhi)", 'opacity=".55"');
    } else if (method === "engrave") {
      logo = logoShapes(a, tone, 'opacity=".95"');
    } else if (method === "embroidery") {
      var th = threadColor(color);
      logo =
        '<g filter="url(#' + uid + 'emb)">' + logoShapes(a, th, 'stroke="' + shade(th, -0.25) + '" stroke-width=".8"') + "</g>" +
        logoShapes(a, "url(#" + uid + "stitch)", "");
    } else {
      logo = logoShapes(a, contrastInk(color), "");
    }

    if (a.transform) logo = '<g transform="' + a.transform + '">' + logo + "</g>";

    var overlay = (parts.overlay || "").replace(/url\(#gloss\)/g, "url(#" + uid + "gloss)");
    var label = opts.label ? ' role="img" aria-label="' + String(opts.label).replace(/"/g, "&quot;") + '"' : ' aria-hidden="true"';

    var svg = (
      '<svg class="mp-svg" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg"' + label + ">" +
      "<defs>" + defs + "</defs>" +
      '<ellipse cx="200" cy="388" rx="130" ry="7" fill="#000" opacity=".28"/>' +
      parts.body + logo + overlay +
      "</svg>"
    );
    /* lite: мелкие превью без фильтров — браузеру дешевле отрисовать */
    if (opts.lite) svg = svg.replace(/ filter="url\(#[^)]+\)"/g, "");
    return svg;
  }

  window.MerchPreview = {
    render: render,
    shade: shade,
    mix: mix,
    lum: lum,
    contrastInk: contrastInk,
    shapes: Object.keys(SHAPES)
  };
})();
