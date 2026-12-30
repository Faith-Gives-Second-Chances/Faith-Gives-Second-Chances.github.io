(function () {
  "use strict";

  var NOTICE = "Do not enter medical, addiction, legal, or case information. Private client records belong in a separate offline system.";

  function config() {
    return window.F2C_AUTH_CONFIG || {};
  }

  function client() {
    if (!window.supabase || !window.supabase.createClient) return null;
    var cfg = config();
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) return null;
    if (!window.__f2cRelationshipsClient) {
      window.__f2cRelationshipsClient = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
    }
    return window.__f2cRelationshipsClient;
  }

  function el(tag, text) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function show(id, text, kind) {
    var box = document.getElementById(id);
    if (!box) return;
    box.hidden = !text;
    box.textContent = text || "";
    box.className = "form-message" + (kind ? " " + kind : "");
  }

  async function sessionUser() {
    var supabase = client();
    if (!supabase) return null;
    var result = await supabase.auth.getSession();
    return result.data && result.data.session ? result.data.session.user : null;
  }

  async function renderAdmin() {
    var root = document.getElementById("relationships-admin");
    var supabase = client();
    if (!root || !supabase) return;
    var profiles = await supabase.from("member_profiles").select("user_id, email, full_name, assigned_role, role").order("email");
    var matches = await supabase.from("mentor_matches").select("id, client_id, mentor_id, status").eq("status", "active");
    var settings = await supabase.from("mentor_settings").select("mentor_id, capacity, available");
    var links = await supabase.from("family_links").select("id, family_id, client_id, family_name, client_name, status");
    var forms = await supabase.from("form_forms").select("id, slug, title, notice").order("title");
    var fields = await supabase.from("form_fields").select("id, form_id, label, audience, sort_order").order("sort_order");
    if (profiles.error || matches.error || links.error || forms.error || fields.error) {
      root.replaceChildren(el("p", "Relationship tools could not be loaded. Apply supabase/relationships-forms.sql, then refresh."));
      return;
    }
    var people = profiles.data || [];
    function nameOf(id) {
      var row = people.find(function (item) { return item.user_id === id; });
      return row ? (row.full_name || row.email) : "Member";
    }
    root.replaceChildren();

    var matchBox = el("div");
    matchBox.id = "mentor-match-admin";
    matchBox.appendChild(el("h2", "Mentor matching"));
    matchBox.appendChild(el("p", "Assign one primary mentor to a client. A match lets those two people message each other. Ending the match removes that messaging access."));
    var clients = people.filter(function (row) { return row.assigned_role === "client"; });
    var mentors = people.filter(function (row) { return row.assigned_role === "mentor"; });
    clients.forEach(function (person) {
      var card = el("article");
      card.className = "admin-card";
      var current = (matches.data || []).find(function (row) { return row.client_id === person.user_id; });
      card.appendChild(el("p", (person.full_name || person.email) + (current ? " · Mentor: " + nameOf(current.mentor_id) : " · No primary mentor")));
      var select = document.createElement("select");
      var blank = document.createElement("option");
      blank.value = "";
      blank.textContent = "Choose a mentor";
      select.appendChild(blank);
      mentors.forEach(function (mentor) {
        var option = document.createElement("option");
        option.value = mentor.user_id;
        option.textContent = mentor.full_name || mentor.email;
        select.appendChild(option);
      });
      var save = el("button", current ? "Change mentor" : "Assign mentor");
      save.type = "button";
      save.className = "button";
      save.addEventListener("click", async function () {
        if (!select.value) return;
        if (current) {
          var ended = await supabase.from("mentor_matches").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", current.id);
          if (ended.error) {
            show("admin-status", ended.error.message, "error");
            return;
          }
        }
        var added = await supabase.from("mentor_matches").insert({ client_id: person.user_id, mentor_id: select.value, status: "active" });
        if (added.error) show("admin-status", added.error.message, "error");
        else {
          show("admin-status", "Mentor match saved.", "ok");
          await renderAdmin();
        }
      });
      card.appendChild(select);
      card.appendChild(save);
      if (current) {
        var end = el("button", "End match");
        end.type = "button";
        end.className = "button";
        end.addEventListener("click", async function () {
          var ended = await supabase.from("mentor_matches").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", current.id);
          if (ended.error) show("admin-status", ended.error.message, "error");
          else await renderAdmin();
        });
        card.appendChild(end);
      }
      matchBox.appendChild(card);
    });
    mentors.forEach(function (mentor) {
      var setting = (settings.data || []).find(function (row) { return row.mentor_id === mentor.user_id; }) || {};
      var card = el("article");
      card.className = "admin-card";
      card.appendChild(el("p", (mentor.full_name || mentor.email) + " · capacity and availability"));
      var capacity = document.createElement("input");
      capacity.type = "number";
      capacity.min = "0";
      capacity.placeholder = "No capacity limit";
      if (setting.capacity !== null && setting.capacity !== undefined) capacity.value = String(setting.capacity);
      var available = document.createElement("input");
      available.type = "checkbox";
      available.checked = setting.available !== false;
      var label = el("label", " Available for new matches");
      label.insertBefore(available, label.firstChild);
      var save = el("button", "Save mentor settings");
      save.type = "button";
      save.className = "button";
      save.addEventListener("click", async function () {
        var payload = {
          mentor_id: mentor.user_id,
          capacity: capacity.value === "" ? null : Number(capacity.value),
          available: available.checked,
          updated_at: new Date().toISOString()
        };
        var saved = await supabase.from("mentor_settings").upsert(payload);
        if (saved.error) show("admin-status", saved.error.message, "error");
        else {
          show("admin-status", "Mentor settings saved.", "ok");
          await renderAdmin();
        }
      });
      card.appendChild(capacity);
      card.appendChild(label);
      card.appendChild(save);
      matchBox.appendChild(card);
    });
    root.appendChild(matchBox);

    var familyBox = el("div");
    familyBox.id = "family-link-admin";
    familyBox.appendChild(el("h2", "Family links"));
    familyBox.appendChild(el("p", "Propose a link between a family member and a client. The link becomes active only after the client consents. Family members do not receive contact details or messages."));
    var familyPeople = people.filter(function (row) { return row.assigned_role === "family_member"; });
    var familyForm = el("div");
    var familySelect = document.createElement("select");
    var clientSelect = document.createElement("select");
    familyPeople.forEach(function (row) {
      var option = document.createElement("option");
      option.value = row.user_id;
      option.textContent = row.full_name || row.email;
      familySelect.appendChild(option);
    });
    clients.forEach(function (row) {
      var option = document.createElement("option");
      option.value = row.user_id;
      option.textContent = row.full_name || row.email;
      clientSelect.appendChild(option);
    });
    var propose = el("button", "Propose family link");
    propose.type = "button";
    propose.className = "button";
    propose.addEventListener("click", async function () {
      if (!familySelect.value || !clientSelect.value) return;
      var added = await supabase.from("family_links").insert({ family_id: familySelect.value, client_id: clientSelect.value });
      if (added.error) show("admin-status", added.error.message, "error");
      else {
        show("admin-status", "Family link proposed.", "ok");
        await renderAdmin();
      }
    });
    familyForm.appendChild(familySelect);
    familyForm.appendChild(clientSelect);
    familyForm.appendChild(propose);
    familyBox.appendChild(familyForm);
    (links.data || []).forEach(function (link) {
      familyBox.appendChild(el("p", link.family_name + " and " + link.client_name + " · " + link.status));
    });
    root.appendChild(familyBox);

    var formBox = el("div");
    formBox.id = "forms-admin";
    formBox.appendChild(el("h2", "Forms"));
    formBox.appendChild(el("p", NOTICE));
    (forms.data || []).forEach(function (form) {
      var card = el("article");
      card.className = "admin-card";
      card.appendChild(el("h3", form.title));
      card.appendChild(el("p", form.notice));
      (fields.data || []).filter(function (field) { return field.form_id === form.id; }).forEach(function (field) {
        card.appendChild(el("p", field.label + " · " + field.audience.replace("_", " ")));
      });
      formBox.appendChild(card);
    });
    var newTitle = document.createElement("input");
    newTitle.id = "new-form-title";
    newTitle.placeholder = "New form title";
    var newField = document.createElement("input");
    newField.id = "new-form-field";
    newField.placeholder = "First field label";
    var audience = document.createElement("select");
    ["admin_only", "self", "assigned_mentor", "linked_family"].forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = value.replace("_", " ");
      audience.appendChild(option);
    });
    audience.value = "admin_only";
    var addForm = el("button", "Add form");
    addForm.type = "button";
    addForm.className = "button";
    addForm.addEventListener("click", async function () {
      if (!newTitle.value.trim() || !newField.value.trim()) return;
      var slug = newTitle.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || ("form-" + Date.now());
      var created = await supabase.from("form_forms").insert({ slug: slug, title: newTitle.value.trim(), notice: NOTICE }).select("id").maybeSingle();
      if (created.error || !created.data) {
        show("admin-status", (created.error && created.error.message) || "Form could not be added.", "error");
        return;
      }
      var field = await supabase.from("form_fields").insert({
        form_id: created.data.id,
        label: newField.value.trim(),
        audience: audience.value || "admin_only",
        sort_order: 1
      });
      if (field.error) show("admin-status", field.error.message, "error");
      else {
        show("admin-status", "Form added.", "ok");
        await renderAdmin();
      }
    });
    formBox.appendChild(newTitle);
    formBox.appendChild(newField);
    formBox.appendChild(audience);
    formBox.appendChild(addForm);
    root.appendChild(formBox);
  }

  async function renderMembers() {
    var root = document.getElementById("relationships-members");
    var supabase = client();
    var user = await sessionUser();
    if (!root || !supabase || !user) return;
    var profile = await supabase.from("member_profiles").select("assigned_role, full_name").eq("user_id", user.id).maybeSingle();
    var matches = await supabase.from("mentor_matches").select("id, client_id, mentor_id, status").eq("status", "active");
    var links = await supabase.from("family_links").select("id, family_id, client_id, family_name, client_name, status");
    var shares = await supabase.from("family_shares").select("link_id, share_key");
    var forms = await supabase.from("form_forms").select("id, title, notice").order("title");
    var fields = await supabase.from("form_fields").select("id, form_id, label, audience, sort_order").order("sort_order");
    var answers = await supabase.from("form_answers").select("field_id, user_id, answer");
    var fieldShares = await supabase.from("form_field_shares").select("field_id, user_id, link_id");
    if (matches.error || links.error || forms.error) {
      root.replaceChildren(el("p", "Relationship tools could not be loaded yet."));
      return;
    }
    root.replaceChildren();
    var role = profile.data && profile.data.assigned_role;

    var matchBox = el("section");
    matchBox.id = "mentor-match-members";
    matchBox.appendChild(el("h2", "Mentor match"));
    var mine = (matches.data || []).filter(function (row) { return row.client_id === user.id || row.mentor_id === user.id; });
    if (!mine.length) matchBox.appendChild(el("p", "No primary mentor match is assigned."));
    mine.forEach(function (row) {
      var other = row.client_id === user.id ? "Your primary mentor is assigned." : "You are the primary mentor for a client.";
      matchBox.appendChild(el("p", other));
    });
    root.appendChild(matchBox);

    var familyBox = el("section");
    familyBox.id = "family-link-members";
    familyBox.appendChild(el("h2", "Family links"));
    familyBox.appendChild(el("p", "A family link shares only what the client chooses. Contact details and messages stay private."));
    (links.data || []).forEach(function (link) {
      var card = el("article");
      card.className = "admin-card";
      var otherName = link.client_id === user.id ? link.family_name : link.client_name;
      card.appendChild(el("p", otherName + " · " + link.status));
      if (link.client_id === user.id && link.status === "proposed") {
        var accept = el("button", "Accept link");
        accept.type = "button";
        accept.className = "button";
        accept.addEventListener("click", async function () {
          var saved = await supabase.from("family_links").update({ status: "active" }).eq("id", link.id);
          if (saved.error) show("relationships-status", saved.error.message, "error");
          else await renderMembers();
        });
        var decline = el("button", "Decline link");
        decline.type = "button";
        decline.className = "button";
        decline.addEventListener("click", async function () {
          await supabase.from("family_links").update({ status: "declined" }).eq("id", link.id);
          await renderMembers();
        });
        card.appendChild(accept);
        card.appendChild(decline);
      }
      if (link.client_id === user.id && link.status === "active") {
        ["display_name", "about_me"].forEach(function (key) {
          var label = el("label");
          var box = document.createElement("input");
          box.type = "checkbox";
          box.checked = (shares.data || []).some(function (row) { return row.link_id === link.id && row.share_key === key; });
          box.addEventListener("change", async function () {
            if (box.checked) await supabase.from("family_shares").insert({ link_id: link.id, share_key: key });
            else await supabase.from("family_shares").delete().eq("link_id", link.id).eq("share_key", key);
          });
          label.appendChild(box);
          label.appendChild(document.createTextNode(key === "display_name" ? " Share my name" : " Share my About me"));
          card.appendChild(label);
        });
        var revoke = el("button", "Revoke link");
        revoke.type = "button";
        revoke.className = "button";
        revoke.addEventListener("click", async function () {
          await supabase.from("family_links").update({ status: "revoked" }).eq("id", link.id);
          await renderMembers();
        });
        card.appendChild(revoke);
      }
      if (link.family_id === user.id && link.status === "active") {
        var shared = (shares.data || []).filter(function (row) { return row.link_id === link.id; });
        card.appendChild(el("p", shared.length ? "Shared items: " + shared.map(function (row) { return row.share_key.replace("_", " "); }).join(", ") : "Nothing else has been shared."));
      }
      familyBox.appendChild(card);
    });
    root.appendChild(familyBox);

    var formBox = el("section");
    formBox.id = "forms-members";
    formBox.appendChild(el("h2", "Forms"));
    formBox.appendChild(el("p", NOTICE));
    (forms.data || []).forEach(function (form) {
      var card = el("article");
      card.className = "admin-card";
      card.appendChild(el("h3", form.title));
      card.appendChild(el("p", form.notice));
      (fields.data || []).filter(function (field) { return field.form_id === form.id; }).forEach(function (field) {
        if (field.audience === "admin_only" && role !== "admin") return;
        var wrap = el("div");
        wrap.appendChild(el("label", field.label));
        var input = document.createElement("textarea");
        input.rows = 2;
        input.maxLength = 500;
        var existing = (answers.data || []).find(function (row) { return row.field_id === field.id && row.user_id === user.id; });
        if (existing) input.value = existing.answer;
        wrap.appendChild(input);
        var save = el("button", "Save answer");
        save.type = "button";
        save.className = "button";
        save.addEventListener("click", async function () {
          var saved = await supabase.from("form_answers").upsert({
            field_id: field.id,
            user_id: user.id,
            answer: input.value.trim(),
            updated_at: new Date().toISOString()
          });
          if (saved.error) show("relationships-status", saved.error.message, "error");
          else show("relationships-status", "Answer saved.", "ok");
        });
        wrap.appendChild(save);
        if (field.audience === "linked_family" && role === "client") {
          (links.data || []).filter(function (link) { return link.client_id === user.id && link.status === "active"; }).forEach(function (link) {
            var shareLabel = el("label");
            var shareBox = document.createElement("input");
            shareBox.type = "checkbox";
            shareBox.checked = (fieldShares.data || []).some(function (row) { return row.field_id === field.id && row.link_id === link.id; });
            shareBox.addEventListener("change", async function () {
              if (shareBox.checked) await supabase.from("form_field_shares").insert({ field_id: field.id, user_id: user.id, link_id: link.id });
              else await supabase.from("form_field_shares").delete().eq("field_id", field.id).eq("user_id", user.id).eq("link_id", link.id);
            });
            shareLabel.appendChild(shareBox);
            shareLabel.appendChild(document.createTextNode(" Share this answer with " + link.family_name));
            wrap.appendChild(shareLabel);
          });
        }
        card.appendChild(wrap);
      });
      var visibleAnswers = (answers.data || []).filter(function (row) {
        var field = (fields.data || []).find(function (item) { return item.id === row.field_id && item.form_id === form.id; });
        return field && row.user_id !== user.id;
      });
      visibleAnswers.forEach(function (row) {
        var field = (fields.data || []).find(function (item) { return item.id === row.field_id; });
        card.appendChild(el("p", (field ? field.label : "Answer") + ": " + row.answer));
      });
      formBox.appendChild(card);
    });
    root.appendChild(formBox);
  }

  window.F2CRelationships = {
    afterAdmin: renderAdmin,
    afterMembers: renderMembers
  };
})();
