(function () {
  "use strict";

  var PHASES = [
    { number: 1, title: "Identity in Christ" },
    { number: 2, title: "Brokenness, responsibility and healing" },
    { number: 3, title: "A new life through Christ" },
    { number: 4, title: "Discipleship, service and purpose" }
  ];

  var client = null;
  var started = false;

  function config() {
    return window.F2C_AUTH_CONFIG || {};
  }

  function publicKey() {
    var cfg = config();
    return cfg.SUPABASE_PUBLISHABLE_KEY || cfg.SUPABASE_ANON_KEY || "";
  }

  function getClient() {
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) return null;
    var url = String(config().SUPABASE_URL || "").trim();
    var key = String(publicKey()).trim();
    if (!url || !key) return null;
    client = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    return client;
  }

  function missingRelation(error) {
    var message = ((error && error.message) || "") + " " + ((error && error.code) || "");
    return /could not find the table|schema cache|does not exist|PGRST205|42P01/i.test(message);
  }

  function pageName() {
    return document.body.getAttribute("data-page") || "";
  }

  function waitForVisible(id) {
    return new Promise(function (resolve) {
      var el = document.getElementById(id);
      if (!el) {
        resolve(null);
        return;
      }
      if (!el.hidden) {
        resolve(el);
        return;
      }
      var observer = new MutationObserver(function () {
        if (!el.hidden) {
          observer.disconnect();
          resolve(el);
        }
      });
      observer.observe(el, { attributes: true, attributeFilter: ["hidden"] });
    });
  }

  function draftBadge() {
    var badge = document.createElement("p");
    badge.className = "status";
    badge.textContent = "Sample draft for review";
    return badge;
  }

  async function currentSession() {
    var supabase = getClient();
    if (!supabase) return null;
    var result = await supabase.auth.getSession();
    return result.data && result.data.session ? result.data.session : null;
  }

  async function tablesReady() {
    var supabase = getClient();
    if (!supabase) return false;
    var probe = await supabase.from("the_way_lessons").select("id").limit(1);
    if (probe.error && missingRelation(probe.error)) return false;
    return !probe.error;
  }

  function completedSet(rows) {
    var set = {};
    (rows || []).forEach(function (row) {
      set[row.lesson_id] = row.completed_at || true;
    });
    return set;
  }

  function renderProgress(container, completedCount, total) {
    container.replaceChildren();
    var label = document.createElement("p");
    label.id = "the-way-progress-label";
    label.textContent = completedCount + " of " + total + " lessons complete";
    var bar = document.createElement("div");
    bar.className = "the-way-progress-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(total));
    bar.setAttribute("aria-valuenow", String(completedCount));
    var fill = document.createElement("span");
    fill.style.width = (total ? Math.round((completedCount / total) * 100) : 0) + "%";
    bar.appendChild(fill);
    container.appendChild(label);
    container.appendChild(bar);
  }

  function renderOverview(root, lessons, done) {
    var overview = root.querySelector("#the-way-overview");
    var lessonBox = root.querySelector("#the-way-lesson");
    overview.hidden = false;
    lessonBox.hidden = true;
    overview.replaceChildren();

    PHASES.forEach(function (phase) {
      var wrap = document.createElement("section");
      wrap.className = "the-way-phase";
      var heading = document.createElement("h3");
      heading.textContent = "Phase " + phase.number + " | " + phase.title;
      wrap.appendChild(heading);
      var months = document.createElement("div");
      months.className = "the-way-months";
      lessons.filter(function (lesson) {
        return lesson.phase_number === phase.number;
      }).forEach(function (lesson) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "the-way-month";
        button.setAttribute("data-month", String(lesson.month_number));
        var kicker = document.createElement("span");
        kicker.className = "kicker";
        kicker.textContent = "Month " + lesson.month_number;
        var title = document.createElement("strong");
        title.textContent = lesson.title;
        var status = document.createElement("span");
        status.className = "status";
        status.textContent = done[lesson.id] ? "Complete" : "Open lesson";
        button.appendChild(kicker);
        button.appendChild(title);
        button.appendChild(status);
        button.addEventListener("click", function () {
          renderLesson(root, lesson, lessons, done);
        });
        months.appendChild(button);
      });
      wrap.appendChild(months);
      overview.appendChild(wrap);
    });
  }

  function renderLesson(root, lesson, lessons, done) {
    var overview = root.querySelector("#the-way-overview");
    var lessonBox = root.querySelector("#the-way-lesson");
    overview.hidden = true;
    lessonBox.hidden = false;
    lessonBox.replaceChildren();

    var back = document.createElement("button");
    back.type = "button";
    back.className = "button";
    back.textContent = "Back to The Way";
    back.addEventListener("click", function () {
      renderOverview(root, lessons, done);
    });
    lessonBox.appendChild(back);
    lessonBox.appendChild(draftBadge());

    var kicker = document.createElement("p");
    kicker.className = "kicker";
    kicker.textContent = "Month " + lesson.month_number + " · Phase " + lesson.phase_number + " | " + lesson.phase_title;
    lessonBox.appendChild(kicker);

    var title = document.createElement("h3");
    title.textContent = lesson.title;
    lessonBox.appendChild(title);

    var verse = document.createElement("blockquote");
    verse.className = "verse";
    verse.textContent = lesson.scripture_text;
    var cite = document.createElement("cite");
    cite.textContent = lesson.scripture_ref;
    verse.appendChild(cite);
    lessonBox.appendChild(verse);

    var teaching = document.createElement("p");
    teaching.textContent = lesson.teaching;
    lessonBox.appendChild(teaching);

    var promptHeading = document.createElement("h3");
    promptHeading.textContent = "Reflection";
    lessonBox.appendChild(promptHeading);
    var note = document.createElement("p");
    note.className = "muted";
    note.textContent = "These prompts are for private reflection. Written answers are not saved.";
    lessonBox.appendChild(note);
    var list = document.createElement("ol");
    list.className = "the-way-prompts";
    (lesson.reflection_prompts || []).forEach(function (prompt) {
      var item = document.createElement("li");
      item.textContent = prompt;
      list.appendChild(item);
    });
    lessonBox.appendChild(list);

    var action = document.createElement("div");
    action.className = "callout";
    var actionTitle = document.createElement("strong");
    actionTitle.textContent = "Action step";
    var actionText = document.createElement("p");
    actionText.textContent = lesson.action_step;
    action.appendChild(actionTitle);
    action.appendChild(actionText);
    lessonBox.appendChild(action);

    var status = document.createElement("p");
    status.id = "the-way-lesson-status";
    status.className = "form-message";
    status.hidden = true;
    lessonBox.appendChild(status);

    if (done[lesson.id]) {
      var complete = document.createElement("p");
      complete.className = "status";
      complete.textContent = "Complete";
      lessonBox.appendChild(complete);
    } else {
      var mark = document.createElement("button");
      mark.type = "button";
      mark.className = "button";
      mark.id = "the-way-mark-complete";
      mark.textContent = "Mark lesson complete";
      mark.addEventListener("click", async function () {
        mark.disabled = true;
        var session = await currentSession();
        if (!session) {
          status.hidden = false;
          status.className = "form-message error";
          status.textContent = "Please log in again.";
          mark.disabled = false;
          return;
        }
        var result = await getClient().from("the_way_progress").insert({
          user_id: session.user.id,
          lesson_id: lesson.id
        });
        if (result.error && !/duplicate|unique/i.test(result.error.message || "")) {
          status.hidden = false;
          status.className = "form-message error";
          status.textContent = "This lesson could not be marked complete. Please try again.";
          mark.disabled = false;
          return;
        }
        done[lesson.id] = true;
        var completedCount = lessons.filter(function (item) { return done[item.id]; }).length;
        renderProgress(root.querySelector("#the-way-progress"), completedCount, lessons.length);
        renderLesson(root, lesson, lessons, done);
      });
      lessonBox.appendChild(mark);
    }

    lessonBox.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadMemberWay() {
    var root = document.getElementById("the-way");
    if (!root) return;
    var ready = await tablesReady();
    if (!ready) {
      root.hidden = true;
      return;
    }

    var session = await currentSession();
    if (!session) {
      root.hidden = true;
      return;
    }

    var supabase = getClient();
    var lessonsResult = await supabase
      .from("the_way_lessons")
      .select("id, month_number, phase_number, phase_title, title, scripture_ref, scripture_text, teaching, reflection_prompts, action_step, sort_order")
      .order("sort_order", { ascending: true });
    var progressResult = await supabase
      .from("the_way_progress")
      .select("lesson_id, completed_at")
      .eq("user_id", session.user.id);

    if (lessonsResult.error || progressResult.error) {
      if (missingRelation(lessonsResult.error) || missingRelation(progressResult.error)) {
        root.hidden = true;
        return;
      }
      root.hidden = true;
      return;
    }

    var lessons = lessonsResult.data || [];
    if (!lessons.length) {
      root.hidden = true;
      return;
    }

    var done = completedSet(progressResult.data);
    root.hidden = false;
    root.replaceChildren();
    var heading = document.createElement("h2");
    heading.textContent = "The Way";
    root.appendChild(heading);
    root.appendChild(draftBadge());
    var intro = document.createElement("p");
    intro.textContent = "A twelve-month walk of following Jesus, grouped into the four phases of The Way. Open a lesson, read the Scripture, reflect, and take the action step. This sample is for encouragement. It is not medical or counseling advice.";
    root.appendChild(intro);

    var progress = document.createElement("div");
    progress.id = "the-way-progress";
    progress.className = "the-way-progress";
    root.appendChild(progress);
    renderProgress(progress, lessons.filter(function (lesson) { return done[lesson.id]; }).length, lessons.length);

    var overview = document.createElement("div");
    overview.id = "the-way-overview";
    overview.className = "the-way-phases";
    root.appendChild(overview);

    var lessonBox = document.createElement("article");
    lessonBox.id = "the-way-lesson";
    lessonBox.className = "section-card the-way-lesson";
    lessonBox.hidden = true;
    root.appendChild(lessonBox);

    renderOverview(root, lessons, done);
  }

  function roleLabel(profile) {
    if (!profile) return "Member";
    if (profile.role === "admin" && !profile.assigned_role) return "Admin";
    return profile.assigned_role ? profile.assigned_role.replace(/_/g, " ") : "Member";
  }

  async function loadAdminWay() {
    var root = document.getElementById("the-way-admin");
    if (!root) return;
    var ready = await tablesReady();
    if (!ready) {
      root.hidden = true;
      return;
    }

    var supabase = getClient();
    var lessonsResult = await supabase
      .from("the_way_lessons")
      .select("id, month_number, title")
      .order("month_number", { ascending: true });
    var progressResult = await supabase
      .from("the_way_progress")
      .select("user_id, lesson_id, completed_at");
    var profilesResult = await supabase
      .from("member_profiles")
      .select("user_id, email, full_name, role, assigned_role, profile_complete")
      .order("email");

    if (lessonsResult.error || progressResult.error || profilesResult.error) {
      root.hidden = true;
      return;
    }

    var lessons = lessonsResult.data || [];
    var progress = progressResult.data || [];
    var profiles = (profilesResult.data || []).filter(function (profile) {
      return profile.profile_complete && (profile.role === "admin" || profile.assigned_role);
    });

    root.hidden = false;
    root.replaceChildren();
    var heading = document.createElement("h2");
    heading.textContent = "The Way progress";
    root.appendChild(heading);
    root.appendChild(draftBadge());
    var intro = document.createElement("p");
    intro.textContent = "Completion only. Written reflections are not stored.";
    root.appendChild(intro);

    if (!profiles.length) {
      var empty = document.createElement("p");
      empty.textContent = "No approved members to show yet.";
      root.appendChild(empty);
      return;
    }

    var byUser = {};
    progress.forEach(function (row) {
      if (!byUser[row.user_id]) byUser[row.user_id] = {};
      byUser[row.user_id][row.lesson_id] = row.completed_at;
    });

    var table = document.createElement("table");
    table.className = "admin-table";
    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    ["Member", "Progress", "Completed months"].forEach(function (label) {
      var th = document.createElement("th");
      th.textContent = label;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    profiles.forEach(function (profile) {
      var done = byUser[profile.user_id] || {};
      var completedMonths = lessons.filter(function (lesson) { return done[lesson.id]; }).map(function (lesson) {
        return "Month " + lesson.month_number;
      });
      var tr = document.createElement("tr");
      var nameTd = document.createElement("td");
      nameTd.textContent = (profile.full_name || "Member") + " · " + roleLabel(profile);
      var progressTd = document.createElement("td");
      progressTd.textContent = completedMonths.length + " of " + lessons.length;
      var monthsTd = document.createElement("td");
      monthsTd.textContent = completedMonths.length ? completedMonths.join(", ") : "None yet";
      tr.appendChild(nameTd);
      tr.appendChild(progressTd);
      tr.appendChild(monthsTd);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    root.appendChild(table);
  }

  async function start() {
    if (started) return;
    started = true;
    var page = pageName();
    if (page === "members") {
      var content = await waitForVisible("members-content");
      if (content) await loadMemberWay();
    } else if (page === "admin") {
      var admin = await waitForVisible("admin-content");
      if (admin) await loadAdminWay();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
