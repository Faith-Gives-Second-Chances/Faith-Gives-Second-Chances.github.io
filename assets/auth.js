(function () {
  "use strict";

  var PLACEHOLDER_URL = "YOUR_SUPABASE_URL";
  var PLACEHOLDER_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";
  var MEMBERS_PAGE = "members.html";
  var ADMIN_PAGE = "admin.html";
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
      if (field.tagName === "INPUT" || field.tagName === "TEXTAREA") field.readOnly = !!busy;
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

  function missingRelation(error) {
    var message = ((error && error.message) || "") + " " + ((error && error.code) || "");
    return /could not find the table|schema cache|does not exist|PGRST205|42P01/i.test(message);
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

  function updateNav(session, isAdmin) {
    var signedIn = !!(session && session.user);
    document.querySelectorAll("[data-auth-guest]").forEach(function (el) {
      el.hidden = signedIn;
    });
    document.querySelectorAll("[data-auth-member]").forEach(function (el) {
      el.hidden = !signedIn;
    });
    document.querySelectorAll("[data-auth-admin]").forEach(function (el) {
      el.hidden = !(signedIn && isAdmin);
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

  async function loadProfile(session) {
    var supabase = getClient();
    if (!supabase || !session || !session.user) return { missing: false, profile: null };
    var result = await supabase
      .from("member_profiles")
      .select("user_id, email, role, full_name, phone, city_state, organization_name, involvement, assigned_role, profile_complete, messaging_enabled, about_me, photo_path")
      .eq("user_id", session.user.id)
      .maybeSingle();
    if (result.error && missingRelation(result.error)) {
      return { missing: true, profile: null };
    }
    if (result.error && /column|profile_complete|assigned_role|involvement|about_me|photo_path/i.test(result.error.message || "")) {
      return { missing: true, profile: null };
    }
    return { missing: false, profile: result.data || null, error: result.error || null };
  }

  function roleLabel(roles, value) {
    var match = (roles || []).find(function (role) { return role.id === value; });
    if (match) return "Level " + match.level + " · " + match.label;
    return value || "No role assigned yet";
  }

  function memberName(profiles, userId) {
    if (!userId) return "";
    var match = (profiles || []).find(function (item) { return item.user_id === userId; });
    if (match) return match.full_name || match.email || "Member";
    return "Member";
  }

  function sectionTitle(sections, sectionId) {
    if (!sectionId) return "";
    var match = (sections || []).find(function (item) { return item.id === sectionId; });
    return match ? match.title : "Section";
  }

  function formatAuditDetails(row, profiles, sections, roles) {
    var details = row && row.details ? row.details : {};
    var parts = [];
    if (row && row.target_section_id) parts.push(sectionTitle(sections, row.target_section_id));
    if (details.helper_id) parts.push("Helper: " + memberName(profiles, details.helper_id));
    if (details.from !== undefined || details.to !== undefined) {
      var fromValue = details.from;
      var toValue = details.to;
      if (row.action === "role_assigned") {
        fromValue = fromValue ? roleLabel(roles, fromValue) : "No role";
        toValue = toValue ? roleLabel(roles, toValue) : "No role";
      }
      if (row.action === "messaging_changed") {
        fromValue = fromValue ? "On" : "Off";
        toValue = toValue ? "On" : "Off";
      }
      parts.push("From " + fromValue + " to " + toValue);
    } else if (details.status) {
      parts.push("Status: " + details.status);
    }
    if (details.title) parts.push("Title: " + details.title);
    return parts.join(" · ");
  }

  function profileProblem(profile) {
    if (!profile.full_name) return "Please enter your full name.";
    if (!profile.phone) return "Please enter your phone number.";
    if (!profile.city_state) return "Please enter your city and state.";
    if (!profile.involvement) return "Please say who you are and how you would like to be involved.";
    return "";
  }

  function readProfileForm(form) {
    return {
      full_name: form.full_name.value.trim(),
      phone: form.phone.value.trim(),
      city_state: form.city_state.value.trim(),
      organization_name: form.organization_name.value.trim(),
      involvement: form.involvement.value.trim()
    };
  }

  function alreadyRegistered(result) {
    if (result.error && /already registered|already been registered|user already exists/i.test(result.error.message || "")) {
      return true;
    }
    var user = result.data && result.data.user;
    return !!(user && Array.isArray(user.identities) && user.identities.length === 0);
  }

  function statusLabel(status) {
    if (status === "pending") return "Pending";
    if (status === "approved") return "Approved";
    if (status === "denied") return "Denied";
    if (status === "revoked") return "Revoked";
    return "Not requested";
  }

  function renderParagraphs(container, text) {
    container.replaceChildren();
    String(text || "").split(/\n\s*\n/).forEach(function (block) {
      var p = document.createElement("p");
      p.textContent = block.trim();
      if (p.textContent) container.appendChild(p);
    });
  }

  function renderMembersContent(headingEl, bodyEl, row) {
    headingEl.textContent = (row && row.heading) || "Welcome";
    renderParagraphs(bodyEl, (row && row.body) || "Members content will appear here.");
  }

  async function loadLegacyMembersContent() {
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

  async function requestSectionAccess(sectionId, currentStatus) {
    var supabase = getClient();
    var session = await currentSession();
    if (!supabase || !session) return { error: { message: "Please log in again." } };
    if (currentStatus === "denied" || currentStatus === "revoked") {
      return supabase
        .from("section_access")
        .update({ status: "pending", requested_at: new Date().toISOString(), decided_at: null, decided_by: null })
        .eq("user_id", session.user.id)
        .eq("section_id", sectionId);
    }
    return supabase.from("section_access").insert({
      user_id: session.user.id,
      section_id: sectionId,
      status: "pending"
    });
  }

  async function loadSectionHome(session, profileInfo) {
    var listEl = document.getElementById("section-list");
    var statusEl = document.getElementById("members-home-status");
    var supabase = getClient();
    if (!listEl || !supabase) return;

    var sectionsResult = await supabase
      .from("member_sections")
      .select("id, slug, title, sort_order")
      .order("sort_order", { ascending: true });

    if (sectionsResult.error) {
      showMessage(statusEl, "The private sections could not be loaded yet. Please refresh after the SQL setup step.", "error");
      return;
    }

    var accessResult = await supabase
      .from("section_access")
      .select("section_id, status")
      .eq("user_id", session.user.id);

    var contentResult = await supabase
      .from("member_section_content")
      .select("section_id, body");

    var sectionRolesResult = await supabase
      .from("member_section_roles")
      .select("section_id, role_id");
    var rolesResult = await supabase
      .from("member_roles")
      .select("id, label, level");
    var roleLevel = {};
    (rolesResult.data || []).forEach(function (role) {
      roleLevel[role.id] = role.level;
    });
    var sectionLevel = {};
    (sectionRolesResult.data || []).forEach(function (row) {
      var level = roleLevel[row.role_id];
      if (!level) return;
      if (!sectionLevel[row.section_id] || level < sectionLevel[row.section_id]) {
        sectionLevel[row.section_id] = level;
      }
    });

    var accessBySection = {};
    (accessResult.data || []).forEach(function (row) {
      accessBySection[row.section_id] = row.status;
    });
    var contentBySection = {};
    (contentResult.data || []).forEach(function (row) {
      contentBySection[row.section_id] = row.body;
    });

    var isAdmin = !!(profileInfo.profile && profileInfo.profile.role === "admin");
    listEl.replaceChildren();
    var grouped = {};
    (sectionsResult.data || []).forEach(function (section) {
      var group = section.slug === "welcome" ? "Shared" : ("Level " + (sectionLevel[section.id] || "other"));
      if (!grouped[group]) grouped[group] = [];
      grouped[group].push(section);
    });
    ["Shared", "Level 1", "Level 2", "Level 3", "Level 4", "Level other"].forEach(function (groupName) {
      if (!grouped[groupName] || !grouped[groupName].length) return;
      var heading = document.createElement("h3");
      heading.className = "level-heading";
      heading.textContent = groupName === "Shared" ? "Shared" : groupName;
      listEl.appendChild(heading);
      grouped[groupName].forEach(function (section) {
        renderSectionCard(section);
      });
    });

    function renderSectionCard(section) {
      var status = isAdmin ? "approved" : (accessBySection[section.id] || "");
      var card = document.createElement("article");
      card.className = "section-card";
      var title = document.createElement("h3");
      title.textContent = section.title;
      var badge = document.createElement("span");
      badge.className = "status";
      badge.textContent = isAdmin ? "Admin access" : statusLabel(status);
      card.appendChild(title);
      card.appendChild(badge);

      var canRead = isAdmin || status === "approved";
      if (canRead) {
        var body = document.createElement("div");
        body.className = "members-body";
        if (contentBySection[section.id]) {
          renderParagraphs(body, contentBySection[section.id]);
        } else {
          var missing = document.createElement("p");
          missing.textContent = "This section has no notes yet.";
          body.appendChild(missing);
        }
        card.appendChild(body);
      } else {
        var note = document.createElement("p");
        note.textContent = status === "pending"
          ? "Your request is waiting for approval. You cannot see this section’s notes yet."
          : "You do not have access to this section’s notes yet.";
        card.appendChild(note);
      }

      if (!isAdmin && status !== "approved" && status !== "pending") {
        var actions = document.createElement("div");
        actions.className = "section-actions";
        var button = document.createElement("button");
        button.type = "button";
        button.className = "button";
        button.textContent = "Request access";
        button.addEventListener("click", async function () {
          button.disabled = true;
          var result = await requestSectionAccess(section.id, status);
          if (result.error) {
            showMessage(statusEl, friendlyError(result.error), "error");
            button.disabled = false;
            return;
          }
          await loadSectionHome(session, profileInfo);
        });
        actions.appendChild(button);
        card.appendChild(actions);
      }

      listEl.appendChild(card);
    }
  }

  var MESSAGE_LIMIT = 1000;
  var activeThread = null;

  function canUseMessenger(profile) {
    if (!profile) return false;
    if (profile.role === "admin") return true;
    return !!(profile.assigned_role && profile.messaging_enabled);
  }

  async function loadMessenger(session, profileInfo) {
    var box = document.getElementById("messenger");
    var statusEl = document.getElementById("messenger-status");
    var contactsEl = document.getElementById("messenger-contacts");
    if (!box || !contactsEl) return;

    var supabase = getClient();
    var directoryProbe = await supabase.from("member_directory").select("user_id");
    if (directoryProbe.error && missingRelation(directoryProbe.error)) {
      box.hidden = true;
      return;
    }

    if (!canUseMessenger(profileInfo.profile)) {
      box.hidden = false;
      contactsEl.replaceChildren();
      showMessage(statusEl, "Messaging is off until an admin turns it on for you.", "error");
      return;
    }

    box.hidden = false;
    showMessage(statusEl, "");

    var contacts = await supabase
      .from("member_directory")
      .select("user_id, full_name, role_label, is_admin, messaging_enabled, about_me, photo_path")
      .order("full_name");
    var threads = await supabase
      .from("message_threads")
      .select("id, member_a, member_b");
    var reads = await supabase
      .from("message_reads")
      .select("thread_id, last_read_at")
      .eq("user_id", session.user.id);

    if (contacts.error) {
      showMessage(statusEl, "The contact list could not be loaded.", "error");
      return;
    }

    var readMap = {};
    (reads.data || []).forEach(function (row) {
      readMap[row.thread_id] = row.last_read_at;
    });

    var unreadAny = false;
    var threadByUser = {};
    (threads.data || []).forEach(function (thread) {
      var other = thread.member_a === session.user.id ? thread.member_b : thread.member_a;
      threadByUser[other] = thread;
    });

    contactsEl.replaceChildren();
    var visible = (contacts.data || []).filter(function (person) {
      return person.is_admin || person.messaging_enabled;
    });

    for (var i = 0; i < visible.length; i += 1) {
      var person = visible[i];
      var button = document.createElement("button");
      button.type = "button";
      button.className = "messenger-contact";
      var name = document.createElement("strong");
      name.textContent = person.full_name || "Member";
      var role = document.createElement("span");
      role.className = "muted";
      role.textContent = person.role_label || "Member";
      button.appendChild(name);
      button.appendChild(role);

      var thread = threadByUser[person.user_id];
      if (thread) {
        var latest = await supabase
          .from("messages")
          .select("sender_id, created_at")
          .eq("thread_id", thread.id)
          .order("created_at", { ascending: false })
          .limit(1);
        var last = latest.data && latest.data[0];
        if (last && last.sender_id !== session.user.id) {
          var lastRead = readMap[thread.id];
          if (!lastRead || last.created_at > lastRead) {
            unreadAny = true;
            var unread = document.createElement("span");
            unread.className = "status";
            unread.textContent = "Unread";
            button.appendChild(unread);
          }
        }
      }

      button.addEventListener("click", function (contact) {
        return function () {
          openConversation(session, contact);
        };
      }(person));
      contactsEl.appendChild(button);
    }

    var unreadBadge = document.getElementById("messenger-unread");
    if (unreadBadge) unreadBadge.hidden = !unreadAny;

    var form = document.getElementById("messenger-form");
    if (form && !form.dataset.bound) {
      form.dataset.bound = "1";
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!activeThread) return;
        var body = form.body.value.trim();
        if (!body) return;
        if (body.length > MESSAGE_LIMIT) {
          showMessage(statusEl, "Please keep the message to 1000 characters.", "error");
          return;
        }
        var sent = await getClient().from("messages").insert({
          thread_id: activeThread.id,
          sender_id: session.user.id,
          body: body
        });
        if (sent.error) {
          showMessage(statusEl, friendlyError(sent.error), "error");
          return;
        }
        form.body.value = "";
        await openConversation(session, activeThread.contact);
        await loadMessenger(session, profileInfo);
      });
    }
  }

  async function openConversation(session, contact) {
    var supabase = getClient();
    var statusEl = document.getElementById("messenger-status");
    var withEl = document.getElementById("messenger-with");
    var listEl = document.getElementById("messenger-messages");
    var form = document.getElementById("messenger-form");
    var pair = [session.user.id, contact.user_id].sort();

    var existing = await supabase
      .from("message_threads")
      .select("id, member_a, member_b")
      .eq("member_a", pair[0])
      .eq("member_b", pair[1])
      .maybeSingle();

    var thread = existing.data;
    if (!thread) {
      var created = await supabase
        .from("message_threads")
        .insert({ member_a: pair[0], member_b: pair[1] })
        .select("id, member_a, member_b")
        .maybeSingle();
      if (created.error) {
        showMessage(statusEl, friendlyError(created.error), "error");
        return;
      }
      thread = created.data;
    }

    activeThread = { id: thread.id, contact: contact };
    if (withEl) withEl.textContent = "Conversation with " + (contact.full_name || "Member") + " · " + (contact.role_label || "Member");
    if (form) form.hidden = false;
    await showMessengerProfile(contact);

    var messages = await supabase
      .from("messages")
      .select("sender_id, body, created_at")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: true });

    listEl.replaceChildren();
    (messages.data || []).forEach(function (message) {
      var bubble = document.createElement("div");
      bubble.className = "messenger-bubble" + (message.sender_id === session.user.id ? " mine" : "");
      bubble.textContent = message.body;
      listEl.appendChild(bubble);
    });

    await supabase.from("message_reads").upsert({
      thread_id: thread.id,
      user_id: session.user.id,
      last_read_at: new Date().toISOString()
    });
  }

  async function showMessengerProfile(contact) {
    var box = document.getElementById("messenger-profile");
    if (!box || !contact) return;
    var nameEl = document.getElementById("messenger-profile-name");
    var roleEl = document.getElementById("messenger-profile-role");
    var aboutEl = document.getElementById("messenger-profile-about");
    var photoEl = document.getElementById("messenger-profile-photo");
    if (nameEl) nameEl.textContent = contact.full_name || "Member";
    if (roleEl) roleEl.textContent = contact.role_label || "Member";
    if (aboutEl) aboutEl.textContent = contact.about_me || "";
    await showSignedPhoto(photoEl, contact.photo_path, (contact.full_name || "Member") + " profile photo");
    box.hidden = false;
  }

  async function guardMembersPage() {
    var session = await currentSession();
    if (!session) {
      window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(MEMBERS_PAGE));
      return;
    }

    var gate = document.getElementById("members-gate");
    var profileInfo = await loadProfile(session);
    if (gate) gate.hidden = true;

    if (profileInfo.missing) {
      var legacy = document.getElementById("members-legacy");
      if (legacy) legacy.hidden = false;
      var legacyEmail = document.getElementById("members-email-legacy");
      if (legacyEmail && session.user.email) legacyEmail.textContent = session.user.email;
      await loadLegacyMembersContent();
      return;
    }

    if (!profileInfo.profile || !profileInfo.profile.profile_complete) {
      var profileSection = document.getElementById("members-profile");
      if (profileSection) profileSection.hidden = false;
      bindProfileForm(session);
      return;
    }

    var isAdmin = profileInfo.profile.role === "admin";
    if (!isAdmin && !profileInfo.profile.assigned_role) {
      var waiting = document.getElementById("members-waiting");
      if (waiting) waiting.hidden = false;
      var waitingEmail = document.getElementById("members-email-waiting");
      if (waitingEmail && session.user.email) waitingEmail.textContent = session.user.email;
      return;
    }

    var content = document.getElementById("members-content");
    if (content) content.hidden = false;
    var emailEl = document.getElementById("members-email");
    if (emailEl && session.user.email) emailEl.textContent = session.user.email;
    await loadProfileCard(session, profileInfo);
    await loadSectionHome(session, profileInfo);
    await loadMessenger(session, profileInfo);
    if (window.F2CRelationships && window.F2CRelationships.afterMembers) {
      await window.F2CRelationships.afterMembers();
    }
    if (window.F2CTrivia && window.F2CTrivia.mount) {
      await window.F2CTrivia.mount(session, profileInfo);
    }
  }

  var PHOTO_BUCKET = "member-photos";
  var PHOTO_MAX_BYTES = 524288;
  var ABOUT_LIMIT = 280;

  function photoObjectPath(userId) {
    return userId + "/avatar.jpg";
  }

  async function signedPhotoUrl(path) {
    var supabase = getClient();
    if (!path || !supabase || !supabase.storage) return "";
    var result = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 120);
    if (result.error || !result.data || !result.data.signedUrl) return "";
    return result.data.signedUrl;
  }

  async function showSignedPhoto(img, path, alt) {
    if (!img) return;
    var url = await signedPhotoUrl(path);
    if (!url) {
      img.hidden = true;
      img.removeAttribute("src");
      return;
    }
    img.alt = alt || "Profile photo";
    img.src = url;
    img.hidden = false;
  }

  async function reencodeProfilePhoto(file) {
    var type = (file && file.type) || "";
    if (!/^image\/(jpeg|png|webp)$/i.test(type)) {
      throw new Error("Please choose a JPEG, PNG, or WebP photo.");
    }
    if (file.size > 8 * 1024 * 1024) {
      throw new Error("Please choose a smaller photo.");
    }
    var bitmap = await createImageBitmap(file);
    var maxSide = 800;
    var scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    var context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (bitmap.close) bitmap.close();
    var quality = 0.86;
    var blob = null;
    while (quality >= 0.5) {
      blob = await new Promise(function (resolve) {
        canvas.toBlob(resolve, "image/jpeg", quality);
      });
      if (blob && blob.size <= PHOTO_MAX_BYTES) break;
      quality -= 0.12;
    }
    if (!blob || blob.size > PHOTO_MAX_BYTES) {
      throw new Error("Please choose a smaller photo. The saved photo must be under 512 KB.");
    }
    return blob;
  }

  async function roleTextForProfile(profile) {
    if (!profile) return "";
    if (profile.role === "admin" && !profile.assigned_role) return "Admin";
    var roles = await getClient().from("member_roles").select("id, label, level");
    return roleLabel(roles.data || [], profile.assigned_role);
  }

  async function loadProfileCard(session, profileInfo) {
    var card = document.getElementById("profile-card");
    if (!card || !profileInfo.profile) return;
    var profile = profileInfo.profile;
    var nameEl = document.getElementById("profile-card-name");
    var roleEl = document.getElementById("profile-card-role");
    var aboutEl = document.getElementById("profile-card-about");
    var aboutInput = document.getElementById("about_me");
    var emptyEl = document.getElementById("profile-photo-empty");
    var photoEl = document.getElementById("profile-photo");
    if (nameEl) nameEl.textContent = profile.full_name || "Member";
    if (roleEl) roleEl.textContent = await roleTextForProfile(profile);
    if (aboutEl) aboutEl.textContent = profile.about_me || "";
    if (aboutInput && document.activeElement !== aboutInput) aboutInput.value = profile.about_me || "";
    await showSignedPhoto(photoEl, profile.photo_path, "Your profile photo");
    if (emptyEl) emptyEl.hidden = !!(photoEl && !photoEl.hidden);

    var form = document.getElementById("profile-card-form");
    var statusEl = document.getElementById("profile-card-status");
    var removeButton = document.getElementById("profile-photo-remove");
    if (removeButton) removeButton.hidden = !profile.photo_path;
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var about = (form.about_me.value || "").trim();
      if (about.length > ABOUT_LIMIT) {
        showMessage(statusEl, "Please keep About me to 280 characters.", "error");
        return;
      }
      setBusy(form, true);
      try {
        var file = form.photo.files && form.photo.files[0];
        var photoPath = profileInfo.profile.photo_path || null;
        if (file) {
          var blob = await reencodeProfilePhoto(file);
          var path = photoObjectPath(session.user.id);
          var uploaded = await getClient().storage.from(PHOTO_BUCKET).upload(path, blob, {
            upsert: true,
            contentType: "image/jpeg",
            cacheControl: "60"
          });
          if (uploaded.error) throw uploaded.error;
          photoPath = path;
        }
        var saved = await getClient()
          .from("member_profiles")
          .update({ about_me: about || null, photo_path: photoPath })
          .eq("user_id", session.user.id);
        if (saved.error) throw saved.error;
        profileInfo.profile.about_me = about || null;
        profileInfo.profile.photo_path = photoPath;
        form.photo.value = "";
        showMessage(statusEl, "Profile card saved.", "ok");
        await loadProfileCard(session, profileInfo);
      } catch (error) {
        showMessage(statusEl, friendlyError(error), "error");
      }
      setBusy(form, false);
    });
    if (removeButton) {
      removeButton.addEventListener("click", async function () {
        var path = profileInfo.profile.photo_path;
        if (!path) return;
        var removed = await getClient().storage.from(PHOTO_BUCKET).remove([path]);
        if (removed.error) {
          showMessage(statusEl, friendlyError(removed.error), "error");
          return;
        }
        var cleared = await getClient()
          .from("member_profiles")
          .update({ photo_path: null })
          .eq("user_id", session.user.id);
        if (cleared.error) {
          showMessage(statusEl, friendlyError(cleared.error), "error");
          return;
        }
        profileInfo.profile.photo_path = null;
        showMessage(statusEl, "Photo removed.", "ok");
        await loadProfileCard(session, profileInfo);
      });
    }
  }

  function bindProfileForm(session) {
    var form = document.getElementById("profile-form");
    var messageEl = document.getElementById("profile-message");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var answers = readProfileForm(form);
      var problem = profileProblem(answers);
      if (problem) {
        showMessage(messageEl, problem, "error");
        return;
      }
      setBusy(form, true);
      var result = await getClient()
        .from("member_profiles")
        .update({
          full_name: answers.full_name,
          phone: answers.phone,
          city_state: answers.city_state,
          organization_name: answers.organization_name || null,
          involvement: answers.involvement,
          profile_complete: true
        })
        .eq("user_id", session.user.id);
      setBusy(form, false);
      if (result.error) {
        showMessage(messageEl, friendlyError(result.error), "error");
        return;
      }
      window.location.reload();
    });
  }

  function slugFromTitle(title) {
    return String(title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || ("section-" + Date.now());
  }

  async function setAccessStatus(userId, sectionId, status, currentUserId) {
    if (userId === currentUserId) {
      return { error: { message: "You cannot change your own access." } };
    }
    var supabase = getClient();
    var existing = await supabase
      .from("section_access")
      .select("user_id")
      .eq("user_id", userId)
      .eq("section_id", sectionId)
      .maybeSingle();
    var payload = {
      status: status,
      decided_at: new Date().toISOString(),
      decided_by: currentUserId
    };
    if (existing.data) {
      return supabase
        .from("section_access")
        .update(payload)
        .eq("user_id", userId)
        .eq("section_id", sectionId);
    }
    payload.user_id = userId;
    payload.section_id = sectionId;
    return supabase.from("section_access").insert(payload);
  }

  async function renderAdmin(session) {
    var statusEl = document.getElementById("admin-status");
    var pendingEl = document.getElementById("admin-pending");
    var membersEl = document.getElementById("admin-members");
    var sectionsEl = document.getElementById("admin-sections");
    var supabase = getClient();

    var profiles = await supabase.from("member_profiles").select("user_id, email, role, full_name, phone, city_state, organization_name, involvement, assigned_role, profile_complete, messaging_enabled, about_me, photo_path").order("email");
    var sections = await supabase.from("member_sections").select("id, slug, title, sort_order").order("sort_order");
    var access = await supabase.from("section_access").select("user_id, section_id, status");
    var content = await supabase.from("member_section_content").select("section_id, body");
    var roles = await supabase.from("member_roles").select("id, label, level, sort_order").order("sort_order");
    var types = await supabase.from("member_section_roles").select("section_id, role_id");
    var helpers = await supabase.from("member_helpers").select("client_id, helper_id");
    var audit = await supabase.from("admin_audit_log").select("id, occurred_at, actor_id, action, target_user_id, target_section_id, details").order("occurred_at", { ascending: false }).limit(40);

    if (profiles.error || sections.error || access.error || content.error || roles.error || types.error) {
      showMessage(statusEl, "Admin data could not be loaded. Apply supabase/member-sections.sql, then refresh.", "error");
      return;
    }
    if (helpers.error || audit.error) {
      showMessage(statusEl, "Admin data could not be loaded. Apply supabase/phase3-security.sql, then refresh.", "error");
      return;
    }

    var roleRows = roles.data || [];
    var newRoleBox = document.getElementById("new-section-roles");
    if (newRoleBox && !newRoleBox.dataset.filled) {
      newRoleBox.dataset.filled = "1";
      roleRows.forEach(function (role) {
        var label = document.createElement("label");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.name = "roles";
        box.value = role.id;
        label.appendChild(box);
        label.appendChild(document.createTextNode(" Level " + role.level + " · " + role.label));
        newRoleBox.appendChild(label);
      });
    }

    var typesBySection = {};
    (types.data || []).forEach(function (row) {
      if (!typesBySection[row.section_id]) typesBySection[row.section_id] = [];
      typesBySection[row.section_id].push(row.role_id);
    });

    var accessMap = {};
    (access.data || []).forEach(function (row) {
      accessMap[row.user_id + ":" + row.section_id] = row.status;
    });
    var contentMap = {};
    (content.data || []).forEach(function (row) {
      contentMap[row.section_id] = row.body || "";
    });

    pendingEl.replaceChildren();
    var pendingRows = (access.data || []).filter(function (row) { return row.status === "pending"; });
    if (!pendingRows.length) {
      var none = document.createElement("p");
      none.textContent = "There are no pending requests.";
      pendingEl.appendChild(none);
    } else {
      pendingRows.forEach(function (row) {
        var profile = (profiles.data || []).find(function (item) { return item.user_id === row.user_id; });
        var section = (sections.data || []).find(function (item) { return item.id === row.section_id; });
        var card = document.createElement("article");
        card.className = "admin-card";
        card.innerHTML = "";
        var text = document.createElement("p");
        text.textContent = (profile && profile.full_name ? profile.full_name + " · " : "") +
          (profile && profile.email ? profile.email : "Unknown member") +
          " asked for " + (section ? section.title : "a section") + ".";
        card.appendChild(text);
        if (profile) {
          var details = document.createElement("p");
          details.className = "muted";
          details.textContent = [
            roleLabel(roleRows, profile.assigned_role),
            profile.phone,
            profile.city_state,
            profile.organization_name,
            profile.involvement
          ].filter(Boolean).join(" · ");
          card.appendChild(details);
        }
        var actions = document.createElement("div");
        actions.className = "admin-actions";
        [["Approve", "approved"], ["Deny", "denied"]].forEach(function (pair) {
          var button = document.createElement("button");
          button.type = "button";
          button.className = "button";
          button.textContent = pair[0];
          button.addEventListener("click", async function () {
            var result = await setAccessStatus(row.user_id, row.section_id, pair[1], session.user.id);
            if (result.error) showMessage(statusEl, friendlyError(result.error), "error");
            else {
              showMessage(statusEl, pair[0] + "d.", "ok");
              await renderAdmin(session);
            }
          });
          actions.appendChild(button);
        });
        card.appendChild(actions);
        pendingEl.appendChild(card);
      });
    }

    membersEl.replaceChildren();
    var table = document.createElement("table");
    table.className = "admin-table";
    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    ["Email", "Role"].concat((sections.data || []).map(function (section) { return section.title; })).forEach(function (label) {
      var th = document.createElement("th");
      th.textContent = label;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    (profiles.data || []).forEach(function (profile) {
      var tr = document.createElement("tr");
      var emailTd = document.createElement("td");
      emailTd.textContent = profile.email;
      var details = document.createElement("div");
      details.className = "muted";
      details.textContent = [
        profile.full_name || "Profile not finished",
        roleLabel(roleRows, profile.assigned_role),
        profile.phone,
        profile.city_state,
        profile.organization_name,
        profile.involvement
      ].filter(Boolean).join(" · ");
      emailTd.appendChild(details);
      if (profile.about_me) {
        var about = document.createElement("p");
        about.className = "muted";
        about.textContent = "About me: " + profile.about_me;
        emailTd.appendChild(about);
      }
      if (profile.photo_path) {
        var photo = document.createElement("img");
        photo.className = "admin-photo";
        photo.alt = (profile.full_name || "Member") + " profile photo";
        emailTd.appendChild(photo);
        showSignedPhoto(photo, profile.photo_path, photo.alt);
        var removePhoto = document.createElement("button");
        removePhoto.type = "button";
        removePhoto.className = "button";
        removePhoto.textContent = "Remove photo";
        removePhoto.addEventListener("click", async function () {
          var removed = await supabase.storage.from("member-photos").remove([profile.photo_path]);
          if (removed.error) {
            showMessage(statusEl, friendlyError(removed.error), "error");
            return;
          }
          var cleared = await supabase
            .from("member_profiles")
            .update({ photo_path: null })
            .eq("user_id", profile.user_id);
          if (cleared.error) showMessage(statusEl, friendlyError(cleared.error), "error");
          else await renderAdmin(session);
        });
        emailTd.appendChild(removePhoto);
      }
      if (profile.user_id !== session.user.id && profile.role !== "admin") {
        var typeSelect = document.createElement("select");
        var blank = document.createElement("option");
        blank.value = "";
        blank.textContent = "Assign a role";
        typeSelect.appendChild(blank);
        roleRows.forEach(function (role) {
          var option = document.createElement("option");
          option.value = role.id;
          option.textContent = "Level " + role.level + " · " + role.label;
          if (profile.assigned_role === role.id) option.selected = true;
          typeSelect.appendChild(option);
        });
        var typeButton = document.createElement("button");
        typeButton.type = "button";
        typeButton.className = "button";
        typeButton.textContent = profile.assigned_role ? "Change role" : "Assign role";
        typeButton.addEventListener("click", async function () {
          if (!typeSelect.value) {
            showMessage(statusEl, "Choose a role first.", "error");
            return;
          }
          var result = await supabase
            .from("member_profiles")
            .update({ assigned_role: typeSelect.value })
            .eq("user_id", profile.user_id);
          if (result.error) showMessage(statusEl, friendlyError(result.error), "error");
          else await renderAdmin(session);
        });
        var approveAll = document.createElement("button");
        approveAll.type = "button";
        approveAll.className = "button";
        approveAll.textContent = "Approve all";
        approveAll.addEventListener("click", async function () {
          var pending = (sections.data || []).filter(function (section) {
            return accessMap[profile.user_id + ":" + section.id] === "pending";
          });
          for (var i = 0; i < pending.length; i += 1) {
            var result = await setAccessStatus(profile.user_id, pending[i].id, "approved", session.user.id);
            if (result.error) {
              showMessage(statusEl, friendlyError(result.error), "error");
              return;
            }
          }
          await renderAdmin(session);
        });
        emailTd.appendChild(typeSelect);
        emailTd.appendChild(typeButton);
        emailTd.appendChild(approveAll);
        var messageToggle = document.createElement("button");
        messageToggle.type = "button";
        messageToggle.className = "button";
        messageToggle.textContent = profile.messaging_enabled ? "Turn messaging off" : "Turn messaging on";
        messageToggle.addEventListener("click", async function () {
          var result = await supabase
            .from("member_profiles")
            .update({ messaging_enabled: !profile.messaging_enabled })
            .eq("user_id", profile.user_id);
          if (result.error) showMessage(statusEl, friendlyError(result.error), "error");
          else await renderAdmin(session);
        });
        emailTd.appendChild(messageToggle);
      }
      var roleTd = document.createElement("td");
      roleTd.textContent = profile.role;
      tr.appendChild(emailTd);
      tr.appendChild(roleTd);
      (sections.data || []).forEach(function (section) {
        var td = document.createElement("td");
        var status = accessMap[profile.user_id + ":" + section.id] || "";
        var label = document.createElement("div");
        label.textContent = profile.role === "admin" ? "Admin access" : statusLabel(status);
        td.appendChild(label);
        var sectionMatchesRole = (typesBySection[section.id] || []).indexOf(profile.assigned_role) !== -1;
        if (profile.user_id !== session.user.id && profile.role !== "admin" && sectionMatchesRole) {
          var actions = document.createElement("div");
          actions.className = "admin-actions";
          var buttons = [];
          if (status !== "approved") buttons.push(["Grant", "approved"]);
          if (status === "pending") buttons.push(["Deny", "denied"]);
          if (status === "approved") buttons.push(["Revoke", "revoked"]);
          buttons.forEach(function (pair) {
            var button = document.createElement("button");
            button.type = "button";
            button.className = "button";
            button.textContent = pair[0];
            button.addEventListener("click", async function () {
              var result = await setAccessStatus(profile.user_id, section.id, pair[1], session.user.id);
              if (result.error) showMessage(statusEl, friendlyError(result.error), "error");
              else await renderAdmin(session);
            });
            actions.appendChild(button);
          });
          td.appendChild(actions);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    membersEl.appendChild(table);

    var helpersEl = document.getElementById("admin-helpers");
    if (helpersEl) {
      helpersEl.replaceChildren();
      var helperMap = {};
      (helpers.data || []).forEach(function (row) {
        if (!helperMap[row.client_id]) helperMap[row.client_id] = [];
        helperMap[row.client_id].push(row.helper_id);
      });
      var helperChoices = (profiles.data || []).filter(function (profile) {
        return profile.role === "admin" || (profile.assigned_role && profile.assigned_role !== "client" && profile.assigned_role !== "family_member");
      });
      var clients = (profiles.data || []).filter(function (profile) {
        return profile.assigned_role === "client" || profile.assigned_role === "family_member";
      });
      if (!clients.length) {
        var noClients = document.createElement("p");
        noClients.textContent = "There are no clients or family members yet.";
        helpersEl.appendChild(noClients);
      }
      clients.forEach(function (client) {
        var card = document.createElement("article");
        card.className = "admin-card";
        var title = document.createElement("p");
        title.textContent = (client.full_name || client.email) + " · " + roleLabel(roleRows, client.assigned_role);
        card.appendChild(title);
        var box = document.createElement("fieldset");
        box.className = "type-picks";
        var legend = document.createElement("legend");
        legend.textContent = "Assigned helpers";
        box.appendChild(legend);
        helperChoices.forEach(function (helper) {
          if (helper.user_id === client.user_id) return;
          var label = document.createElement("label");
          var input = document.createElement("input");
          input.type = "checkbox";
          input.value = helper.user_id;
          input.checked = (helperMap[client.user_id] || []).indexOf(helper.user_id) !== -1;
          label.appendChild(input);
          label.appendChild(document.createTextNode(" " + (helper.full_name || helper.email) + " · " + (helper.role === "admin" ? "Admin" : roleLabel(roleRows, helper.assigned_role))));
          box.appendChild(label);
        });
        var saveHelpers = document.createElement("button");
        saveHelpers.type = "button";
        saveHelpers.className = "button";
        saveHelpers.textContent = "Save helpers";
        saveHelpers.addEventListener("click", async function () {
          var chosen = Array.prototype.map.call(box.querySelectorAll("input:checked"), function (el) { return el.value; });
          var current = helperMap[client.user_id] || [];
          var toAdd = chosen.filter(function (id) { return current.indexOf(id) === -1; });
          var toRemove = current.filter(function (id) { return chosen.indexOf(id) === -1; });
          for (var i = 0; i < toAdd.length; i += 1) {
            var added = await supabase.from("member_helpers").insert({
              client_id: client.user_id,
              helper_id: toAdd[i],
              assigned_by: session.user.id
            });
            if (added.error) {
              showMessage(statusEl, friendlyError(added.error), "error");
              return;
            }
          }
          for (var j = 0; j < toRemove.length; j += 1) {
            var removed = await supabase.from("member_helpers").delete().eq("client_id", client.user_id).eq("helper_id", toRemove[j]);
            if (removed.error) {
              showMessage(statusEl, friendlyError(removed.error), "error");
              return;
            }
          }
          showMessage(statusEl, "Helpers saved.", "ok");
          await renderAdmin(session);
        });
        card.appendChild(box);
        card.appendChild(saveHelpers);
        helpersEl.appendChild(card);
      });
    }

    var auditEl = document.getElementById("admin-audit");
    if (auditEl) {
      auditEl.replaceChildren();
      var auditRows = audit.data || [];
      if (!auditRows.length) {
        var noAudit = document.createElement("p");
        noAudit.textContent = "No admin history has been recorded yet.";
        auditEl.appendChild(noAudit);
      } else {
        var auditTable = document.createElement("table");
        auditTable.className = "admin-table";
        var auditHead = document.createElement("thead");
        var auditHeadRow = document.createElement("tr");
        ["When", "Action", "Person", "Details"].forEach(function (label) {
          var th = document.createElement("th");
          th.textContent = label;
          auditHeadRow.appendChild(th);
        });
        auditHead.appendChild(auditHeadRow);
        auditTable.appendChild(auditHead);
        var auditBody = document.createElement("tbody");
        auditRows.forEach(function (row) {
          var tr = document.createElement("tr");
          var whenTd = document.createElement("td");
          whenTd.textContent = row.occurred_at ? new Date(row.occurred_at).toLocaleString() : "";
          var actionTd = document.createElement("td");
          actionTd.textContent = String(row.action || "").replace(/_/g, " ");
          var personTd = document.createElement("td");
          personTd.textContent = row.target_user_id ? memberName(profiles.data, row.target_user_id) : "—";
          var detailsTd = document.createElement("td");
          detailsTd.textContent = formatAuditDetails(row, profiles.data, sections.data, roleRows);
          tr.appendChild(whenTd);
          tr.appendChild(actionTd);
          tr.appendChild(personTd);
          tr.appendChild(detailsTd);
          auditBody.appendChild(tr);
        });
        auditTable.appendChild(auditBody);
        auditEl.appendChild(auditTable);
      }
    }

    sectionsEl.replaceChildren();
    (sections.data || []).forEach(function (section) {
      var card = document.createElement("article");
      card.className = "admin-card";
      var form = document.createElement("form");
      form.className = "auth-form";
      var titleLabel = document.createElement("label");
      titleLabel.textContent = "Title";
      var titleInput = document.createElement("input");
      titleInput.type = "text";
      titleInput.value = section.title;
      var bodyLabel = document.createElement("label");
      bodyLabel.textContent = "Content";
      var bodyInput = document.createElement("textarea");
      bodyInput.rows = 6;
      bodyInput.value = contentMap[section.id] || "";
      var typeBox = document.createElement("fieldset");
      typeBox.className = "type-picks";
      var legend = document.createElement("legend");
      legend.textContent = "Show this section to";
      typeBox.appendChild(legend);
      roleRows.forEach(function (role) {
        var label = document.createElement("label");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.value = role.id;
        box.checked = (typesBySection[section.id] || []).indexOf(role.id) !== -1;
        label.appendChild(box);
        label.appendChild(document.createTextNode(" Level " + role.level + " · " + role.label));
        typeBox.appendChild(label);
      });
      var save = document.createElement("button");
      save.type = "submit";
      save.className = "button";
      save.textContent = "Save section";
      form.appendChild(titleLabel);
      form.appendChild(titleInput);
      form.appendChild(bodyLabel);
      form.appendChild(bodyInput);
      form.appendChild(typeBox);
      form.appendChild(save);
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        var titleResult = await supabase
          .from("member_sections")
          .update({ title: titleInput.value.trim(), updated_at: new Date().toISOString() })
          .eq("id", section.id);
        var bodyResult = await supabase
          .from("member_section_content")
          .upsert({ section_id: section.id, body: bodyInput.value, updated_at: new Date().toISOString() });
        var chosen = Array.prototype.map.call(typeBox.querySelectorAll("input:checked"), function (el) { return el.value; });
        var deleteTypes = await supabase.from("member_section_roles").delete().eq("section_id", section.id);
        var insertTypes = chosen.length
          ? await supabase.from("member_section_roles").insert(chosen.map(function (roleId) {
              return { section_id: section.id, role_id: roleId };
            }))
          : { error: null };
        if (titleResult.error || bodyResult.error || deleteTypes.error || insertTypes.error) {
          showMessage(statusEl, friendlyError(titleResult.error || bodyResult.error || deleteTypes.error || insertTypes.error), "error");
          return;
        }
        showMessage(statusEl, "Section saved.", "ok");
        await renderAdmin(session);
      });
      card.appendChild(form);
      sectionsEl.appendChild(card);
    });
  }

  async function guardAdminPage() {
    var session = await currentSession();
    if (!session) {
      window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(ADMIN_PAGE));
      return;
    }
    var profileInfo = await loadProfile(session);
    if (profileInfo.missing || !profileInfo.profile || profileInfo.profile.role !== "admin") {
      window.location.replace(MEMBERS_PAGE);
      return;
    }
    var gate = document.getElementById("admin-gate");
    var content = document.getElementById("admin-content");
    if (gate) gate.hidden = true;
    if (content) content.hidden = false;
    var emailEl = document.getElementById("admin-email");
    if (emailEl && session.user.email) emailEl.textContent = session.user.email;

    var form = document.getElementById("admin-new-section");
    if (form && !form.dataset.bound) {
      form.dataset.bound = "1";
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        var title = form.title.value.trim();
        var body = form.body.value;
        if (!title) return;
        var supabase = getClient();
        var insertSection = await supabase
          .from("member_sections")
          .insert({ slug: slugFromTitle(title) + "-" + Date.now().toString().slice(-4), title: title, sort_order: 100 })
          .select("id")
          .maybeSingle();
        if (insertSection.error || !insertSection.data) {
          showMessage(document.getElementById("admin-status"), friendlyError(insertSection.error), "error");
          return;
        }
        var insertBody = await supabase
          .from("member_section_content")
          .insert({ section_id: insertSection.data.id, body: body });
        if (insertBody.error) {
          showMessage(document.getElementById("admin-status"), friendlyError(insertBody.error), "error");
          return;
        }
        var chosen = Array.prototype.map.call(form.querySelectorAll('input[name="roles"]:checked'), function (el) {
          return el.value;
        });
        if (chosen.length) {
          var typeResult = await supabase.from("member_section_roles").insert(chosen.map(function (roleId) {
            return { section_id: insertSection.data.id, role_id: roleId };
          }));
          if (typeResult.error) {
            showMessage(document.getElementById("admin-status"), friendlyError(typeResult.error), "error");
            return;
          }
        }
        form.reset();
        showMessage(document.getElementById("admin-status"), "Section added.", "ok");
        await renderAdmin(session);
      });
    }

    await renderAdmin(session);
    if (window.F2CRelationships && window.F2CRelationships.afterAdmin) {
      await window.F2CRelationships.afterAdmin();
    }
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
    if (!form) return;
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
      var answers = readProfileForm(form);
      var problem = profileProblem(answers) || passwordProblem(password, confirm);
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
        options: {
          emailRedirectTo: siteUrl(MEMBERS_PAGE),
          data: {
            full_name: answers.full_name,
            phone: answers.phone,
            city_state: answers.city_state,
            organization_name: answers.organization_name,
            involvement: answers.involvement
          }
        }
      });
      setBusy(form, false);
      if (alreadyRegistered(result)) {
        showMessage(
          messageEl,
          "That email already has an account. Please log in, or use Forgot password.",
          "error"
        );
        return;
      }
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
    var isAdmin = false;

    if (supabase) {
      supabase.auth.onAuthStateChange(function (event, nextSession) {
        updateNav(nextSession, isAdmin);
        if (event === "PASSWORD_RECOVERY" && pageName() !== RESET_PAGE) {
          window.location.replace(RESET_PAGE + window.location.hash);
        }
      });
      session = await currentSession();
      if (session) {
        var profileInfo = await loadProfile(session);
        isAdmin = !!(profileInfo.profile && profileInfo.profile.role === "admin");
      }
    }

    updateNav(session, isAdmin);

    var page = document.body.getAttribute("data-page");
    if (page === "members") {
      if (!isConfigured()) {
        window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(MEMBERS_PAGE));
        return;
      }
      await guardMembersPage();
    } else if (page === "admin") {
      if (!isConfigured()) {
        window.location.replace(LOGIN_PAGE + "?next=" + encodeURIComponent(ADMIN_PAGE));
        return;
      }
      await guardAdminPage();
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
