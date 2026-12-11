(function () {
  var C = window.TJ_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---- UTM / click-id capture (kept for the lead form) ----
  var params = new URLSearchParams(location.search);
  ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"].forEach(function (k) {
    if (params.get(k)) { try { sessionStorage.setItem("tj_" + k, params.get(k)); } catch (e) {} }
  });
  function attribution() {
    var o = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"].forEach(function (k) {
      try { var v = sessionStorage.getItem("tj_" + k); if (v) o[k] = v; } catch (e) {}
    });
    return o;
  }

  // ---- Tracking (only if IDs are set) ----
  if (C.metaPixelId) {
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq("init", C.metaPixelId); fbq("track", "PageView");
  }
  if (C.googleTagId) {
    var g = document.createElement("script"); g.async = true;
    g.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(C.googleTagId);
    document.head.appendChild(g);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date()); gtag("config", C.googleTagId);
  }
  function track(evt, data) {
    if (window.fbq) fbq("track", evt, data || {});
    if (window.gtag) gtag("event", evt === "Lead" ? "generate_lead" : evt === "InitiateCheckout" ? "begin_checkout" : evt, data || {});
  }

  // ---- Fill config-driven content ----
  $$(".js-picktime").forEach(function (el) { if (C.pickTime) el.textContent = C.pickTime; });
  $("#yr").textContent = new Date().getFullYear();

  if (C.recordUrl) { var r = $(".js-record"); r.hidden = false; $("a", r).href = C.recordUrl; }

  if (C.receipts && C.receipts.length) {
    $(".js-receipts").hidden = false;
    $("#receipts").innerHTML = C.receipts.map(function (x) {
      return '<figure><img loading="lazy" src="' + esc(x.src) + '" alt="' + esc(x.caption || "Winning slip") + '">' +
        (x.caption ? "<figcaption>" + esc(x.caption) + "</figcaption>" : "") + "</figure>";
    }).join("");
  }

  if (C.testimonials && C.testimonials.length) {
    $(".js-testimonials").hidden = false;
    $("#quotes").innerHTML = C.testimonials.map(function (t) {
      return '<div class="card quote">' +
        (t.video ? '<video src="' + esc(t.video) + '" controls playsinline preload="metadata"></video>' : "") +
        (t.text ? "<p>“" + esc(t.text) + "”</p>" : "") +
        "<b>" + esc(t.name) + "</b>" + (t.detail ? "<small>" + esc(t.detail) + "</small>" : "") + "</div>";
    }).join("");
  }

  // ---- Checkout buttons ----
  $$(".js-checkout").forEach(function (a) {
    var url = C.checkout && C.checkout[a.dataset.plan];
    if (url) { a.href = url; a.addEventListener("click", function () { track("InitiateCheckout", { content_name: a.dataset.plan }); }); }
  });

  // ---- Monthly / annual toggle ----
  $$(".toggle button").forEach(function (b) {
    b.addEventListener("click", function () {
      $$(".toggle button").forEach(function (x) { x.classList.toggle("on", x === b); });
      var annual = b.dataset.bill === "annual";
      $$(".js-bill-annual").forEach(function (el) { el.hidden = !annual; });
      $$(".js-bill-monthly").forEach(function (el) { el.hidden = annual; });
    });
  });

  // ---- Lead form ----
  var form = $("#leadForm"), msg = $("#formMsg");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    msg.textContent = "";
    var fd = new FormData(form);
    var name = (fd.get("first_name") || "").trim();
    var email = (fd.get("email") || "").trim();
    var phone = (fd.get("phone") || "").replace(/[^\d+]/g, "");
    var sms = fd.get("sms_consent") === "yes";
    if (!name) return fail("Add your first name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Check your email address.");
    if (sms && phone.replace(/\D/g, "").length < 10) return fail("Add a valid mobile number for texts.");
    if (phone && !sms) return fail("Check the box to get the play by text, or clear the phone number.");
    if (fd.get("age_21") !== "yes") return fail("You must be 21 or older.");

    var payload = Object.assign({
      first_name: name, email: email, phone: sms ? phone : "", sms_consent: sms ? "yes" : "no",
      sms_consent_text: sms ? $(".consent span").innerText : "",
      age_21: "yes", page: location.href, submitted_at: new Date().toISOString(), user_agent: navigator.userAgent
    }, attribution());

    var btn = $("button[type=submit]", form); btn.disabled = true; btn.textContent = "Sending…";
    var done = function () {
      track("Lead");
      form.hidden = true; $("#thanks").hidden = false;
      $$(".js-if-phone").forEach(function (el) { el.hidden = !sms; });
      try { localStorage.setItem("tj_lead", "1"); } catch (e) {}
    };
    if (!C.leadEndpoint) { console.warn("TJ: leadEndpoint not set; lead not sent", payload); return done(); }
    var body = new URLSearchParams(payload);
    fetch(C.leadEndpoint, { method: "POST", mode: "no-cors", body: body }).then(done, function () {
      btn.disabled = false; btn.textContent = "Send me the free play"; fail("Something went wrong. Try again.");
    });
  });
  function fail(t) { msg.textContent = t; return false; }

  // ---- Hide sticky CTA while the form is on screen ----
  var sticky = $(".sticky-cta");
  if ("IntersectionObserver" in window && sticky) {
    new IntersectionObserver(function (es) { sticky.classList.toggle("hide", es[0].isIntersecting); }, { threshold: .2 }).observe($("#free"));
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
})();
