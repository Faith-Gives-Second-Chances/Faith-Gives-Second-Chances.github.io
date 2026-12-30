(function () {
  "use strict";

  var PLACEHOLDER_URL = "YOUR_SUPABASE_URL";
  var PLACEHOLDER_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";
  var MEMBERS_PAGE = "members.html";
  var LOGIN_PAGE = "login.html";
  var RESET_PAGE = "reset-password.html";

  function config() {
    return window.F2C_AUTH_CONFIG || {};
  }

  function publicKey() {
    var cfg = config();
    return cfg.SUPABASE_PUBLISHABLE_KEY || cfg.SUPABASE_ANON_KEY || "";
  }

  function isConfigured() {
    var url = String(config().SUPABASE_URL || "").trim();
    var key = String(publicKey()).trim();
    if (!url || !key) return false;
    if (url === PLACEHOLDER_URL || key === PLACEHOLDER_KEY) return false;
    if (/YOUR_SUPABASE/i.test(url) || /YOUR_SUPABASE/i.test(key)) return false;
    if (/sb_secret_/i.test(key) || /service_role/i.test(key)) return false;
    return /^https:\/\/.+\.supabase\.co\/?$/i.test(url) || /^https:\/\/.+/i.test(url);
  }

  function pageName() {
    var path = window.location.pathname.split("/").pop();
    return path || "index.html";
  }

  function siteUrl(file) {
    return new URL(file, window.location.href).href;
  }

  function safeNext(value) {
    if (!value) return MEMBERS_PAGE;
    if (/^[a-z0-9._-]+\.html$/i.test(value)) return value;
    return MEMBERS_PAGE;
  }

  function showMessage(el, text, kind) {
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
    el.className = "form-message" + (kind ? " " + kind : "");
  }

  function setBusy(form, busy) {
    if (!form) return;
    var button = form.querySelector("button[type=submit]");
    if (button) button.disabled = !!busy;
    Array.prototype.forEach.call(form.elements, function (field) {
      if (field.tagName === "INPUT") field.readOnly = !!busy;
    });
  }

  function friendlyError(error) {
    var message = (error && error.message) || "Something went wrong. Please try again.";
    if (/invalid login credentials/i.test(message)) {
      return "That email or password did not match. Please try again.";
    }
    if (/email not confirmed/i.test(message)) {
      return "Please open the confirmation link in your email, then log in.";
    }
    if (/user already registered/i.test(message)) {
      return "That email already has an account. Please log in, or use Forgot password.";
    }
    if (/password/i.test(message) && /least|short|weak/i.test(message)) {
      return "Please choose a password with at least 8 characters.";
    }
    if (/rate limit|too many/i.test(message)) {
      return "Too many tries just now. Please wait a few minutes and try again.";
    }
    return message;
  }

  var client = null;

  function getClient() {
    if (client) return client;
    if (!isConfigured() || !window.supabase || !window.supabase.createClient) return null;
    client = window.supabase.createClient(config().SUPABASE_URL.trim(), publicKey().trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    return client;
  }

  function updateNav(session) {
    var signedIn = !!(session && session.user);
    document.querySelectorAll("[data-auth-guest]").forEach(function (el) {
      el.hidden = signedIn;
    });
    document.querySelectorAll("[data-auth-member]").forEach(function (el) {
      el.hidden = !signedIn;
    });
  }

  function bindLogout() {
    document.querySelectorAll("[data-logout]").forEach(function (el) {
      el.addEventListener("click", function (event) {
        event.preventDefault();
        var supabase = getClient();
        if (!supabase) {
          window.location.href = LOGIN_PAGE;
          return;
        }
        supabase.auth.signOut().finally(function () {
          window.location.href = "index.html";
        });
      });
    });
  }

  function requireSetup(form, messageEl) {
    if (isConfigured() && getClient()) return true;
    if (form) {
      Array.prototype.forEach.call(form.elements, function (field) {
        field.disabled = true;
      });
    }
    showMessage(
      messageEl,
      "Member login is not connected yet. The ministry still needs to paste the public Supabase settings into assets/auth-config.js.",
      "error"
    );
    return false;
  }

  function passwordProblem(password, confirm) {
    if (!password || password.length < 8) {
      return "Please choose a password with at least 8 characters.";
    }
    if (typeof confirm === "string" && password !== confirm) {
      return "The two passwords do not match.";
    }
    return "";
  }

  async function currentSession() {
    var supabase = getClient();
    if (!supabase) return null;
    var result = await supabase.auth.getSession();
    return result.data && result.data.session ? result.data.session : null;
  }

  function renderMembersContent(headingEl, bodyEl, row) {
    headingEl.textContent = (row && row.heading) || "Welcome";
    bodyEl.replaceChildren();
    var text = (row && row.body) || "Members content will appear here.";
    text.split(/\n\s*\n/).forEach(function (block) {
      var p = document.createElement("p");
      p.textContent = block.trim();
      if (p.textContent) bodyEl.appendChild(p);
    });
  }

  async function loadMembersContent() {
    var headingEl = document.getElementById("members-heading");
    var bodyEl = document.getElementById("members-body");
    var statusEl = document.getElementById("members-status");
    var supabase = getClient();
    if (!headingEl || !bodyEl || !supabase) return;

    var result = await supabase
      .from("members_content")
      .select("heading, body")
      .eq("id", 1)
      .maybeSingle();

    if (result.error) {
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent =
          "Signed in, but the members notes could not be loaded yet. After the SQL setup step, refresh this page.";
      }
      headingEl.textContent = "Welcome";
      bodyEl.replaceChildren();
      return;
    }

    if (statusEl) statusEl.hidden = true;
    renderMembersContent(headingEl, bodyEl, result.data);
  }

  async function guardMembersPage() {
    var session = await currentSession();
    if (!session) {
      window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(MEMBERS_PAGE));
      return;
    }
    var gate = document.getElementById("members-gate");
    var content = document.getElementById("members-content");
    if (gate) gate.hidden = true;
    if (content) content.hidden = false;
    var emailEl = document.getElementById("members-email");
    if (emailEl && session.user && session.user.email) {
      emailEl.textContent = session.user.email;
    }
    await loadMembersContent();
  }

  async function initLogin() {
    var form = document.getElementById("login-form");
    var messageEl = document.getElementById("form-message");
    var params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "1") {
      showMessage(messageEl, "Your password was updated. Please log in with the new password.", "ok");
    }
    if (!requireSetup(form, messageEl)) return;

    var session = await currentSession();
    if (session) {
      window.location.replace(safeNext(params.get("next")));
      return;
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      showMessage(messageEl, "");
      var email = form.email.value.trim();
      var password = form.password.value;
      if (!email || !password) {
        showMessage(messageEl, "Please enter your email and password.", "error");
        return;
      }
      setBusy(form, true);
      var result = await getClient().auth.signInWithPassword({ email: email, password: password });
      setBusy(form, false);
      if (result.error) {
        showMessage(messageEl, friendlyError(result.error), "error");
        return;
      }
      window.location.href = safeNext(params.get("next"));
    });
  }

  async function initRegister() {
    var form = document.getElementById("register-form");
    var messageEl = document.getElementById("form-message");
    if (!requireSetup(form, messageEl)) return;

    var session = await currentSession();
    if (session) {
      window.location.replace(MEMBERS_PAGE);
      return;
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      showMessage(messageEl, "");
      var email = form.email.value.trim();
      var password = form.password.value;
      var confirm = form.confirm.value;
      var problem = passwordProblem(password, confirm);
      if (!email) {
        showMessage(messageEl, "Please enter your email.", "error");
        return;
      }
      if (problem) {
        showMessage(messageEl, problem, "error");
        return;
      }
      setBusy(form, true);
      var result = await getClient().auth.signUp({
        email: email,
        password: password,
        options: { emailRedirectTo: siteUrl(MEMBERS_PAGE) }
      });
      setBusy(form, false);
      if (result.error) {
        showMessage(messageEl, friendlyError(result.error), "error");
        return;
      }
      if (result.data && result.data.session) {
        window.location.href = MEMBERS_PAGE;
        return;
      }
      form.hidden = true;
      showMessage(
        messageEl,
        "Please check your email and open the confirmation link. Then come back and log in.",
        "ok"
      );
    });
  }

  async function initForgot() {
    var form = document.getElementById("forgot-form");
    var messageEl = document.getElementById("form-message");
    if (!requireSetup(form, messageEl)) return;

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      showMessage(messageEl, "");
      var email = form.email.value.trim();
      if (!email) {
        showMessage(messageEl, "Please enter your email.", "error");
        return;
      }
      setBusy(form, true);
      var result = await getClient().auth.resetPasswordForEmail(email, {
        redirectTo: siteUrl(RESET_PAGE)
      });
      setBusy(form, false);
      if (result.error) {
        showMessage(messageEl, friendlyError(result.error), "error");
        return;
      }
      form.hidden = true;
      showMessage(
        messageEl,
        "If that email has an account, a reset link is on the way. Please check your inbox and spam folder.",
        "ok"
      );
    });
  }

  async function initReset() {
    var form = document.getElementById("reset-form");
    var messageEl = document.getElementById("form-message");
    if (!requireSetup(form, messageEl)) return;

    var supabase = getClient();
    var ready = false;

    function allowReset() {
      ready = true;
      form.hidden = false;
    }

    supabase.auth.onAuthStateChange(function (event, session) {
      if (event === "PASSWORD_RECOVERY" || (session && session.user && pageName() === RESET_PAGE)) {
        allowReset();
      }
    });

    var session = await currentSession();
    var hash = window.location.hash || "";
    var search = window.location.search || "";
    var looksLikeRecovery = /type=recovery/i.test(hash) || /type=recovery/i.test(search) || /access_token=/i.test(hash);
    if (!session && looksLikeRecovery) {
      for (var i = 0; i < 10 && !session; i += 1) {
        await new Promise(function (resolve) { setTimeout(resolve, 150); });
        session = await currentSession();
      }
    }
    if (session || looksLikeRecovery) {
      allowReset();
    } else {
      form.hidden = true;
      showMessage(
        messageEl,
        "This reset link is missing or has expired. Please request a new one from the Forgot password page.",
        "error"
      );
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!ready) return;
      showMessage(messageEl, "");
      var password = form.password.value;
      var confirm = form.confirm.value;
      var problem = passwordProblem(password, confirm);
      if (problem) {
        showMessage(messageEl, problem, "error");
        return;
      }
      setBusy(form, true);
      var result = await supabase.auth.updateUser({ password: password });
      setBusy(form, false);
      if (result.error) {
        showMessage(messageEl, friendlyError(result.error), "error");
        return;
      }
      await supabase.auth.signOut();
      window.location.href = LOGIN_PAGE + "?reset=1";
    });
  }

  async function start() {
    bindLogout();
    var supabase = getClient();
    var session = null;

    if (supabase) {
      supabase.auth.onAuthStateChange(function (event, nextSession) {
        updateNav(nextSession);
        if (event === "PASSWORD_RECOVERY" && pageName() !== RESET_PAGE) {
          window.location.replace(RESET_PAGE + window.location.hash);
        }
      });
      session = await currentSession();
    }

    updateNav(session);

    var page = document.body.getAttribute("data-page");
    if (page === "members") {
      if (!isConfigured()) {
        window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(MEMBERS_PAGE));
        return;
      }
      await guardMembersPage();
    } else if (page === "login") {
      await initLogin();
    } else if (page === "register") {
      await initRegister();
    } else if (page === "forgot") {
      await initForgot();
    } else if (page === "reset") {
      await initReset();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
