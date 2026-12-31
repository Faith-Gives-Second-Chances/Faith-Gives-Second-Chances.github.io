const { chromium } = require("playwright-core");
const fs = require("fs");
const path = require("path");

const BASE = process.env.F2C_TEST_BASE || "http://127.0.0.1:8000";
const ARTIFACTS = process.env.F2C_TEST_ARTIFACTS || "/opt/cursor/artifacts/portal-review";
fs.mkdirSync(ARTIFACTS, { recursive: true });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const MOCK_CONFIG = `
window.F2C_AUTH_CONFIG = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_public_key"
};
`;

const MOCK = `
window.supabase = {
  createClient: function () {
    var storeKey = "f2c-portal-review-store";
    function readStore() {
      var raw = localStorage.getItem(storeKey);
      if (raw) return JSON.parse(raw);
      var initial = {
        session: null,
        profiles: {
          "admin-1": { user_id: "admin-1", email: "admin.fictional@example.com", role: "admin", full_name: "Fictional Admin", assigned_role: null, profile_complete: true, messaging_enabled: false, about_me: "", photo_path: null },
          "mentor-1": { user_id: "mentor-1", email: "mentor.fictional@example.com", role: "member", full_name: "Fictional Mentor", assigned_role: "mentor", profile_complete: true, messaging_enabled: false, about_me: "", photo_path: null, phone: "555-0101", involvement: "I hope to mentor." },
          "volunteer-1": { user_id: "volunteer-1", email: "volunteer.fictional@example.com", role: "member", full_name: "Fictional Volunteer", assigned_role: "volunteer", profile_complete: true, messaging_enabled: true, about_me: "Happy to help.", photo_path: null },
          "staff-1": { user_id: "staff-1", email: "staff.fictional@example.com", role: "member", full_name: "Fictional Staff", assigned_role: "staff", profile_complete: true, messaging_enabled: false, about_me: "", photo_path: null },
          "client-1": { user_id: "client-1", email: "client.fictional@example.com", role: "member", full_name: "Fictional Client", assigned_role: "client", profile_complete: true, messaging_enabled: false, about_me: "", photo_path: null },
          "waiting-1": { user_id: "waiting-1", email: "waiting.fictional@example.com", role: "member", full_name: "Fictional Waiting", assigned_role: null, profile_complete: true, messaging_enabled: false, about_me: "", photo_path: null }
        },
        roles: [
          { id: "board_member", label: "Board member", level: 1, sort_order: 1 },
          { id: "manager", label: "Manager", level: 2, sort_order: 3 },
          { id: "staff", label: "Staff", level: 3, sort_order: 7 },
          { id: "volunteer", label: "Volunteer", level: 3, sort_order: 8 },
          { id: "mentor", label: "Mentor", level: 3, sort_order: 9 },
          { id: "client", label: "Client", level: 4, sort_order: 10 }
        ],
        sections: [
          { id: "sec-welcome", slug: "welcome", title: "Welcome", sort_order: 1 },
          { id: "sec-level-1", slug: "level-1-leadership", title: "Level 1 Leadership", sort_order: 2 },
          { id: "sec-level-3", slug: "level-3-care-team", title: "Level 3 Care Team", sort_order: 4 },
          { id: "sec-level-4", slug: "level-4-clients", title: "Level 4 Clients", sort_order: 5 }
        ],
        content: {
          "sec-welcome": "Fictional welcome notes.",
          "sec-level-1": "Fictional leadership notes.",
          "sec-level-3": "Fictional care team notes.",
          "sec-level-4": "Fictional client notes."
        },
        types: [
          { section_id: "sec-welcome", role_id: "mentor" },
          { section_id: "sec-welcome", role_id: "volunteer" },
          { section_id: "sec-welcome", role_id: "staff" },
          { section_id: "sec-welcome", role_id: "client" },
          { section_id: "sec-level-1", role_id: "board_member" },
          { section_id: "sec-level-3", role_id: "mentor" },
          { section_id: "sec-level-3", role_id: "volunteer" },
          { section_id: "sec-level-3", role_id: "staff" },
          { section_id: "sec-level-4", role_id: "client" }
        ],
        access: {}
      };
      localStorage.setItem(storeKey, JSON.stringify(initial));
      return initial;
    }
    function writeStore(store) { localStorage.setItem(storeKey, JSON.stringify(store)); }
    function currentUser() { return readStore().session && readStore().session.user; }
    return {
      auth: {
        getSession: async function () { return { data: { session: readStore().session }, error: null }; },
        onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
        signInWithPassword: async function ({ email, password }) {
          if (password !== "fictional-pass") return { data: { session: null }, error: { message: "Invalid login credentials" } };
          var store = readStore();
          var match = Object.keys(store.profiles).map(function (id) { return store.profiles[id]; }).find(function (row) { return row.email === email; });
          if (!match) return { data: { session: null }, error: { message: "Invalid login credentials" } };
          store.session = { user: { id: match.user_id, email: match.email } };
          writeStore(store);
          return { data: { session: store.session }, error: null };
        },
        signOut: async function () { var store = readStore(); store.session = null; writeStore(store); return { error: null }; },
        resetPasswordForEmail: async function () { return { data: {}, error: null }; },
        updateUser: async function () { return { data: {}, error: null }; }
      },
      storage: {
        from: function () {
          return {
            createSignedUrl: async function () { return { data: null, error: { message: "No photo" } }; },
            upload: async function () { return { data: null, error: { message: "Upload not used in this review" } }; },
            remove: async function () { return { data: [], error: null }; }
          };
        }
      },
      from: function (table) {
        var filters = {};
        var pendingUpdate = null;
        var api = {
          select: function () { return api; },
          order: function () { return api; },
          limit: function () { return api; },
          eq: function (key, value) { filters[key] = value; return api; },
          maybeSingle: async function () {
            var rows = await api._rows();
            return { data: (rows.data || [])[0] || null, error: rows.error };
          },
          insert: function (payload) {
            return {
              select: function () { return this; },
              maybeSingle: async function () { return { data: payload, error: null }; },
              then: function (resolve) {
                var store = readStore();
                if (table === "section_access") store.access[payload.user_id + ":" + payload.section_id] = payload.status;
                writeStore(store);
                resolve({ data: payload, error: null });
              }
            };
          },
          update: function (payload) { pendingUpdate = payload; return api; },
          upsert: async function () { return { error: null }; },
          then: function (resolve) { api._rows().then(resolve); },
          _rows: async function () {
            var store = readStore();
            var user = currentUser();
            var profile = user && store.profiles[user.id];
            if (pendingUpdate) {
              if (table === "member_profiles" && store.profiles[filters.user_id]) Object.assign(store.profiles[filters.user_id], pendingUpdate);
              if (table === "section_access") store.access[filters.user_id + ":" + filters.section_id] = pendingUpdate.status;
              writeStore(store);
              return { data: null, error: null };
            }
            if (table === "member_profiles") {
              var profiles = Object.keys(store.profiles).map(function (id) { return store.profiles[id]; });
              if (!profile || profile.role !== "admin") profiles = profiles.filter(function (row) { return user && row.user_id === user.id; });
              if (filters.user_id) profiles = profiles.filter(function (row) { return row.user_id === filters.user_id; });
              return { data: profiles, error: null };
            }
            if (table === "member_roles") return { data: store.roles, error: null };
            if (table === "member_sections") {
              var sections = store.sections.filter(function (section) {
                if (profile && profile.role === "admin") return true;
                if (!profile || !profile.assigned_role) return false;
                return store.types.some(function (tag) { return tag.section_id === section.id && tag.role_id === profile.assigned_role; });
              });
              return { data: sections, error: null };
            }
            if (table === "member_section_roles") return { data: store.types, error: null };
            if (table === "member_section_content") {
              return { data: Object.keys(store.content).map(function (id) { return { section_id: id, body: store.content[id] }; }).filter(function (row) {
                if (profile && profile.role === "admin") return true;
                return user && store.access[user.id + ":" + row.section_id] === "approved";
              }), error: null };
            }
            if (table === "section_access") {
              var rows = Object.keys(store.access).map(function (key) {
                var parts = key.split(":");
                return { user_id: parts[0], section_id: parts[1], status: store.access[key] };
              });
              if (!profile || profile.role !== "admin") rows = rows.filter(function (row) { return user && row.user_id === user.id; });
              if (filters.user_id) rows = rows.filter(function (row) { return row.user_id === filters.user_id; });
              return { data: rows, error: null };
            }
            if (table === "member_directory") return { data: [], error: null };
            if (table === "message_threads" || table === "messages" || table === "message_reads") return { data: [], error: null };
            return { data: [], error: null };
          }
        };
        return api;
      }
    };
  }
};
`;

async function withMock(page) {
  await page.route("**/assets/auth-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: MOCK_CONFIG }));
  await page.route("**/assets/supabase.js", (route) => route.fulfill({ contentType: "application/javascript", body: MOCK }));
}

async function signIn(page, email) {
  await page.goto(BASE + "/login.html", { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.removeItem("f2c-portal-review-store"));
  await page.goto(BASE + "/login.html", { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.fill("#password", "fictional-pass");
  await page.click("#login-form button[type=submit]");
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const results = [];
  async function check(name, fn) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await withMock(page);
    try {
      await fn(page);
      results.push({ name, ok: true });
      console.log("PASS", name);
    } catch (error) {
      results.push({ name, ok: false, error: String(error.message || error) });
      console.error("FAIL", name, error.message || error);
    } finally {
      await page.close();
    }
  }

  try {
    await check("logged-out members page goes to login", async (page) => {
      await page.goto(BASE + "/members.html", { waitUntil: "networkidle" });
      await page.waitForURL(/login\.html/, { timeout: 5000 });
    });

    await check("logged-out admin page goes to login", async (page) => {
      await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
      await page.waitForURL(/login\.html/, { timeout: 5000 });
    });

    await check("register form has no role picker", async (page) => {
      await page.goto(BASE + "/register.html", { waitUntil: "networkidle" });
      assert(await page.locator("#involvement").count(), "involvement question missing");
      assert(!(await page.locator("#member_type, select[name=role]").count()), "register should not ask for a role");
    });

    await check("waiting member sees no sections", async (page) => {
      await signIn(page, "waiting.fictional@example.com");
      await page.waitForURL(/members\.html/, { timeout: 5000 });
      await page.waitForSelector("#members-waiting:not([hidden])", { timeout: 5000 });
      assert(!(await page.locator("#section-list article").count()), "waiting member should see no sections");
      assert(!(await page.locator("#admin-content").count()), "waiting member should not be on admin");
    });

    await check("mentor sees level 3 and not level 1 or 4", async (page) => {
      await signIn(page, "mentor.fictional@example.com");
      await page.waitForSelector("#members-content:not([hidden])", { timeout: 5000 });
      const text = await page.locator("#section-list").innerText();
      assert(/Welcome/.test(text) && /Level 3 Care Team/.test(text), "mentor should see welcome and level 3");
      assert(!/Level 1 Leadership/.test(text) && !/Level 4 Clients/.test(text), "mentor should not see other levels");
      assert(!/Fictional care team notes/.test(text), "mentor should not see notes before approval");
      assert(/Mentor/.test(await page.locator("#profile-card").innerText()), "profile card should show Mentor");
    });

    await check("client sees level 4 and not level 3", async (page) => {
      await signIn(page, "client.fictional@example.com");
      await page.waitForSelector("#members-content:not([hidden])", { timeout: 5000 });
      const text = await page.locator("#section-list").innerText();
      assert(/Level 4 Clients/.test(text), "client should see level 4");
      assert(!/Level 3 Care Team/.test(text) && !/Level 1 Leadership/.test(text), "client should not see staff sections");
    });

    await check("volunteer and staff share level 3 visibility", async (page) => {
      await signIn(page, "volunteer.fictional@example.com");
      await page.waitForSelector("#members-content:not([hidden])", { timeout: 5000 });
      const volunteer = await page.locator("#section-list").innerText();
      await signIn(page, "staff.fictional@example.com");
      await page.waitForSelector("#members-content:not([hidden])", { timeout: 5000 });
      const staff = await page.locator("#section-list").innerText();
      assert(/Level 3 Care Team/.test(volunteer) && /Level 3 Care Team/.test(staff), "volunteer and staff should both see level 3");
      assert(!/Level 1 Leadership/.test(volunteer) && !/Level 1 Leadership/.test(staff), "neither should see level 1");
    });

    await check("member cannot open admin page", async (page) => {
      await signIn(page, "mentor.fictional@example.com");
      await page.waitForURL(/members\.html/, { timeout: 5000 });
      await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
      await page.waitForURL(/members\.html/, { timeout: 5000 });
    });

    await check("admin can open admin page and see fictional member", async (page) => {
      await signIn(page, "admin.fictional@example.com");
      await page.waitForURL(/members\.html/, { timeout: 5000 });
      await page.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
      await page.waitForSelector("#admin-content:not([hidden])", { timeout: 5000 });
      await page.waitForFunction(() => /mentor\.fictional@example.com/.test(document.getElementById("admin-members").innerText), null, { timeout: 5000 });
      const text = await page.locator("#admin-content").innerText();
      assert(/Mentor/.test(text) && /Client/.test(text), "admin role list should include Mentor and Client");
      assert(!/master switch/i.test(text), "admin page should not have a master messenger switch");
      await page.screenshot({ path: path.join(ARTIFACTS, "admin_fictional.png"), fullPage: true });
    });

    await check("messaging stays off until enabled", async (page) => {
      await signIn(page, "mentor.fictional@example.com");
      await page.waitForSelector("#messenger:not([hidden])", { timeout: 5000 });
      const text = await page.locator("#messenger").innerText();
      assert(/Messaging is off/.test(text), "mentor messaging should start off");
      assert(/not for emergencies/i.test(text), "messenger should show the crisis note");
    });

    const failed = results.filter((row) => !row.ok);
    fs.writeFileSync(path.join(ARTIFACTS, "results.json"), JSON.stringify(results, null, 2));
    if (failed.length) {
      console.error("FAILED", failed.length);
      process.exitCode = 1;
    } else {
      console.log("ALL PASS", results.length);
    }
  } finally {
    await browser.close();
  }
})();
