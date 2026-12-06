/* ==========================================================================
   ЗАГРУЗЧИК ДАННЫХ САЙТА
   --------------------------------------------------------------------------
   Все цены, карточки товаров, категории, контакты и реквизиты лежат в файле
   data.json. Этот файл загружает сайт при каждом открытии: адрес получает
   метку ?v=<время>, поэтому браузер не берёт старую копию из кэша.

   Менять данные удобнее через админ-панель: admin.html (пароль и настройки GitHub — в начале скрипта admin.html).
   Вручную можно править data.json. Важно: он должен оставаться корректным JSON
   (без комментариев, с двойными кавычками и без висячих запятых).

   Сайт открывается только с веб-сервера или локального сервера. Двойной клик
   по index.html (адрес file://) браузер не даст загрузить data.json.
   ========================================================================== */
(function () {
  "use strict";

  function showError(message) {
    var el = document.getElementById("toast");
    if (el) {
      el.textContent = message;
      el.classList.add("is-on");
    }
  }

  fetch("data.json?v=" + Date.now(), { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("data.json: HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      window.SITE_CONFIG = data;
      var script = document.createElement("script");
      script.src = "js/app.js";
      document.body.appendChild(script);
    })
    .catch(function (err) {
      console.error("Не удалось загрузить данные сайта:", err);
      showError("Не удалось загрузить данные. Откройте сайт через веб-сервер.");
    });
})();
