const API_BASE = "http://127.0.0.1:5000";
const ApiAdapter = (() => {
  async function request(path, options = {}) {
    try {
      const response = await fetch(
        `${API_BASE}${path}`, {
          credentials: "include",
          headers: { "Content-Type": "application/json", ...(options.headers || {}) },
          ...options
        }
      );
      const data = await response.json().catch(() => null);
      return { ok: response.ok, status: response.status, data };
    } catch (error) { console.error( "API request failed:", error);
      return { ok: false, status: 0, data: null };
    }
  }
  return {
    getCurrentUser: async () => { return request( "/auth/me"); },
    login: async ( email, password) => {
      return request( "/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password })
        });
    },
    register: async ( username, email, password) => {
      return request( "/auth/register", {
          method: "POST",
          body: JSON.stringify({ username, email, password })
        });
    },
    logout: async () => { return request( "/auth/logout", { method: "POST" }); },
    updateUser: async ( data) => {
      return request( "/auth/update/", {
          method: "POST",
          body: JSON.stringify( data)
        });
    },
    getNotes: async () => { return request( "/api/notes"); },
    getNote: async ( url) => { return request( `/api/notes/${encodeURIComponent(url)}`); },
    saveNote: async ( note) => {
      if (!note?.url) {
        return {
          ok: false,
          status: 400,
          data: { error: "Note URL is required." }
        };
      }
      return request( `/api/notes/${encodeURIComponent(note.url)}`, {
          method: "POST",
          body: JSON.stringify({
            title: typeof note.title === "string" ? note.title : "",
            pin: !!note.pin,
            tags: Array.isArray(note.tags) ? note.tags : [],
            content: typeof note.content === "string" ? note.content : ""
          }) }
      );
    },
    deleteNote: async ( url) => { return request( `/api/notes/${encodeURIComponent(url)}`, { method: "DELETE" }); },
    createShare: async ( url, noteId, permission) => {
      return request( `/api/shares/${encodeURIComponent(url)}`, {
          method: "POST",
          body: JSON.stringify({
            note_id: noteId,
            permission: Array.isArray(permission) ? permission : ["r"]
          })
        });
    },
    getSharedNote: async ( token) => { return request( `/api/shares/${encodeURIComponent(token)}`); },
    updateSharedNote: async ( token, note) => {
      return request( `/api/shares/${encodeURIComponent(token)}`, {
          method: "POST",
          body: JSON.stringify({
            title: typeof note.title === "string" ? note.title : "",
            pin: !!note.pin,
            tags: Array.isArray(note.tags) ? note.tags : [],
            content: typeof note.content === "string" ? note.content : ""
          })
        });
    },
    revokeShare: async ( token) => { return request( `/api/shares/${encodeURIComponent(token)}`, { method: "DELETE" }); },
    getNoteShares: async ( noteId) => { return request( `/api/notes/${encodeURIComponent(noteId)}/shares`); },
    apiBase: API_BASE,
    request
  };
})();
const state = {
  user: null,
  notes: [],
  selectedNoteUrl: null,
  view: "editor",
  search: "",
  activeTag: "",
  theme: "dark",
  settingsTab: "profile",
  menuNoteUrl: null,
  authTab: "login",
  shareMode: "read",
  isGuest: true,
  isShared: false,
  shareToken: null,
  sharePermission: [],
  noteLoading: false
};
const TAG_COLORS = [
  "#818cf8",
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#fb7185",
  "#c084fc",
  "#2dd4bf",
  "#f97316",
  "#a3e635"
];
const DEFAULT_THEME = "dark";
const $ = selector => document.querySelector( selector);
function escapeHtml( value) {
  return String( value ?? "").replace( /[&<>"']/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char])
  );
}
function formatDate( value) {
  if (!value) { return ""; }
  const date = new Date(value);
  if ( Number.isNaN( date.getTime())) { return ""; }
  return new Intl.DateTimeFormat( undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    }).format(date);
}
function countWords( text) { return text?.trim() ? text.trim().split(/\s+/).length : 0; }
function initials( name) { return String( name || "User") .split(/\s+/) .filter(Boolean) .slice(0, 2) .map( part => part[0]) .join("") .toUpperCase() || "U"; }
function getSelectedNote() { return state.notes.find( note => note.url === state.selectedNoteUrl); }
function getCurrentNoteUrlFromPath() {
  const match = window.location.pathname.match( /^\/notes\/([^/]+)\/?$/);
  if (!match) { return null; }
  try { return decodeURIComponent( match[1]); }
  catch { return match[1]; }
}
function getShareTokenFromPath() {
  const match = window.location.pathname.match( /^\/share\/([^/]+)\/?$/);
  if (!match) { return null; }
  try { return decodeURIComponent( match[1]); }
  catch { return match[1]; }
}
function navigateToNote( url, replace = false) {
  if (!url) { return; }
  const target = `/notes/${encodeURIComponent(url)}`;
  if (window.location.pathname === target) { return; }
  if (replace) { window.history.replaceState( {}, "", target); }
  else { window.history.pushState( {}, "", target); }
}
function isSharedWritable() { return ( state.isShared && state.sharePermission.includes("w")); }
function createNote() {
  return {
    url: crypto.randomUUID(),
    title: "Untitled note",
    content: "",
    tags: [],
    pin: false,
    updated_at: new Date().toISOString(),
    id: null
  };
}
function applyUserSettings() {
  if (!state.user) {
    state.theme = DEFAULT_THEME;
    document.documentElement.dataset.theme = state.theme;
    return;
  }
  state.theme = state.user.theme || DEFAULT_THEME;
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.setProperty( "--font-size", state.user.font_size || "15px");
}
async function init() {
  const noteUrl = getCurrentNoteUrlFromPath();
  const shareToken = getShareTokenFromPath();
  if (shareToken) {
    state.isShared = true;
    state.shareToken = shareToken;
    state.isGuest = true;
    await loadSharedNote( shareToken);
    bindEvents();
    render();
    return;
  }
  const userResponse = await ApiAdapter.getCurrentUser();
  if ( userResponse.ok) {
    state.user = userResponse.data?.user || null;
    state.isGuest = userResponse.data?.guest === true || !state.user;
  } else {
    state.user = null;
    state.isGuest = true;
  }
  applyUserSettings();
  if (!state.isGuest) { await loadUserNotes();}
  else { state.notes = []; }
  if (noteUrl) {
    await openNote( noteUrl, { updateHistory: false });
  } else {
    if ( !state.isGuest && state.notes.length) {
      await openNote( state.notes[0].url, { updateHistory: false });
    } else { state.selectedNoteUrl = null; state.view = "editor"; }
  }
  bindEvents();
  render();
}
async function loadUserNotes() {
  if (state.isGuest) { state.notes = []; return; }
  const response = await ApiAdapter.getNotes();
  if ( !response.ok) {
    state.notes = [];
    if ( response.status === 401) {
      state.user = null;
      state.isGuest = true;
    }
    return;
  }
  state.notes = Array.isArray( response.data?.notes) ? response.data.notes : [];
}
async function loadSharedNote( token) {
  state.noteLoading = true;
  const response = await ApiAdapter.getSharedNote( token);
  state.noteLoading = false;
  if ( !response.ok) {
    state.notes = [];
    state.selectedNoteUrl = null;
    toast( response.data?.error || "Could not load shared note.", "error");
    return;
  }
  const note = response.data?.note || null;
  const shareInfo = response.data?.share || {};
  if (!note) {
    toast( "Shared note not found.", "error");
    return;
  }
  state.notes = [ note ];
  state.selectedNoteUrl = note.url;
  state.sharePermission = Array.isArray( shareInfo.permission) ? shareInfo.permission : [];
}
function bindEvents() {
  $("#sidebarToggle") ?.addEventListener( "click", () => { $("#sidebar") ?.classList.toggle( "collapsed"); });
  $("#themeToggle") ?.addEventListener( "click", toggleTheme);
  $("#newNoteBtn") ?.addEventListener( "click", createAndOpenNote);
  $("#searchInput") ?.addEventListener( "input", event => { state.search = event.target.value .toLowerCase(); renderSidebar(); });
  $("#authBtn") ?.addEventListener( "click", () => { if (state.user) { renderAccountModal(); } else { renderAuthModal(); } });
  $("#guestSignInBtn") ?.addEventListener( "click", renderAuthModal);
  $("#sidebarSettingsBtn") ?.addEventListener( "click", () => { if ( state.isGuest) { renderAuthModal(); return; } state.view = "settings"; render(); });
  document.addEventListener( "click", handleDocumentClick);
  document.addEventListener( "keydown", event => {
      if ( (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("#searchInput") ?.focus(); }
      if ( event.key === "Escape") { closeModal(); } }
  );
  window.addEventListener( "popstate", async () => {
      const noteUrl = getCurrentNoteUrlFromPath();
      const shareToken = getShareTokenFromPath();
      if (shareToken) {
        state.isShared = true;
        state.shareToken = shareToken;
        state.isGuest = true;
        await loadSharedNote( shareToken);
        render();
        return;
      }
      state.isShared = false;
      state.shareToken = null;
      state.sharePermission = [];
      if (noteUrl) {
        await openNote( noteUrl, {
            updateHistory: false
          });
      } else {
        state.selectedNoteUrl = null;
        state.view = "editor";
        render();
      }
    });
}
function render() {
  renderSidebar();
  renderAccountMini();
  const viewName = state.isShared ? "Shared note" : state.view;
  $("#breadcrumb").textContent = `Workspace / ${ String(viewName) .charAt(0) .toUpperCase() + String(viewName) .slice(1) }`;
  $("#themeToggle").textContent = state.theme === "dark" ? "☀" : "☾";
  if ( state.isShared) { renderEditor(); return; }
  if ( state.view === "editor") { renderEditor(); }
  if ( state.view === "dashboard") { renderDashboard(); }
  if ( state.view === "settings") { renderSettings(); }
}
function filteredNotes() {
  return state.notes.filter( note => {
      const title = String( note.title || "").toLowerCase();
      const tags = Array.isArray( note.tags) ? note.tags : [];
      const searchMatch = !state.search || title.includes( state.search);
      const tagMatch = !state.activeTag || tags.includes( state.activeTag);
      return ( searchMatch && tagMatch);
    });
}
function renderSidebar() {
  const tagFilters = $("#tagFilters");
  const sidebarContent = $("#sidebarContent");
  if (!tagFilters || !sidebarContent) { return; }
  if (state.isShared) {
    tagFilters.innerHTML = "";
    sidebarContent.innerHTML = ` <div class="section-label"> Shared note </div> `;
    $("#guestUpsell") ?.classList.add( "hidden");
    return;
  }
  if (state.isGuest) {
    tagFilters.innerHTML = "";
    $("#guestUpsell") ?.classList.remove( "hidden");
    const currentNote = getSelectedNote();
    sidebarContent.innerHTML = currentNote
        ? `
          <div class="section-label">
            Current note
            <span>1</span>
          </div>

          ${renderNoteRow(
            currentNote
          )}
        `
        : `
          <div class="empty-state">
            Open a note by its URL
            or create a new note.
          </div>
        `;
    return;

  }
  $("#guestUpsell") ?.classList.add( "hidden");
  const allTags = [ ...new Set( state.notes.flatMap( note => Array.isArray(note.tags) ? note.tags : [])) ].sort();
  tagFilters.innerHTML = allTags .map(
        tag => `
          <button class="tag-chip ${ state.activeTag === tag ? "active" : "" }" data-action="filter-tag" data-tag="${escapeHtml(tag)}" >
            #${escapeHtml(tag)}
          </button>
        `) .join("");
  const notes = filteredNotes();
  const pinned = notes.filter( note => note.pin);
  const regular = notes.filter( note => !note.pin);
  sidebarContent.innerHTML = `
    ${ pinned.length ? ` <div class="section-label"> Pinned <span>${pinned.length}</span> </div> ${pinned .map(renderNoteRow) .join("")} ` : "" }
    ${ regular.length ? ` <div class="section-label"> All notes <span>${regular.length}</span> </div> ${regular .map(renderNoteRow) .join("")} ` : "" }
    ${ !notes.length ? ` <div class="empty-state"> No notes found. </div> ` : "" } `;
}
function renderNoteRow( note) {
  const url = escapeHtml( note.url);
  return `
    <div class="note-row ${ note.url === state.selectedNoteUrl ? "active" : "" }" data-note-url="${url}" > <div class="note-row-main" data-action="open-note" >
        <div class="note-row-title">
          ${ note.pin ? "📌 " : "" }
          ${escapeHtml( note.title || "Untitled note")}
        </div>
        <div class="note-row-preview">
          ${escapeHtml( note.content || "Empty note")}
        </div>
      </div>
      ${ state.isShared ? "" : `
            <button class="note-menu-btn" data-action="note-menu" data-url="${url}" >
              ⋯
            </button>
            ${ state.menuNoteUrl === note.url ? `
                  <div class="note-menu"> <button data-action="rename" data-url="${url}" > Rename </button>
                    <button data-action="pin" data-url="${url}" >
                      ${ note.pin ? "Unpin" : "Pin" }
                    </button>
                    ${ !state.isGuest ? ` <button data-action="share" data-url="${url}" > Share </button> ` : "" }
                    <button class="delete-item" data-action="delete" data-url="${url}" > Delete </button>
                  </div> ` : ""
            } ` }
    </div> `;
}
function renderAccountMini() {
  const element = $("#accountMini");
  if (!element) { return; }
  if ( state.isShared && !state.user) {
    element.innerHTML = `
      <div class="mini-avatar"> S </div>
      <div>
        <div class="account-name"> Shared </div>
        <div class="account-role">
          ${isSharedWritable() ? "Editable" : "Read only"}
        </div>
      </div> `;
    return;
  }
  if (!state.user) { element.innerHTML = ` <div class="mini-avatar"> G </div> <div> <div class="account-name"> Guest </div> <div class="account-role"> Guest workspace </div> </div> `; return; }
  element.innerHTML = `
    <div class="mini-avatar">
      ${initials( state.user.username || "User")}
    </div>
    <div>
      <div class="account-name">
        ${escapeHtml( state.user.username || "User")}
      </div>
      <div class="account-role"> User </div>
    </div>
  `;
}
function renderEditor() {
  if ( state.noteLoading) {
    $("#viewContainer").innerHTML = `
      <section class="editor-view">
        <div class="empty-state"> Loading note... </div>
      </section>
    `;
    return;
  }
  const note = getSelectedNote();
  if (!note) {
    $("#viewContainer").innerHTML = `
      <section class="editor-view">
        <div class="empty-state">
          ${ state.isShared ? "Shared note not available." : "Create a note or open one by URL." }
        </div>
      </section>
    `;
    return;
  }
  const sharedReadOnly = state.isShared && !isSharedWritable();
  const disableEditing = sharedReadOnly;
  $("#viewContainer").innerHTML = `
    <section class="editor-view">
      <div class="editor-toolbar">
        <button class="tool-btn" data-editor-action="pin" ${disableEditing ? "disabled" : ""} >
          ${ note.pin ? "📌 Unpin" : "📍 Pin" }
        </button>
        ${ !state.isShared ? ` <button class="tool-btn" data-editor-action="share" ${ state.isGuest ? "disabled" : "" } > ↗ Share </button> ` : "" }
        <button class="tool-btn" data-editor-action="export-txt" >
          TXT
        </button>
        <button class="tool-btn" data-editor-action="export-json" >
          JSON
        </button>
        <span class="toolbar-spacer"></span>
        <span id="saveStatus" class="save-status" >
          ${ state.isShared ? ( sharedReadOnly ? "Read only" : "Shared • Saved ✓") : "Saved ✓" }
        </span>
        ${ state.isShared ? "" : ` <button class="tool-btn" data-editor-action="delete" > Delete </button> ` }
      </div>
      ${ state.isShared ? `
            <div style=" padding: 8px 18px; color: var(--muted); font-size: 12px; " >
              ${ sharedReadOnly ? "You have read-only access to this note." : "You have write access to this shared note." }
            </div> ` : ""
      }
      <div class="editor-content">
        <input id="noteTitle" class="title-input" value="${escapeHtml( note.title)}" placeholder="Note title" ${disableEditing ? "disabled" : ""} >
        <textarea id="noteContent" class="note-textarea" placeholder="Start writing..." ${disableEditing ? "disabled" : ""} >${escapeHtml( note.content)}</textarea>
        <div class="tags-area">
          ${ ( note.tags || []) .map( ( tag, index) => `
                  <span class="tag" style="--tag-color:${ TAG_COLORS[ index % TAG_COLORS.length ] }" >
                    #${escapeHtml(tag)}
                    ${ disableEditing ? "" : ` <button data-action="remove-tag" data-tag="${escapeHtml(tag)}" > × </button> ` }
                  </span> `) .join("")
          }
          ${ disableEditing ? "" : ` <input id="tagInput" class="tag-input" placeholder="Add tag..." aria-label="Add tag" > ` }
        </div>
      </div>
      <footer class="editor-footer">
        <span id="wordCount">
          ${countWords( note.content)} words
        </span>
        <span id="charCount">
          ${ ( note.content || "").length } characters
        </span>
        <span class="footer-spacer"></span>
        ${ state.isGuest && !state.isShared ? ` <span> Guest note • accessible by URL </span> ` : "" }
      </footer>
    </section> `;
  const title = $("#noteTitle");
  const content = $("#noteContent");
  const tagInput = $("#tagInput");
  if (!disableEditing) {
    title?.addEventListener( "input", () => { updateCurrentNote({ title: title.value }); });
    content?.addEventListener( "input", () => {
        updateCurrentNote({ content: content.value });
        autoResize( content);
        updateCounters( content.value);
      });
    tagInput?.addEventListener( "keydown", event => {
        if ( event.key === "Enter" || event.key === ",") {
          event.preventDefault();
          addTag( tagInput.value);
          tagInput.value = "";
        }
      });
  }
  autoResize( content);
}
function updateCurrentNote( changes) {
  const note = getSelectedNote();
  if (!note) { return; }
  Object.assign( note, changes);
  note.updated_at = new Date().toISOString();
  if ( state.isShared) {
    updateSaveStatus();
    scheduleAutoSave();
    return;
  }
  updateSaveStatus();
  scheduleAutoSave();
  renderSidebar();
}
let saveTimer = null;
function scheduleAutoSave() {
  clearTimeout( saveTimer);
  saveTimer = setTimeout( () => { saveCurrentNote(); }, 800);
}
async function saveCurrentNote() {
  const note = getSelectedNote();
  if (!note) { return; }
  updateSaveStatus( "Saving…");
  let response;
  if ( state.isShared) {
    if ( !isSharedWritable()) {
      updateSaveStatus( "Read only");
      return;
    }
    response = await ApiAdapter.updateSharedNote( state.shareToken, note);
  } else { response = await ApiAdapter.saveNote( note); }
  if ( !response.ok) {
    updateSaveStatus( "Not saved");
    toast(
      response.data?.error ||
      "Could not save note.",
      "error"
    );
    return;
  }
  const savedNote = response.data?.note;
  if (savedNote) {
    const index = state.notes.findIndex( item => item.url === savedNote.url);
    if (index !== -1) {
      state.notes[index] = { ...state.notes[index], ...savedNote };
    } else { state.notes.push( savedNote); }
  }
  updateSaveStatus( "Saved ✓");
  renderSidebar();
}
function updateSaveStatus( text = "Saving…") {
  const element = $("#saveStatus");
  if (element) { element.textContent = text; }
}
function updateCounters( text) {
  $("#wordCount").textContent = `${countWords(text)} words`;
  $("#charCount").textContent = `${text.length} characters`;
}
function autoResize( element) {
  if (!element) { return; }
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}
function addTag( raw) {
  const note = getSelectedNote();
  if (!note) { return; }
  const tag = String( raw || "") .trim() .toLowerCase() .replace(/^#/, "") .replace(/\s+/g, "-");
  if (!tag) { return; }
  if ( !Array.isArray( note.tags)) { note.tags = []; }
  if ( note.tags.includes(tag)) { return; }
  note.tags.push(tag);
  note.updated_at = new Date().toISOString();
  renderEditor();
  renderSidebar();
  saveCurrentNote();
}
function removeTag( tag) {
  const note = getSelectedNote();
  if (!note) { return; }
  note.tags = ( note.tags || []).filter( item => item !== tag);
  note.updated_at = new Date().toISOString();
  renderEditor();
  renderSidebar();
  saveCurrentNote();
}
async function createAndOpenNote() {
  if ( state.isShared && !isSharedWritable()) { toast( "This shared note is read-only.", "error"); return; }
  const note = createNote();
  state.notes.unshift( note);
  state.selectedNoteUrl = note.url;
  state.view = "editor";
  state.menuNoteUrl = null;
  navigateToNote( note.url);
  const response = await ApiAdapter.saveNote( note);
  if ( !response.ok) {
    state.notes = state.notes.filter( item => item.url !== note.url);
    state.selectedNoteUrl = state.notes[0]?.url || null;
    if ( state.selectedNoteUrl) { navigateToNote( state.selectedNoteUrl, true);}
    else { window.history.replaceState( {}, "", "/"); }
    toast( response.data?.error || "Could not create note.", "error");
    render();
    return;
  }
  if ( response.data?.note) {
    const index = state.notes.findIndex( item => item.url === note.url);
    if (index !== -1) { state.notes[index] = response.data.note; }
  }
  render();
  toast( response.data?.created ? "New note created" : "Note saved", "success");
}
async function deleteCurrentNote( url = state.selectedNoteUrl) {
  if (!url) { return; }
  if ( state.isShared) {
    toast( "Shared notes cannot be deleted here.", "error");
    return;
  }
  const response = await ApiAdapter.deleteNote( url);
  if ( !response.ok) {
    toast( response.data?.error || "Could not delete note.", "error");
    return;
  }
  state.notes = state.notes.filter( item => item.url !== url);
  state.menuNoteUrl = null;
  if ( state.notes.length) {
    state.selectedNoteUrl = state.notes[0].url;
    navigateToNote( state.selectedNoteUrl);
    await openNote( state.selectedNoteUrl, { updateHistory: false });
  } else {
    state.selectedNoteUrl = null;
    window.history.pushState( {}, "", "/");
  }
  render();
  toast( "Note deleted", "success");
}
async function togglePin( url = state.selectedNoteUrl) {
  const note = state.notes.find( item => item.url === url);
  if (!note) { return; }
  if ( state.isShared && !isSharedWritable()) {
    toast( "This shared note is read-only.", "error");
    return;
  }
  const oldPin = note.pin;
  note.pin = !note.pin;
  note.updated_at = new Date().toISOString();
  const response = state.isShared ? await ApiAdapter.updateSharedNote( state.shareToken, note) : await ApiAdapter.saveNote( note);
  if ( !response.ok) {
    note.pin = oldPin;
    toast( response.data?.error || "Could not update note.", "error");
    return;
  }
  if ( response.data?.note) {
    const index = state.notes.findIndex( item => item.url === url);
    if (index !== -1) { state.notes[index] = { ...state.notes[index], ...response.data.note }; }
  }
  state.menuNoteUrl = null;
  render();
  toast( note.pin ? "Note pinned" : "Note unpinned", "success");
}
function renameNote( url) {
  const note = state.notes.find( item => item.url === url);
  if (!note) { return; }
  if ( state.isShared && !isSharedWritable()) {
    toast( "This shared note is read-only.", "error");
    return;
  }
  const row = document.querySelector( `[data-note-url="${CSS.escape(url)}"] .note-row-title`);
  if (!row) { return; }
  const input = document.createElement( "input");
  input.className = "inline-rename";
  input.value = note.title || "";
  row.replaceWith( input);
  input.focus();
  input.select();
  let committed = false;
  const commit = async () => {
      if (committed) { return; }
      committed = true;
      note.title = input.value.trim() || "Untitled note";
      note.updated_at = new Date().toISOString();
      const response = state.isShared ? await ApiAdapter.updateSharedNote( state.shareToken, note) : await ApiAdapter.saveNote( note);
      if ( !response.ok) {
        toast( response.data?.error || "Could not rename note.", "error");
        renderSidebar();
        return;
      }
      if ( response.data?.note) {
        const index = state.notes.findIndex( item => item.url === url);
        if ( index !== -1) { state.notes[index] = { ...state.notes[index], ...response.data.note }; }
      }
      state.menuNoteUrl = null;
      renderSidebar();
      if ( state.selectedNoteUrl === url) { renderEditor(); }
    };
  input.addEventListener( "keydown", event => {
      if ( event.key === "Enter") { commit(); }
      if ( event.key === "Escape") {
        committed = true;
        renderSidebar();
      }
    });
  input.addEventListener( "blur", commit);
}
async function openNote( url, { updateHistory = true } = {}) {
  if (!url) { return; }
  if ( state.isShared) { return; }
  state.selectedNoteUrl = url;
  state.view = "editor";
  state.menuNoteUrl = null;
  if ( updateHistory) { navigateToNote( url); }
  state.noteLoading = true;
  render();
  const response = await ApiAdapter.getNote( url);
  state.noteLoading = false;
  if ( !response.ok) {
    toast( response.data?.error || "Could not open note.", "error");
    render();
    return;
  }
  const fullNote = response.data?.note || null;
  const exists = response.data?.exists === true;
  if (!exists || !fullNote) {
    const existing = getSelectedNote();
    if (!existing) { const blankNote = { url, title: "Untitled note", content: "", tags: [], pin: false, updated_at: null, id: null }; state.notes = [ blankNote, ...state.notes ]; }
    render();
    return;
  }
  const index = state.notes.findIndex( note => note.url === url);
  if ( index !== -1) { state.notes[index] = { ...state.notes[index], ...fullNote };
  } else { state.notes = [ fullNote ]; }
  render();
}
function renderDashboard() {
  if ( state.isGuest) { renderAuthModal(); return; }
  const totalWords = state.notes.reduce( ( sum, note) => sum + countWords( note.content), 0);
  const shared = 0;
  $("#viewContainer").innerHTML = `
    <section class="dashboard">
      <div class="page-heading">
        <h1>
          Dashboard
        </h1>
        <p>
          A quick overview of your workspace.
        </p>
      </div>
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-label"> Total notes </div>
          <div class="stat-value"> ${state.notes.length} </div>
        </div>
        <div class="stat-card">
          <div class="stat-label"> Words written </div>
          <div class="stat-value"> ${totalWords.toLocaleString()} </div>
        </div>
        <div class="stat-card">
          <div class="stat-label"> Shared notes </div>
          <div class="stat-value"> ${shared} </div>
        </div>
      </div>
      <div class="note-grid">
        <div class="note-card new-card" data-dashboard-action="new" > ＋ New note </div>
        ${ [...state.notes] .sort( ( a, b) => new Date( b.updated_at) - new Date( a.updated_at)) .map(
              note => `
                <article class="note-card" data-dashboard-action="open" data-url="${escapeHtml( note.url)}" >
                  <h3> ${ note.pin ? "📌 " : "" } ${escapeHtml( note.title || "Untitled note")} </h3>
                  <p> ${escapeHtml( note.content || "Empty note")} </p>
                  <div class="card-meta">
                    <span> ${countWords( note.content)} words </span>
                    <span>•</span>
                    <span> ${formatDate( note.updated_at)} </span>
                  </div>
                </article> `) .join("")
        }
      </div>
    </section> `;
  document .querySelectorAll( "[data-dashboard-action]") .forEach( element => {
        element.addEventListener( "click", () => {
            if ( element.dataset .dashboardAction === "new") { createAndOpenNote();
            } else { openNote( element.dataset.url); }
          });
      });
}
function renderSettings() {
  if ( !state.user) {
    renderAuthModal();
    return;
  }
  const tabs = [ "profile", "appearance", "security" ];
  let content = "";
  if ( state.settingsTab === "profile") {
    content = `
      <form id="profileForm" class="settings-panel" >
        <div class="form-group"> <label> Username </label>
          <input id="profileUsername" class="form-input" value="${escapeHtml( state.user.username || "")}" >
        </div>
        <div class="form-group">
          <label> Email </label>
          <input class="form-input" value="${escapeHtml( state.user.email || "")}" disabled >
        </div>
        <div class="form-group">
          <label> Bio </label>
          <textarea id="profileBio" class="form-textarea" >${escapeHtml( state.user.bio || "")}</textarea>
        </div>
        <button class="primary-btn" > Save profile </button>
      </form>
    `;

  }
  if ( state.settingsTab === "appearance") {
    content = `
      <div class="settings-panel">
        <div class="setting-row">
          <div>
            <strong> Theme </strong>
            <span> Choose the workspace appearance. </span>
          </div>
          <select id="appearanceTheme" class="form-select" style="width:150px" >
            <option value="dark" ${ state.theme === "dark" ? "selected" : "" } > Dark </option>
            <option value="light" ${ state.theme === "light" ? "selected" : "" } > Light </option>
          </select>
        </div>
        <div class="setting-row">
          <div>
            <strong> Font size </strong>
            <span> Adjust editor text size. </span>
          </div>
          <select id="fontSize" class="form-select" style="width:150px" >
            <option value="14px"> Small </option>
            <option value="15px"> Medium </option>
            <option value="17px"> Large </option>
          </select>
        </div>
      </div>
    `;
  }
  if ( state.settingsTab === "security") {
    content = `
      <div class="settings-panel">
        <div class="panel" style="padding:18px;margin-bottom:15px" >
          <h3> Password </h3>
          <p style=" color:var(--muted); font-size:12px " >
            Password changes are not connected
            to a dedicated backend endpoint yet.
          </p>
        </div>
        <div class="panel" style="padding:18px" >
          <h3> Two-factor authentication </h3>
          <p style=" color:var(--muted); font-size:12px " >
            Two-factor authentication is not
            connected to the backend yet.
          </p>
        </div>
      </div>
    `;
  }
  $("#viewContainer").innerHTML = `
    <section class="settings">
      <div class="page-heading">
        <h1> Settings </h1>
        <p> Manage your account preferences. </p>
      </div>
      <div class="settings-tabs">
        ${ tabs .map( tab => ` <button class="settings-tab ${ state.settingsTab === tab ? "active" : "" }" data-settings-tab="${tab}" > ${ tab.charAt(0) .toUpperCase() + tab.slice(1) } </button> `) .join("") }
      </div>
      ${content}
    </section>
  `;
  if ( $("#fontSize")) { $("#fontSize").value = state.user.font_size || "15px"; }
  document .querySelectorAll( "[data-settings-tab]") .forEach( button => {
        button.addEventListener( "click", () => {
            state.settingsTab = button.dataset .settingsTab;
            renderSettings();
          });
      });
  $("#profileForm") ?.addEventListener( "submit", async event => {
        event.preventDefault();
        const response = await ApiAdapter.updateUser({
            username: $("#profileUsername") .value .trim(),
            bio: $("#profileBio") .value .trim()
          });
        if ( !response.ok) {
          toast( response.data?.error || "Could not update profile.", "error");
          return;
        }
        if ( response.data?.user) { state.user = response.data.user; }
        applyUserSettings();
        render();
        toast( "Profile saved", "success");
      });
  $("#appearanceTheme") ?.addEventListener( "change", async event => { await setTheme( event.target.value); renderSettings(); });
  $("#fontSize") ?.addEventListener( "change", async event => {
        const fontSize = event.target.value;
        const response = await ApiAdapter.updateUser({ font_size: fontSize });
        if ( !response.ok) {
          toast( response.data?.error || "Could not update font size.", "error");
          return;
        }
        if ( response.data?.user) { state.user = response.data.user; }
        document.documentElement .style.setProperty( "--font-size", fontSize);
        toast( "Font size updated", "success");
      });
}
function renderAuthModal() {
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close > × </button>
      <h2> Welcome to NoteRoid </h2>
      <div class="modal-subtitle">
        ${ state.authTab === "login" ? "Sign in to access your workspace." : "Create your NoteRoid account." }
      </div>
      <div class="auth-tabs">
        <button class="auth-tab ${ state.authTab === "login" ? "active" : "" }" data-auth-tab="login" > Sign in </button>
        <button class="auth-tab ${ state.authTab === "signup" ? "active" : "" }" data-auth-tab="signup" > Sign up </button>
      </div>
      ${ state.authTab === "login" ? `
            <div class="form-group">
              <label> Email </label>
              <input id="authEmail" class="form-input" type="email" placeholder="you@example.com" >
            </div>
            <div class="form-group">
              <label> Password </label>
              <input id="authPassword" class="form-input" type="password" placeholder="••••••••" >
            </div>
            <div class="modal-actions">
              <button class="primary-btn" id="authSubmit" > Sign in </button>
            </div> ` : `
            <div class="form-group">
              <label> Username </label>
              <input id="authUsername" class="form-input" type="text" placeholder="Your username" >
            </div>
            <div class="form-group">
              <label> Email </label>
              <input id="authEmail" class="form-input" type="email" placeholder="you@example.com" >
            </div>
            <div class="form-group">
              <label> Password </label>
              <input id="authPassword" class="form-input" type="password" placeholder="••••••••" >
            </div>
            <div class="modal-actions">
              <button class="primary-btn" id="authSubmit" > Create account </button>
            </div> `
      }
    </div>
  `);
  document .querySelectorAll( "[data-auth-tab]") .forEach( button => {
        button.addEventListener( "click", () => {
            state.authTab = button.dataset .authTab;
            renderAuthModal();
          });
      });
  $("#authSubmit") ?.addEventListener( "click", state.authTab === "login" ? login : register);
  $("#authPassword") ?.addEventListener( "keydown", event => {
        if ( event.key === "Enter") {
          if ( state.authTab === "login") { login();
          } else { register(); }
        }
      });
}
async function login() {
  const email = $("#authEmail") ?.value .trim();
  const password = $("#authPassword") ?.value;
  if ( !email || !password) {
    toast( "Email and password are required.", "error");
    return;
  }
  const response = await ApiAdapter.login( email, password);
  if ( !response.ok) {
    toast( response.data?.error || "Could not sign in.", "error");
    return;
  }
  state.user = response.data?.user || null;
  state.isGuest = !state.user;
  if (!state.user) {
    toast( "Login succeeded but no user was returned.", "error");
    return;
  }
  state.notes = [];
  await loadUserNotes();
  applyUserSettings();
  state.view = "editor";
  state.selectedNoteUrl = state.notes[0]?.url || null;
  closeModal();
  if ( state.selectedNoteUrl) { await openNote( state.selectedNoteUrl, { updateHistory: true });
  } else {
    window.history.replaceState( {}, "", "/");
    render();
  }
  toast( response.data?.message || "Login successful.", "success");
}
async function register() {
  const username = $("#authUsername") ?.value .trim();
  const email = $("#authEmail") ?.value .trim();
  const password = $("#authPassword") ?.value;
  if ( !username || !email || !password) {
    toast( "Username, email, and password are required.", "error");
    return;
  }
  const response = await ApiAdapter.register( username, email, password);
  if ( !response.ok) {
    toast( response.data?.error || "Could not create account.", "error");
    return;
  }
  state.user = response.data?.user || null;
  state.isGuest = !state.user;
  if (!state.user) {
    toast( "Registration succeeded but no user was returned.", "error");
    return;
  }
  state.notes = [];
  await loadUserNotes();
  applyUserSettings();
  state.view = "editor";
  state.selectedNoteUrl = state.notes[0]?.url || null;
  closeModal();
  if ( state.selectedNoteUrl) { await openNote( state.selectedNoteUrl, { updateHistory: true });
  } else {
    window.history.replaceState( {}, "", "/");
    render();
  }
  toast( response.data?.message || "Registration successful.", "success");
}
function renderShareModal( url = state.selectedNoteUrl) {
  if ( state.isGuest) {
    toast( "Guests cannot create share links.", "error");
    return;
  }
  const note = state.notes.find( item => item.url === url);
  if (!note) { return; }
  if (!note.id) { openModal(`
      <div class="modal">
        <button class="modal-close" data-modal-close > × </button>
        <h2> Share note </h2>
        <div class="modal-subtitle"> ${escapeHtml( note.title || "Untitled note")} </div>
        <div class="hint">
          The backend share endpoint currently
          requires the MongoDB note ID, but
          the note serializer does not send
          that ID to the frontend.
        </div>
        <div class="modal-actions">
          <button class="primary-btn" data-modal-close > Close </button>
        </div>
      </div>
    `);
    return;
  }
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close > × </button>
      <h2> Share note </h2>
      <div class="modal-subtitle"> ${escapeHtml( note.title || "Untitled note")} </div>
      <div class="share-toggle">
        <button class="${ state.shareMode === "read" ? "active" : "" }" data-share-mode="read" > Read only </button>
        <button class="${ state.shareMode === "write" ? "active" : "" }" data-share-mode="write" > Can edit </button>
      </div>
      <div class="modal-actions">
        <button class="primary-btn" id="createShareBtn" > Create share link </button>
      </div>
    </div>
  `);
  document .querySelectorAll( "[data-share-mode]") .forEach( button => {
        button.addEventListener( "click", () => {
            state.shareMode = button.dataset .shareMode;
            renderShareModal( url);
          });
      });
  $("#createShareBtn") ?.addEventListener( "click", async () => {
        const permission = state.shareMode === "write" ? ["r", "w"] : ["r"];
        const response = await ApiAdapter.createShare( url, note.id, permission);
        if ( !response.ok) {
          toast( response.data?.error || "Could not create share link.", "error");
          return;
        }
        const token = response.data?.share?.token;
        if (!token) {
          toast( "The backend created a share without returning a token.", "error");
          return;
        }
        const link = `${window.location.origin}/share/${encodeURIComponent(token)}`;
        openModal(`
          <div class="modal">
            <button class="modal-close" data-modal-close > × </button>
            <h2> Share link created </h2>
            <div class="form-group">
              <label> Link </label>
              <input id="shareLink" class="form-input" readonly value="${escapeHtml(link)}" >
            </div>
            <div class="modal-actions">
              <button class="secondary-btn" id="copyShareLink" > Copy link </button>
              <button class="primary-btn" data-modal-close > Done </button>
            </div>
          </div>
        `);
        $("#copyShareLink") ?.addEventListener( "click", async () => {
              try { await navigator .clipboard .writeText( link);
              } catch {}
              toast( "Share link copied.", "success");
            });
      });
}
function renderAccountModal() {
  const user = state.user;
  if (!user) { return; }
  openModal(`
    <div class="modal">
      <button class="modal-close" data-modal-close > × </button>
      <h2> ${escapeHtml( user.username || "User")} </h2>
      <div class="modal-subtitle">
        ${escapeHtml( user.email || "")}
      </div>
      <div class="modal-actions">
        <button class="secondary-btn" id="accountSettings" > Settings </button>
        <button class="danger-btn" id="logoutBtn" > Sign out </button>
      </div>
    </div>
  `);
  $("#accountSettings") ?.addEventListener( "click", () => { closeModal(); state.view = "settings"; render(); });
  $("#logoutBtn") ?.addEventListener( "click", logout);
}
async function logout() {
  if ( state.isGuest) { return; }
  const response = await ApiAdapter.logout();
  if ( !response.ok) {
    toast( response.data?.error || "Could not sign out.", "error");
    return;
  }
  state.user = null;
  state.isGuest = true;
  state.notes = [];
  state.selectedNoteUrl = null;
  state.menuNoteUrl = null;
  state.search = "";
  state.activeTag = "";
  state.view = "editor";
  state.isShared = false;
  state.shareToken = null;
  window.history.replaceState( {}, "", "/");
  closeModal();
  applyUserSettings();
  render();
  toast( "Signed out.", "success");
}
function openModal( content) {
  $("#modalRoot").innerHTML = ` <div class="modal-backdrop"> ${content} </div> `;
  $("#modalRoot") .style.pointerEvents = "auto";
}
function closeModal() {
  $("#modalRoot").innerHTML = "";
  $("#modalRoot") .style.pointerEvents = "none";
}
function toast( message, type = "success") {
  const element = document.createElement( "div");
  element.className = `toast ${type}`;
  element.textContent = message;
  $("#toastRoot") .appendChild( element);
  setTimeout( () => element.remove(), 3000);
}
async function toggleTheme() { await setTheme( state.theme === "dark" ? "light" : "dark"); }
async function setTheme( theme) {
  if ( state.isGuest) {
    state.theme = theme;
    document.documentElement .dataset.theme = theme;
    return;
  }
  const response = await ApiAdapter.updateUser({ theme });
  if ( !response.ok) {
    toast( response.data?.error || "Could not save theme.", "error");
    return;
  }
  if ( response.data?.user) { state.user = response.data.user; }
  state.theme = state.user?.theme || theme;
  document.documentElement .dataset.theme = state.theme;
}
function exportNote( type) {
  const note = getSelectedNote();
  if (!note) { return; }
  const data = type === "txt" ? `${note.title}

${note.content}

Tags: ${ (note.tags || []) .map( tag => "#" + tag) .join(" ") }` : JSON.stringify( note, null, 2);
  const blob = new Blob( [data], { type: type === "txt" ? "text/plain" : "application/json" });
  const objectUrl = URL.createObjectURL( blob);
  const anchor = document.createElement( "a");
  anchor.href = objectUrl;
  anchor.download = `${ note.title ?.replace( /[^\w-]+/g, "_") || "note" }.${type}`;
  document.body.appendChild( anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL( objectUrl);
  toast( `Exported as .${type}`, "success");
}
function handleDocumentClick( event) {
  const actionElement = event.target.closest( "[data-action]");
  if ( actionElement) {
    const action = actionElement.dataset.action;
    const url = actionElement.dataset.url || actionElement .closest( "[data-note-url]") ?.dataset.noteUrl;
    if ( action === "open-note") { return openNote( url); }
    if ( action === "note-menu") { state.menuNoteUrl = state.menuNoteUrl === url ? null : url; return renderSidebar(); }
    if ( action === "rename") { return renameNote( url); }
    if ( action === "pin") { return togglePin( url); }
    if ( action === "share") { return renderShareModal( url); }
    if ( action === "delete") { return deleteCurrentNote( url); }
    if ( action === "filter-tag") {
      state.activeTag =
        state.activeTag ===
        actionElement.dataset.tag ? "" : actionElement.dataset.tag;
      return renderSidebar();
    }
    if ( action === "remove-tag") { return removeTag( actionElement.dataset.tag); }
  }


  const editorAction = event.target .closest( "[data-editor-action]") ?.dataset.editorAction;
  if ( editorAction === "pin") { return togglePin(); }
  if ( editorAction === "share") { return renderShareModal(); }
  if ( editorAction === "delete") { return deleteCurrentNote(); }
  if ( editorAction === "export-txt") {
    return exportNote( "txt");
  }
  if ( editorAction === "export-json") {
    return exportNote( "json");
  }
  if ( event.target.matches( "[data-modal-close]") || event.target.classList.contains( "modal-backdrop")) { closeModal(); }

}
init();
