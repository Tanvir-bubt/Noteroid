const ApiAdapter = (() => {
  const API_BASE = "http://127.0.0.1:5000/api";
  const KEYS = {
    notes: "noteroid_notes",
    user: "noteroid_user",
    theme: "noteroid_theme",
    settings: "noteroid_settings",
    users: "noteroid_users",
    activity: "noteroid_activity"
  };

  const seedNotes = [
    {
      id: crypto.randomUUID(), title: "Product Roadmap",
      content: "Plan the next release around search, collaboration, and a cleaner editor experience.",
      tags: ["product", "planning"], pinned: true, shared: true,
      createdAt: "2026-08-01T10:00:00.000Z", updatedAt: "2026-08-07T09:30:00.000Z"
    },
    {
      id: crypto.randomUUID(), title: "Team Meeting Notes",
      content: "Discussed sprint goals, backend integration, database schema, and API responsibilities.",
      tags: ["meetings", "team"], pinned: false, shared: false,
      createdAt: "2026-08-03T12:00:00.000Z", updatedAt: "2026-08-06T14:20:00.000Z"
    },
    {
      id: crypto.randomUUID(), title: "Research Ideas",
      content: "Explore privacy-aware collaboration, edge computing, and efficient data synchronization.",
      tags: ["research"], pinned: false, shared: true,
      createdAt: "2026-08-04T08:15:00.000Z", updatedAt: "2026-08-05T16:10:00.000Z"
    }
  ];

  const seedUsers = [
    { name: "Shiby Rahman", email: "admin@noteroid.local", role: "Admin", joined: "2026-01-10", status: "Active" },
    { name: "Nadia Hasan", email: "nadia@noteroid.local", role: "User", joined: "2026-02-18", status: "Active" },
    { name: "Arif Khan", email: "arif@noteroid.local", role: "User", joined: "2026-03-02", status: "Active" },
    { name: "Demo Guest", email: "guest@noteroid.local", role: "Guest", joined: "2026-04-12", status: "Inactive" }
  ];

  const read = (key, fallback) => {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch { return fallback; }
  };
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

  function seed() {
    if (!localStorage.getItem(KEYS.notes)) write(KEYS.notes, seedNotes);
    if (!localStorage.getItem(KEYS.users)) write(KEYS.users, seedUsers);
    if (!localStorage.getItem(KEYS.settings)) write(KEYS.settings, {
      notifications: { email: true, product: true, mentions: true, weekly: false },
      fontSize: "15px"
    });
    if (!localStorage.getItem(KEYS.activity)) write(KEYS.activity, [
      { text: "Workspace initialized", time: new Date().toISOString() },
      { text: "Sample notes created", time: new Date().toISOString() }
    ]);
  }

  async function request(path, options = {}) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        headers: { "Content-Type": "application/json" }, ...options
      });
      if (!response.ok) throw new Error("API request failed");
      return await response.json();
    } catch {
      return null;
    }
  }

  return {
    init: async () => seed(),
    getNotes: async () => read(KEYS.notes, []),
    saveNote: async note => {
      const notes = read(KEYS.notes, []);
      const index = notes.findIndex(n => n.id === note.id);
      if (index >= 0) notes[index] = note; else notes.unshift(note);
      write(KEYS.notes, notes);
      return note;
    },
    deleteNote: async id => {
      write(KEYS.notes, read(KEYS.notes, []).filter(n => n.id !== id));
      return true;
    },
    getUser: async () => read(KEYS.user, null),
    saveUser: async user => { write(KEYS.user, user); return user; },
    logout: async () => { localStorage.removeItem(KEYS.user); },
    getTheme: async () => localStorage.getItem(KEYS.theme) || "dark",
    saveTheme: async theme => localStorage.setItem(KEYS.theme, theme),
    getSettings: async () => read(KEYS.settings, {}),
    saveSettings: async settings => { write(KEYS.settings, settings); return settings; },
    getUsers: async () => read(KEYS.users, []),
    getActivity: async () => read(KEYS.activity, []),
    addActivity: async text => {
      const list = read(KEYS.activity, []);
      list.unshift({ text, time: new Date().toISOString() });
      write(KEYS.activity, list.slice(0, 30));
    },
    apiBase: API_BASE,
    request
  };
})();

const state = {
  user: null,
  notes: [],
  selectedNoteId: null,
  view: "editor",
  search: "",
  activeTag: "",
  theme: "dark",
  settingsTab: "profile",
  settings: {},
  menuNoteId: null,
  authTab: "login",
  shareMode: "private"
};

const TAG_COLORS = ["#818cf8", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#c084fc", "#2dd4bf", "#f97316", "#a3e635"];

const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
}[char]));

const formatDate = value => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
const countWords = text => text.trim() ? text.trim().split(/\s+/).length : 0;
const getSelectedNote = () => state.notes.find(n => n.id === state.selectedNoteId);

function createNote() {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(), title: "Untitled note", content: "",
    tags: [], pinned: false, shared: false, createdAt: now, updatedAt: now
  };
}

async function init() {
  await ApiAdapter.init();
  state.notes = await ApiAdapter.getNotes();
  state.user = await ApiAdapter.getUser();
  state.theme = await ApiAdapter.getTheme();
  state.settings = await ApiAdapter.getSettings();
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.setProperty("--font-size", state.settings.fontSize || "15px");

  if (state.user && state.user.role === "Guest") {
    state.notes = state.notes.slice(0, 1);
  }
  state.selectedNoteId = state.notes[0]?.id || null;

  bindEvents();
  render();
}

function bindEvents() {
  $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("collapsed"));
  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#newNoteBtn").addEventListener("click", createAndOpenNote);
  $("#searchInput").addEventListener("input", event => {
    state.search = event.target.value.toLowerCase();
    renderSidebar();
  });
  $("#authBtn").addEventListener("click", () => state.user ? renderAccountModal() : renderAuthModal());
  $("#guestSignInBtn").addEventListener("click", renderAuthModal);
  $("#sidebarSettingsBtn").addEventListener("click", () => {
    if (!state.user || state.user.role === "Guest") return renderAuthModal();
    state.view = "settings"; render();
  });
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault(); $("#searchInput").focus();
    }
    if (event.key === "Escape") closeModal();
  });
}

function render() {
  renderSidebar();
  renderAccountMini();
  $("#breadcrumb").textContent = `Workspace / ${state.view.charAt(0).toUpperCase() + state.view.slice(1)}`;
  $("#themeToggle").textContent = state.theme === "dark" ? "☀" : "☾";

  if (state.view === "editor") renderEditor();
  if (state.view === "dashboard") renderDashboard();
  if (state.view === "settings") renderSettings();
  if (state.view === "admin") renderAdmin();
}

function filteredNotes() {
  return state.notes.filter(note => {
    const searchMatch = !state.search ||
      note.title.toLowerCase().includes(state.search) ||
      note.content.toLowerCase().includes(state.search);
    const tagMatch = !state.activeTag || note.tags.includes(state.activeTag);
    return searchMatch && tagMatch;
  });
}

function renderSidebar() {
  const allTags = [...new Set(state.notes.flatMap(note => note.tags))].sort();
  $("#tagFilters").innerHTML = allTags.map(tag =>
    `<button class="tag-chip ${state.activeTag === tag ? "active" : ""}" data-action="filter-tag" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`
  ).join("");

  const notes = filteredNotes();
  const pinned = notes.filter(note => note.pinned);
  const regular = notes.filter(note => !note.pinned);

  if (!state.user) {
    $("#guestUpsell").classList.remove("hidden");
  } else {
    $("#guestUpsell").classList.add("hidden");
  }

  $("#sidebarContent").innerHTML = `
    ${pinned.length ? `<div class="section-label">Pinned <span>${pinned.length}</span></div>${pinned.map(renderNoteRow).join("")}` : ""}
    <div class="section-label">All notes <span>${regular.length}</span></div>
    ${regular.length ? regular.map(renderNoteRow).join("") : `<div class="empty-state">No notes found.</div>`}
  `;
}

function renderNoteRow(note) {
  return `<div class="note-row ${note.id === state.selectedNoteId ? "active" : ""}" data-note-id="${note.id}">
    <div class="note-row-main" data-action="open-note">
      <div class="note-row-title">${note.pinned ? "📌 " : ""}${escapeHtml(note.title || "Untitled note")}</div>
      <div class="note-row-preview">${escapeHtml(note.content || "Empty note")}</div>
    </div>
    <button class="note-menu-btn" data-action="note-menu" data-id="${note.id}">⋯</button>
    ${state.menuNoteId === note.id ? `<div class="note-menu">
      <button data-action="rename" data-id="${note.id}">Rename</button>
      <button data-action="pin" data-id="${note.id}">${note.pinned ? "Unpin" : "Pin"}</button>
      <button data-action="share" data-id="${note.id}">Share</button>
      <button class="delete-item" data-action="delete" data-id="${note.id}">Delete</button>
    </div>` : ""}
  </div>`;
}

function renderAccountMini() {
  const user = state.user;
  $("#accountMini").innerHTML = user ? `
    <div class="mini-avatar">${initials(user.name)}</div>
    <div><div class="account-name">${escapeHtml(user.name)}</div><div class="account-role">${user.role}</div></div>
  ` : `<div class="mini-avatar">G</div><div><div class="account-name">Guest</div><div class="account-role">Local draft</div></div>`;
}

function renderEditor() {
  if (!state.selectedNoteId) {
    state.selectedNoteId = state.notes[0]?.id || null;
  }
  const note = getSelectedNote();
  if (!note) {
    $("#viewContainer").innerHTML = `<div class="editor-view"><div class="empty-state">Create a note to begin.</div></div>`;
    return;
  }

  $("#viewContainer").innerHTML = `
    <section class="editor-view">
      <div class="editor-toolbar">
        <button class="tool-btn" data-editor-action="pin">${note.pinned ? "📌 Unpin" : "📍 Pin"}</button>
        <button class="tool-btn" data-editor-action="share">↗ Share</button>
        <button class="tool-btn" data-editor-action="export-txt">TXT</button>
        <button class="tool-btn" data-editor-action="export-json">JSON</button>
        <span class="toolbar-spacer"></span>
        <span id="saveStatus" class="save-status">${state.user && state.user.role !== "Guest" ? "Saved ✓" : "Not saved"}</span>
        <button class="tool-btn" data-editor-action="delete">Delete</button>
      </div>
      <div class="editor-content">
        <input id="noteTitle" class="title-input" value="${escapeHtml(note.title)}" placeholder="Note title">
        <textarea id="noteContent" class="note-textarea" placeholder="Start writing...">${escapeHtml(note.content)}</textarea>
        <div class="tags-area">
          ${note.tags.map((tag, index) => `<span class="tag" style="--tag-color:${TAG_COLORS[index % TAG_COLORS.length]}">#${escapeHtml(tag)} <button data-action="remove-tag" data-tag="${escapeHtml(tag)}">×</button></span>`).join("")}
          <input id="tagInput" class="tag-input" placeholder="Add tag..." aria-label="Add tag">
        </div>
      </div>
      <footer class="editor-footer">
        <span id="wordCount">${countWords(note.content)} words</span>
        <span id="charCount">${note.content.length} characters</span>
        <span class="footer-spacer"></span>
        ${state.user?.role === "Guest" || !state.user ? `<span>Guest draft • <button class="tool-btn" data-editor-action="save">Sign in to save</button></span>` : ""}
      </footer>
    </section>
  `;

  const title = $("#noteTitle");
  const content = $("#noteContent");
  const tagInput = $("#tagInput");
  title.addEventListener("input", () => updateCurrentNote({ title: title.value }));
  content.addEventListener("input", () => {
    updateCurrentNote({ content: content.value });
    autoResize(content);
    updateCounters(content.value);
  });
  tagInput.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag(tagInput.value);
      tagInput.value = "";
    }
  });
  autoResize(content);
}

function updateCurrentNote(changes) {
  const note = getSelectedNote();
  if (!note) return;
  Object.assign(note, changes, { updatedAt: new Date().toISOString() });
  updateSaveStatus();
  scheduleAutoSave();
  renderSidebar();
}

let saveTimer;
function scheduleAutoSave() {
  if (!state.user || state.user.role === "Guest") return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const note = getSelectedNote();
    if (!note) return;
    await ApiAdapter.saveNote(note);
    $("#saveStatus") && ($("#saveStatus").textContent = "Saved ✓");
  }, 800);
}

function updateSaveStatus() {
  const element = $("#saveStatus");
  if (element && state.user && state.user.role !== "Guest") element.textContent = "Saving…";
}

function updateCounters(text) {
  if ($("#wordCount")) $("#wordCount").textContent = `${countWords(text)} words`;
  if ($("#charCount")) $("#charCount").textContent = `${text.length} characters`;
}

function autoResize(element) {
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}

function addTag(raw) {
  const note = getSelectedNote();
  if (!note) return;
  const tag = raw.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
  if (!tag || note.tags.includes(tag)) return;
  note.tags.push(tag);
  note.updatedAt = new Date().toISOString();
  renderEditor();
  if (state.user && state.user.role !== "Guest") ApiAdapter.saveNote(note);
}

function removeTag(tag) {
  const note = getSelectedNote();
  if (!note) return;
  note.tags = note.tags.filter(item => item !== tag);
  note.updatedAt = new Date().toISOString();
  renderEditor();
  if (state.user && state.user.role !== "Guest") ApiAdapter.saveNote(note);
}

async function createAndOpenNote() {
  if (!state.user && state.notes.length >= 1) return renderSavePrompt();
  if (state.user?.role === "Guest" && state.notes.length >= 1) return renderSavePrompt();
  const note = createNote();
  state.notes.unshift(note);
  state.selectedNoteId = note.id;
  state.view = "editor";
  if (state.user && state.user.role !== "Guest") await ApiAdapter.saveNote(note);
  render();
  toast("New note created", "success");
}

async function deleteCurrentNote(id = state.selectedNoteId) {
  if (!id) return;
  if (!state.user || state.user.role === "Guest") {
    return renderSavePrompt();
  }
  const note = state.notes.find(n => n.id === id);
  state.notes = state.notes.filter(n => n.id !== id);
  await ApiAdapter.deleteNote(id);
  if (state.selectedNoteId === id) state.selectedNoteId = state.notes[0]?.id || null;
  state.menuNoteId = null;
  await ApiAdapter.addActivity(`Deleted note "${note?.title || "Untitled note"}"`);
  render();
  toast("Note deleted", "success");
}

async function togglePin(id = state.selectedNoteId) {
  if (!state.user || state.user.role === "Guest") return renderSavePrompt();
  const note = state.notes.find(n => n.id === id);
  if (!note) return;
  note.pinned = !note.pinned;
  note.updatedAt = new Date().toISOString();
  await ApiAdapter.saveNote(note);
  state.menuNoteId = null;
  render();
  toast(note.pinned ? "Note pinned" : "Note unpinned", "success");
}

function renameNote(id) {
  const note = state.notes.find(n => n.id === id);
  if (!note) return;
  const row = document.querySelector(`[data-note-id="${id}"] .note-row-title`);
  if (!row) return;
  const input = document.createElement("input");
  input.className = "inline-rename";
  input.value = note.title;
  row.replaceWith(input);
  input.focus();
  input.select();
  const commit = async () => {
    note.title = input.value.trim() || "Untitled note";
    note.updatedAt = new Date().toISOString();
    await ApiAdapter.saveNote(note);
    state.menuNoteId = null;
    renderSidebar();
    if (state.selectedNoteId === id) renderEditor();
  };
  input.addEventListener("keydown", e => { if (e.key === "Enter") commit(); });
  input.addEventListener("blur", commit, { once: true });
}

function openNote(id) {
  state.selectedNoteId = id;
  state.view = "editor";
  state.menuNoteId = null;
  render();
}

function renderDashboard() {
  if (!state.user || state.user.role === "Guest") return renderAuthModal();
  const totalWords = state.notes.reduce((sum, note) => sum + countWords(note.content), 0);
  const shared = state.notes.filter(note => note.shared).length;
  $("#viewContainer").innerHTML = `
    <section class="dashboard">
      <div class="page-heading"><h1>Dashboard</h1><p>A quick overview of your workspace.</p></div>
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">Total notes</div><div class="stat-value">${state.notes.length}</div></div>
        <div class="stat-card"><div class="stat-label">Words written</div><div class="stat-value">${totalWords.toLocaleString()}</div></div>
        <div class="stat-card"><div class="stat-label">Shared notes</div><div class="stat-value">${shared}</div></div>
      </div>
      <div class="note-grid">
        <div class="note-card new-card" data-dashboard-action="new">＋ New note</div>
        ${[...state.notes].sort((a,b) => new Date(b.updatedAt)-new Date(a.updatedAt)).map(note => `
          <article class="note-card" data-dashboard-action="open" data-id="${note.id}">
            <h3>${note.pinned ? "📌 " : ""}${escapeHtml(note.title)}</h3>
            <p>${escapeHtml(note.content || "Empty note")}</p>
            <div class="card-meta"><span>${countWords(note.content)} words</span><span>•</span><span>${formatDate(note.updatedAt)}</span></div>
          </article>`).join("")}
      </div>
    </section>`;
  document.querySelectorAll("[data-dashboard-action]").forEach(el => {
    el.addEventListener("click", () => {
      if (el.dataset.dashboardAction === "new") createAndOpenNote();
      else openNote(el.dataset.id);
    });
  });
}

function renderSettings() {
  if (!state.user || state.user.role === "Guest") return renderAuthModal();
  const tabs = ["profile", "notifications", "security", "appearance"];
  let content = "";

  if (state.settingsTab === "profile") {
    content = `<form id="profileForm" class="settings-panel">
      <div class="form-group"><label>Name</label><input id="profileName" class="form-input" value="${escapeHtml(state.user.name)}"></div>
      <div class="form-group"><label>Email</label><input class="form-input" value="${escapeHtml(state.user.email)}" disabled></div>
      <div class="form-group"><label>Bio</label><textarea id="profileBio" class="form-textarea">${escapeHtml(state.user.bio || "")}</textarea></div>
      <button class="primary-btn">Save profile</button>
    </form>`;
  }

  if (state.settingsTab === "notifications") {
    const n = state.settings.notifications || {};
    content = `<div class="settings-panel">${[
      ["email", "Email notifications", "Receive important workspace emails."],
      ["product", "Product updates", "Get information about new features."],
      ["mentions", "Mentions", "Notify me when someone mentions me."],
      ["weekly", "Weekly summary", "Receive a weekly workspace summary."]
    ].map(([key, title, desc]) => `<div class="setting-row"><div><strong>${title}</strong><span>${desc}</span></div><button class="switch ${n[key] ? "on" : ""}" data-setting-toggle="${key}"></button></div>`).join("")}</div>`;
  }

  if (state.settingsTab === "security") {
    content = `<div class="settings-panel">
      <div class="panel" style="padding:18px;margin-bottom:15px">
        <h3>Change password</h3>
        <div class="form-group"><label>Current password</label><input type="password" class="form-input"></div>
        <div class="form-group"><label>New password</label><input type="password" class="form-input"></div>
        <button class="secondary-btn" data-security-action="password">Update password</button>
      </div>
      <div class="panel" style="padding:18px"><h3>Two-factor authentication</h3><p style="color:var(--muted);font-size:12px">Add another layer of protection to your account.</p><button class="secondary-btn" data-security-action="2fa">Enable 2FA</button></div>
    </div>`;
  }

  if (state.settingsTab === "appearance") {
    content = `<div class="settings-panel">
      <div class="setting-row"><div><strong>Theme</strong><span>Choose the workspace appearance.</span></div><select id="appearanceTheme" class="form-select" style="width:150px"><option value="dark" ${state.theme==="dark"?"selected":""}>Dark</option><option value="light" ${state.theme==="light"?"selected":""}>Light</option></select></div>
      <div class="setting-row"><div><strong>Font size</strong><span>Adjust editor text size.</span></div><select id="fontSize" class="form-select" style="width:150px"><option value="14px">Small</option><option value="15px">Medium</option><option value="17px">Large</option></select></div>
    </div>`;
  }

  $("#viewContainer").innerHTML = `<section class="settings">
    <div class="page-heading"><h1>Settings</h1><p>Manage your workspace preferences.</p></div>
    <div class="settings-tabs">${tabs.map(tab => `<button class="settings-tab ${state.settingsTab===tab?"active":""}" data-settings-tab="${tab}">${tab[0].toUpperCase()+tab.slice(1)}</button>`).join("")}</div>
    ${content}
  </section>`;

  if ($("#fontSize")) $("#fontSize").value = state.settings.fontSize || "15px";
  document.querySelectorAll("[data-settings-tab]").forEach(btn => btn.addEventListener("click", () => {
    state.settingsTab = btn.dataset.settingsTab; renderSettings();
  }));
  $("#profileForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    state.user.name = $("#profileName").value.trim() || state.user.name;
    state.user.bio = $("#profileBio").value.trim();
    await ApiAdapter.saveUser(state.user); render(); toast("Profile saved", "success");
  });
  document.querySelectorAll("[data-setting-toggle]").forEach(btn => btn.addEventListener("click", async () => {
    const key = btn.dataset.settingToggle;
    state.settings.notifications[key] = !state.settings.notifications[key];
    await ApiAdapter.saveSettings(state.settings); renderSettings();
  }));
  $("#appearanceTheme")?.addEventListener("change", async e => {
    await setTheme(e.target.value); renderSettings();
  });
  $("#fontSize")?.addEventListener("change", async e => {
    state.settings.fontSize = e.target.value;
    document.documentElement.style.setProperty("--font-size", e.target.value);
    await ApiAdapter.saveSettings(state.settings);
    toast("Font size updated", "success");
  });
  document.querySelectorAll("[data-security-action]").forEach(btn => btn.addEventListener("click", () => toast(btn.dataset.securityAction === "2fa" ? "2FA setup opened" : "Password updated", "success")));
}

async function renderAdmin() {
  if (!state.user || state.user.role !== "Admin") {
    toast("Admin access required", "error"); state.view = "editor"; render(); return;
  }
  const users = await ApiAdapter.getUsers();
  const activity = await ApiAdapter.getActivity();
  $("#viewContainer").innerHTML = `<section class="admin">
    <div class="page-heading"><h1>Admin Console</h1><p>Workspace administration and activity.</p></div>
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-label">Team members</div><div class="stat-value">${users.length}</div></div>
      <div class="stat-card"><div class="stat-label">Active users</div><div class="stat-value">${users.filter(u=>u.status==="Active").length}</div></div>
      <div class="stat-card"><div class="stat-label">Notes in workspace</div><div class="stat-value">${state.notes.length}</div></div>
    </div>
    <div class="panel" style="padding:0;margin-bottom:18px">
      <div style="padding:17px"><h3 style="margin:0">Team members</h3></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Status</th></tr></thead><tbody>
      ${users.map(user => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td><span class="badge ${user.role.toLowerCase()}">${user.role}</span></td><td>${formatDate(user.joined)}</td><td><span class="badge ${user.status.toLowerCase()}">${user.status}</span></td></tr>`).join("")}
      </tbody></table></div>
    </div>
    <div class="panel" style="padding:15px"><h3 style="margin:0 0 4px">Recent activity</h3><div class="activity-list">${activity.slice(0,8).map(item => `<div class="activity-item">${escapeHtml(item.text)}<span>${formatDate(item.time)} · ${new Date(item.time).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span></div>`).join("")}</div></div>
  </section>`;
}

function renderAuthModal() {
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close>×</button>
      <h2>Welcome to NoteRoid</h2>
      <div class="modal-subtitle">Sign in to save and manage your workspace.</div>
      <div class="auth-tabs">
        <button class="auth-tab ${state.authTab==="login"?"active":""}" data-auth-tab="login">Sign in</button>
        <button class="auth-tab ${state.authTab==="signup"?"active":""}" data-auth-tab="signup">Sign up</button>
      </div>
      <div class="hint">Demo Admin: <strong>admin@noteroid.local</strong><br>Any other email signs in as a User. Leave email empty to continue as Guest.</div>
      <div class="form-group"><label>Email</label><input id="authEmail" class="form-input" type="email" placeholder="you@example.com"></div>
      <div class="form-group"><label>Password</label><input id="authPassword" class="form-input" type="password" placeholder="••••••••"></div>
      <button id="googleBtn" class="secondary-btn full-btn">Continue with Google (demo)</button>
      <div class="modal-actions"><button class="primary-btn" id="authSubmit">${state.authTab==="login"?"Sign in":"Create account"}</button></div>
    </div>
  `);
  document.querySelectorAll("[data-auth-tab]").forEach(btn => btn.addEventListener("click", () => {
    state.authTab = btn.dataset.authTab; renderAuthModal();
  }));
  $("#authSubmit").addEventListener("click", login);
  $("#googleBtn").addEventListener("click", () => login("google@noteroid.local"));
}

async function login(forcedEmail) {
  const email = forcedEmail || $("#authEmail").value.trim();
  if (!email) { closeModal(); toast("Continuing as Guest", "success"); return; }
  const isAdmin = email.toLowerCase() === "admin@noteroid.local";
  state.user = {
    id: crypto.randomUUID(),
    name: isAdmin ? "Shiby Rahman" : email.split("@")[0].replace(/[._-]/g, " "),
    email,
    role: isAdmin ? "Admin" : "User",
    bio: ""
  };
  await ApiAdapter.saveUser(state.user);
  closeModal();
  if (state.notes.length === 0) {
    const note = createNote(); state.notes.push(note); state.selectedNoteId = note.id;
  }
  await ApiAdapter.addActivity(`${state.user.name} signed in`);
  render();
  toast(`Signed in as ${state.user.role}`, "success");
}

function renderSavePrompt() {
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close>×</button>
      <h2>Save your notes</h2>
      <div class="modal-subtitle">Guest notes are temporary. Sign in to save, pin, rename, and manage notes.</div>
      <div class="hint">Your current draft remains visible while you sign in.</div>
      <div class="modal-actions"><button class="secondary-btn" data-modal-close>Keep writing</button><button class="primary-btn" id="savePromptSignIn">Sign in</button></div>
    </div>`);
  $("#savePromptSignIn").addEventListener("click", renderAuthModal);
}

function renderShareModal(id = state.selectedNoteId) {
  const note = state.notes.find(n => n.id === id);
  if (!note) return;
  const guest = !state.user || state.user.role === "Guest";
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close>×</button>
      <h2>Share note</h2>
      <div class="modal-subtitle">${escapeHtml(note.title)}</div>
      ${guest ? `<div class="hint">Guest share links expire after 7 days. Sign in for permanent sharing.</div>` : ""}
      <div class="share-toggle">
        <button class="${state.shareMode==="private"?"active":""}" data-share-mode="private">Private</button>
        <button class="${state.shareMode==="public"?"active":""}" data-share-mode="public">Public</button>
      </div>
      <div class="form-group"><label>Share link</label><input id="shareLink" class="form-input" readonly value="http://127.0.0.1:5000/share/${note.id}${guest ? "?expires=7d" : ""}"></div>
      ${!guest ? `<div class="form-group"><label>Invite by email</label><input id="inviteEmail" class="form-input" type="email" placeholder="teammate@example.com"></div>` : ""}
      <div class="modal-actions"><button class="secondary-btn" id="copyLink">Copy link</button><button class="primary-btn" id="shareDone">Done</button></div>
    </div>`);
  document.querySelectorAll("[data-share-mode]").forEach(btn => btn.addEventListener("click", () => {
    state.shareMode = btn.dataset.shareMode;
    renderShareModal(id);
  }));
  $("#copyLink").addEventListener("click", async () => {
    const link = $("#shareLink").value;
    try { await navigator.clipboard.writeText(link); } catch {}
    note.shared = true;
    if (state.user && state.user.role !== "Guest") await ApiAdapter.saveNote(note);
    toast("Link copied to clipboard", "success");
  });
  $("#shareDone").addEventListener("click", () => { closeModal(); render(); });
}

function renderAccountModal() {
  const user = state.user;
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close>×</button>
      <h2>${escapeHtml(user.name)}</h2>
      <div class="modal-subtitle">${escapeHtml(user.email)} · ${user.role}</div>
      <div class="modal-actions">
        ${user.role !== "Guest" ? `<button class="secondary-btn" id="accountSettings">Settings</button>${user.role==="Admin" ? `<button class="secondary-btn" id="accountAdmin">Admin</button>` : ""}` : ""}
        <button class="danger-btn" id="logoutBtn">Sign out</button>
      </div>
    </div>`);
  $("#accountSettings")?.addEventListener("click", () => { closeModal(); state.view="settings"; render(); });
  $("#accountAdmin")?.addEventListener("click", () => { closeModal(); state.view="admin"; render(); });
  $("#logoutBtn").addEventListener("click", async () => {
    await ApiAdapter.logout(); state.user = null;
    state.notes = (await ApiAdapter.getNotes()).slice(0,1);
    state.selectedNoteId = state.notes[0]?.id || null;
    closeModal(); state.view="editor"; render(); toast("Signed out", "success");
  });
}

function openModal(content) {
  $("#modalRoot").innerHTML = `<div class="modal-backdrop">${content}</div>`;
  $("#modalRoot").style.pointerEvents = "auto";
}

function closeModal() {
  $("#modalRoot").innerHTML = "";
  $("#modalRoot").style.pointerEvents = "none";
}

function toast(message, type = "success") {
  const element = document.createElement("div");
  element.className = `toast ${type}`;
  element.textContent = message;
  $("#toastRoot").appendChild(element);
  setTimeout(() => element.remove(), 3000);
}

async function toggleTheme() {
  await setTheme(state.theme === "dark" ? "light" : "dark");
}

async function setTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  await ApiAdapter.saveTheme(theme);
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join("").toUpperCase() || "U";
}

function exportNote(type) {
  const note = getSelectedNote();
  if (!note) return;
  const data = type === "txt"
    ? `${note.title}\n\n${note.content}\n\nTags: ${note.tags.map(t => "#"+t).join(" ")}`
    : JSON.stringify(note, null, 2);
  const blob = new Blob([data], { type: type === "txt" ? "text/plain" : "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${note.title.replace(/[^\w-]+/g, "_") || "note"}.${type}`;
  anchor.click();
  URL.revokeObjectURL(url);
  toast(`Exported as .${type}`, "success");
}

function handleDocumentClick(event) {
  const actionElement = event.target.closest("[data-action]");
  if (actionElement) {
    const action = actionElement.dataset.action;
    const id = actionElement.dataset.id || actionElement.closest("[data-note-id]")?.dataset.noteId;
    if (action === "open-note") return openNote(id);
    if (action === "note-menu") { state.menuNoteId = state.menuNoteId === id ? null : id; return renderSidebar(); }
    if (action === "rename") return renameNote(id);
    if (action === "pin") return togglePin(id);
    if (action === "share") return renderShareModal(id);
    if (action === "delete") return deleteCurrentNote(id);
    if (action === "filter-tag") {
      state.activeTag = state.activeTag === actionElement.dataset.tag ? "" : actionElement.dataset.tag;
      return renderSidebar();
    }
    if (action === "remove-tag") return removeTag(actionElement.dataset.tag);
  }

  const editorAction = event.target.closest("[data-editor-action]")?.dataset.editorAction;
  if (editorAction === "pin") return togglePin();
  if (editorAction === "share") return renderShareModal();
  if (editorAction === "delete") return deleteCurrentNote();
  if (editorAction === "save") return renderSavePrompt();
  if (editorAction === "export-txt") return exportNote("txt");
  if (editorAction === "export-json") return exportNote("json");

  if (event.target.matches("[data-modal-close]") || event.target.classList.contains("modal-backdrop")) closeModal();
}

init();
