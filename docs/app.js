"use strict";

const program = window.SYDNEY_PROGRAM;
const byId = new Map(program.papers.map(paper => [paper.id, paper]));
const slots = new Map(program.sessions.map(slot => [slot.id, slot]));
const groups = new Map(program.sessions.map(slot => [slot.id, program.papers.filter(paper => paper.session === slot.id)]));
const talkByPaper = new Map(program.orals.map(talk => [talk.paper, talk]));
const $ = id => document.getElementById(id);
const storeKey = "neurips-2026-sydney-visit-v1";
const state = { tab: "map", session: activeSession()?.id || 1, selected: null, layer: "venue", hall: null, savedOnly: false,
  pageSize: 24, suggested: [], searchFocus: -1 };
const saved = readSaved();
const clock = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const date = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short" });
const weekday = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", weekday: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" });
const numbers = new Intl.NumberFormat("en-AU");
const search = $("search-input");
const suggestions = $("search-results");
const searchRows = program.papers.map(paper => ({
  paper, title: normalize(paper.title),
  board: normalize(paper.board || ""), text: normalize([paper.title, paper.board, paper.authors.join(" "), paper.topic, paper.project].join(" ")),
}));
const map = new PosterMap({
  view: $("map-viewport"),
  canvas: $("floor-map"),
  onSelect: papers => selectPaper(papers[0], { zoom: false }),
  onVenueSelect: selectHall,
  onHover: showHover,
  onZoom: () => syncZoom(),
});

function normalize(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/#/g, "").trim();
}

function time(value) {
  return clock.format(new Date(value));
}

function describe(slot) {
  return `${weekday.format(new Date(slot.start))} ${date.format(new Date(slot.start))} · ${time(slot.start)}–${time(slot.end)}`;
}

function activeSession(now = Date.now()) {
  return program.sessions.find(slot => Date.parse(slot.start) <= now && now < Date.parse(slot.end));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function readSaved() {
  const result = new Map();
  try {
    const entries = JSON.parse(localStorage.getItem(storeKey) || "[]");
    for (const [id, item] of entries) {
      if (!byId.has(id) || !item || typeof item !== "object") continue;
      result.set(id, {
        priority: item.priority === "must" ? "must" : "maybe",
        visited: item.visited === true,
        note: typeof item.note === "string" ? item.note.slice(0, 500) : "",
      });
    }
  } catch {
    // Storage access varies across browsers and local file previews.
  }
  return result;
}

function persist() {
  try {
    localStorage.setItem(storeKey, JSON.stringify([...saved]));
  } catch {
    notify("Saved for this page. Browser storage is unavailable.");
  }
}

function savedInSession(session = state.session) {
  return groups.get(session).filter(paper => saved.has(paper.id));
}

function orderedByBoard(a, b) {
  return (a.position?.[0] ?? 100) - (b.position?.[0] ?? 100)
    || (a.position?.[1] ?? 100) - (b.position?.[1] ?? 100)
    || a.title.localeCompare(b.title);
}

function priorityOrder(a, b) {
  return Number(saved.get(b.id).priority === "must") - Number(saved.get(a.id).priority === "must")
    || orderedByBoard(a, b);
}

function renderSessions() {
  const now = activeSession()?.id;
  $("sessions").innerHTML = [1, 3, 5].map(first => {
    const day = new Date(slots.get(first).start);
    return `<div class="day"><div class="day-label"><span>${weekday.format(day)}</span><strong>${date.format(day)}</strong></div>
      ${[first, first + 1].map(id => {
        const slot = slots.get(id);
        const hours = `${time(slot.start)}–${time(slot.end)}`;
        return `<button type="button" class="session${id === now ? " is-now" : ""}" data-session="${id}"
          aria-pressed="${id === state.session}" aria-label="Session ${id}, ${describe(slot)}"><strong class="session-wide">Session ${id}</strong><strong class="session-short">S${id}</strong><small class="session-wide">${hours}</small><small class="session-short">${time(slot.start)}</small></button>`;
      }).join("")}</div>`;
  }).join("");
  document.querySelector(".live-dot").classList.toggle("active", Boolean(now));
}

function markSessions() {
  for (const button of $("sessions").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", Number(button.dataset.session) === state.session);
  }
}

function renderMap() {
  const papers = groups.get(state.session);
  const count = state.savedOnly ? savedInSession().length : papers.length;
  const slot = slots.get(state.session);
  const venue = state.layer === "venue";
  $("map-title").textContent = venue ? "ICC Sydney · Level 1" : "Exhibition Halls 1–4";
  $("map-meta").textContent = venue ? "Exhibition Halls 1–4"
    : `${time(slot.start)}–${time(slot.end)} AEDT · ${numbers.format(count)} ${state.savedOnly ? "saved" : "posters"}`;
  $("map-viewport").dataset.layer = state.layer;
  $("map-viewport").setAttribute("aria-label", venue
    ? "ICC Sydney Level 1 floor plan. Pan and zoom, or use the hall buttons to select a hall."
    : "Poster board grid. Drag to pan, pinch or use the zoom controls. Use Find a board for keyboard access.");
  $("board-legend").hidden = venue;
  $("venue-legend").hidden = !venue;
  $("saved-filter").hidden = venue;
  for (const button of document.querySelectorAll("[data-layer]")) {
    button.setAttribute("aria-pressed", button.dataset.layer === state.layer);
  }
  markSessions();
  showHover(null);
  map.setMode(state.layer, state.hall);
  if (!venue) map.load(papers, new Set(saved.keys()), state.selected, state.savedOnly);
  syncZoom();
  renderInspector();
}

function selectHall(id) {
  state.hall = id;
  map.setMode("venue", id);
  renderInspector();
}

function changeLayer(layer) {
  state.layer = layer;
  if (layer === "venue") state.selected = null;
  renderMap();
  setHash();
}

function syncZoom() {
  $("map-hint").textContent = state.layer === "venue" ? "Tap a hall for access details" : "Tap an area to zoom in";
  $("map-hint").hidden = map.zoom >= .57;
  $("zoom-out").disabled = map.zoom <= map.minZoom * 1.01;
  $("zoom-in").disabled = map.zoom >= map.maxZoom * .99;
}

function showHover(point) {
  const tooltip = $("map-tooltip");
  tooltip.hidden = !point;
  if (point) {
    const label = point.papers.length === 1 ? point.papers[0].title : `${point.papers.length} posters`;
    tooltip.innerHTML = `<strong>${escapeHtml(point.board)}</strong> · ${escapeHtml(label)}`;
  }
}

function sidePapers(title, papers) {
  if (!papers.length) return "";
  return `<section class="side-list"><h3>${title}</h3>${papers.map(paper =>
    `<button type="button" class="side-result" data-pick="${paper.id}">
      <strong>${escapeHtml(paper.board || "Poster")}</strong><span>${escapeHtml(paper.title)}</span></button>`
  ).join("")}</section>`;
}

function authors(paper) {
  const list = paper.authors;
  return list.length <= 6 ? list.join(", ") : `${list.slice(0, 6).join(", ")} +${list.length - 6} more`;
}

function visitControls(paper, item) {
  if (!item) return "";
  return `<div class="visit-fields">
    <label>Priority <select data-priority="${paper.id}">
      <option value="maybe"${item.priority === "maybe" ? " selected" : ""}>If time</option>
      <option value="must"${item.priority === "must" ? " selected" : ""}>Must see</option>
    </select></label>
    <label for="note-${paper.id}">Visit note</label>
    <textarea id="note-${paper.id}" data-note="${paper.id}" maxlength="500" placeholder="What do you want to ask?">${escapeHtml(item.note)}</textarea>
  </div>`;
}

function saveButton(paper, primary = false) {
  const pressed = saved.has(paper.id);
  const label = primary ? "Save to my visit" : "Save";
  const classes = "button save-button" + (primary && !pressed ? " primary" : "");
  return `<button type="button" class="${classes}" data-save="${paper.id}" aria-label="Save to my visit" aria-pressed="${pressed}">
    <span class="save-heart" aria-hidden="true">${pressed ? "♥" : "♡"}</span>
    <span>${pressed ? "Saved" : label}</span>
  </button>`;
}

function renderVenueInspector(inspector) {
  const hall = ICC_VENUE.halls.find(h => h.id === state.hall);
  inspector.classList.remove("is-selected");
  inspector.innerHTML = `<h2>${hall ? `Hall ${hall.id}` : "Getting to Halls 1–4"}</h2>
    <p class="sub">${hall ? `Exhibition Centre · Level 1 · ${hall.area} m²` : "The hall access points on the plan show where the stairs and escalators meet Level 1."}</p>
    <div class="venue-options" aria-label="Select a hall">${[...ICC_VENUE.halls].reverse().map(h =>
      `<button type="button" class="button" data-hall="${h.id}" aria-pressed="${h.id === state.hall}">Hall ${h.id}</button>`
    ).join("")}</div>
    <dl class="venue-access">
      <dt>Main Exhibition Centre entrance</dt>
      <dd>Use the Convention Centre-side entrance and follow signs for Level 1.</dd>
      <dt>Second Exhibition Centre entrance</dt>
      <dd>Moriarty Walk and TikTok Entertainment Centre side, via lifts or escalators.</dd>
    </dl>
    <div class="paper-links"><a href="${ICC_VENUE.entrances}" target="_blank" rel="noopener">ICC entrances and venue levels</a></div>`;
}

function renderInspector() {
  const inspector = $("inspector");
  if (state.layer === "venue") {
    renderVenueInspector(inspector);
    return;
  }
  const paper = byId.get(state.selected);
  inspector.classList.toggle("is-selected", Boolean(paper));
  if (!paper) {
    const local = savedInSession().sort(priorityOrder);
    const featured = groups.get(state.session).filter(p => p.kind !== "poster").slice(0, 4);
    inspector.innerHTML = `<h2>Session ${state.session}</h2>
      <p class="sub">${describe(slots.get(state.session))} AEDT</p>
      <p class="sub">Select a board to see the paper, or search by its title, author or board number.</p>
      ${local.length ? sidePapers("Saved in this session", local.slice(0, 6))
        : sidePapers("Orals and spotlights with posters", featured)}
      <div class="paper-links"><a href="${slots.get(state.session).url}" target="_blank" rel="noopener">Official session</a></div>`;
    return;
  }
  const item = saved.get(paper.id);
  const talk = talkByPaper.get(paper.id);
  const boardGroup = paper.board && map.points.get(paper.board);
  inspector.innerHTML = `<div class="inspector-head">
    <span class="board-id">${escapeHtml(paper.board || "Board pending")}</span>
    <button type="button" class="icon-button" id="close-poster" aria-label="Close paper details">×</button>
    </div>
    <h2>${escapeHtml(paper.title)}</h2>
    <p class="sub">${escapeHtml(authors(paper))}</p>
    <div class="paper-meta"><span><strong>Session ${paper.session}</strong> · ${describe(slots.get(paper.session))} AEDT</span>
      <span>Exhibition Halls 1–4${paper.position ? ` · Row ${paper.position[0]}` : ""}</span>
      ${paper.topic ? `<span>${escapeHtml(paper.topic)}</span>` : ""}
      ${talk ? `<span><strong>Oral</strong> · ${describe(talk)} · ${escapeHtml(talk.room)}</span>` : ""}
    </div>
    <div class="poster-actions">
      ${saveButton(paper, true)}
      ${item ? `<button type="button" class="button" data-visited="${paper.id}" aria-pressed="${item.visited}">${item.visited ? "Visited ✓" : "Mark visited"}</button>` : ""}
    </div>
    <div class="paper-links">
      <a href="${escapeHtml(paper.official)}" target="_blank" rel="noopener">Official poster</a>
      ${paper.paper ? `<a href="${escapeHtml(paper.paper)}" target="_blank" rel="noopener">OpenReview</a>` : ""}
      ${paper.project ? `<a href="${escapeHtml(paper.project)}" target="_blank" rel="noopener">Project</a>` : ""}
    </div>
    ${visitControls(paper, item)}
    ${boardGroup?.papers.length > 1 ? sidePapers("Also at this board", boardGroup.papers.filter(p => p.id !== paper.id)) : ""}`;
}

function setHash() {
  const detail = state.selected ? "/" + state.selected : state.layer === "boards" ? "/boards" : "";
  const hash = state.tab === "map" ? `#map/s${state.session}${detail}` : `#${state.tab}`;
  if (location.hash !== hash) history.replaceState(null, "", hash);
}

function changeTab(tab) {
  state.tab = tab;
  for (const button of document.querySelectorAll("[data-tab]")) {
    if (button.dataset.tab === tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  for (const name of ["map", "papers", "visit"]) $(name + "-view").hidden = name !== tab;
  const content = {
    map: ["NeurIPS 2026 Poster Map", ""],
    papers: ["Browse papers", "Find posters by title, author, topic or session."],
    visit: ["My visit", "Plan your poster stops and keep notes from the hall."],
  };
  $("page-title").textContent = content[tab][0];
  $("page-description").textContent = content[tab][1];
  $("page-description").hidden = !content[tab][1];
  if (tab === "papers") renderPapers();
  if (tab === "visit") renderVisit();
  setHash();
}

function changeSession(id) {
  if (!slots.has(id)) return;
  state.session = id;
  state.selected = null;
  state.layer = "boards";
  renderMap();
  map.fit();
  setHash();
}

function selectPaper(paper, { zoom = true, scroll = false } = {}) {
  if (!paper) return;
  state.session = paper.session;
  state.selected = paper.id;
  state.layer = "boards";
  closeSearch();
  changeTab("map");
  renderMap();
  if (zoom) requestAnimationFrame(() => {
    map.resize();
    if (paper.board) map.focus(paper.board);
  });
  if (matchMedia("(max-width: 500px)").matches) {
    $("map-viewport").scrollIntoView({ block: "start" });
  } else if (scroll) {
    $("map-view").scrollIntoView({ block: "nearest" });
  }
}

function clearSelection() {
  state.selected = null;
  renderMap();
  setHash();
  $("map-viewport").focus({ preventScroll: true });
}

function searchPapers(query) {
  const raw = normalize(query);
  if (!raw) return [];
  const terms = raw.split(/\s+/);
  const rank = [];
  for (const row of searchRows) {
    if (!terms.every(term => row.text.includes(term))) continue;
    const score = row.board === raw ? 0 : row.title.startsWith(raw) ? 1
      : row.title.includes(raw) ? 2 : row.board && row.board.startsWith(raw) ? 3 : 4;
    rank.push({ score, paper: row.paper });
  }
  return rank.sort((a, b) => a.score - b.score
    || Number(b.paper.session === state.session) - Number(a.paper.session === state.session))
    .map(item => item.paper);
}

function showSearch() {
  const query = search.value.trim();
  state.searchFocus = -1;
  search.removeAttribute("aria-activedescendant");
  if (!query) return closeSearch();
  const results = searchPapers(query);
  state.suggested = results.slice(0, 8);
  suggestions.innerHTML = state.suggested.length ? state.suggested.map(paper =>
    `<button type="button" role="option" aria-selected="false" class="search-result" tabindex="-1" id="result-${paper.id}" data-pick="${paper.id}">
      <span><strong>${escapeHtml(paper.title)}</strong><small>${escapeHtml(authors(paper))}</small></span>
      <span class="result-tag">${escapeHtml(paper.board || "Poster")} · S${paper.session}</span>
    </button>`
  ).join("") : '<p class="no-results" role="status">No matching papers.</p>';
  search.setAttribute("aria-expanded", "true");
  suggestions.hidden = false;
}

function closeSearch() {
  state.searchFocus = -1;
  suggestions.hidden = true;
  search.setAttribute("aria-expanded", "false");
  search.removeAttribute("aria-activedescendant");
}

function searchKey(event) {
  if (event.key === "Escape" && !suggestions.hidden) {
    event.preventDefault();
    closeSearch();
    return;
  }
  if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
  if (suggestions.hidden) showSearch();
  const { suggested } = state;
  if (!suggested.length) return;
  event.preventDefault();
  const step = event.key === "ArrowDown" ? 1 : -1;
  state.searchFocus = state.searchFocus < 0 && step < 0
    ? suggested.length - 1 : (state.searchFocus + step + suggested.length) % suggested.length;
  const id = `result-${suggested[state.searchFocus].id}`;
  search.setAttribute("aria-activedescendant", id);
  for (const option of suggestions.querySelectorAll("[role=option]")) {
    option.setAttribute("aria-selected", option.id === id);
  }
  $(id).scrollIntoView({ block: "nearest" });
}

function paperTile(paper, forVisit = false) {
  const item = saved.get(paper.id);
  const label = forVisit && item ? [item.priority === "must" ? "Must see" : "If time", item.visited ? "Visited" : ""].filter(Boolean)
    : paper.kind !== "poster" ? [paper.kind[0].toUpperCase() + paper.kind.slice(1)] : [];
  return `<article class="paper-tile">
    <p class="tile-meta">${[paper.board, `Session ${paper.session}`, ...label].filter(Boolean).map(escapeHtml).join(" · ")}</p>
    <h3>${escapeHtml(paper.title)}</h3>
    <p>${escapeHtml(authors(paper))}</p>
    ${item?.note && forVisit ? `<p>${escapeHtml(item.note)}</p>` : ""}
    <div class="tile-actions">
      <button type="button" class="button" data-pick="${paper.id}">Show on map</button>
      ${forVisit
        ? `<button type="button" class="button" data-visited="${paper.id}" aria-pressed="${item.visited}">${item.visited ? "Visited ✓" : "Mark visited"}</button>`
        : saveButton(paper)}
    </div></article>`;
}

function renderPapers() {
  const query = search.value.trim();
  const session = Number($("papers-session").value);
  const topic = $("papers-topic").value;
  const kind = $("papers-kind").value;
  const papers = (query ? searchPapers(query) : program.papers).filter(paper =>
    (!session || paper.session === session) && (!topic || paper.topic === topic) && (!kind || paper.kind === kind)
  );
  $("papers-count").textContent = `${numbers.format(papers.length)} ${papers.length === 1 ? "paper" : "papers"}`;
  $("paper-list").innerHTML = papers.length ? papers.slice(0, state.pageSize).map(p => paperTile(p)).join("")
    : '<p class="empty">No papers match these filters.</p>';
  $("more-papers").hidden = papers.length <= state.pageSize;
}

function renderVisit() {
  $("visit-count").textContent = saved.size
    ? `${saved.size} saved · ${[...saved.values()].filter(item => item.visited).length} visited` : "No saved papers yet";
  $("share-visit").disabled = !saved.size || location.protocol === "file:";
  $("visit-list").innerHTML = saved.size ? program.sessions.map(slot => {
    const papers = savedInSession(slot.id).sort(priorityOrder);
    return papers.length ? `<section class="visit-group">
      <h2>Session ${slot.id} · ${describe(slot)}</h2><div class="paper-list">${papers.map(p => paperTile(p, true)).join("")}</div>
    </section>` : "";
  }).join("") : '<p class="empty">Find a poster and select “Save to my visit” to start a session-by-session list.</p>';
}

function updateSaved() {
  $("saved-count").hidden = !saved.size;
  $("saved-count").textContent = numbers.format(saved.size);
  persist();
  if (state.tab === "map") renderMap();
  if (state.tab === "papers") renderPapers();
  if (state.tab === "visit") renderVisit();
}

let toastTimer;
function notify(message) {
  const toast = $("toast");
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
}

function openBoardFinder() {
  $("board-context").textContent = `Session ${state.session} · ${describe(slots.get(state.session))} AEDT`;
  $("board-input").value = "";
  renderBoardFinder();
  $("board-dialog").showModal();
  $("board-input").focus();
}

function renderBoardFinder() {
  const text = normalize($("board-input").value).replace(/\s+/g, "");
  const papers = [...groups.get(state.session)].filter(paper => paper.position).sort(orderedByBoard);
  const unique = [...new Map(papers.map(p => [p.board, p])).values()];
  if (!text) {
    const rows = [...new Set(unique.map(p => p.position[0]))];
    $("board-results").innerHTML = rows.map(row =>
      `<button type="button" class="button" data-row="${row}">Row ${row}</button>`
    ).join("");
    return;
  }
  const matches = unique.filter(paper => normalize(paper.board).includes(text)
    || String(paper.position[0]) === text.replace(/^0/, ""));
  const exact = matches.find(paper => normalize(paper.board) === text || normalize(paper.board) === "s" + text);
  const ordered = exact ? [exact, ...matches.filter(paper => paper !== exact)] : matches;
  $("board-results").innerHTML = ordered.length ? ordered.slice(0, 96).map(paper =>
    `<button type="button" class="button" data-pick="${paper.id}" title="${escapeHtml(paper.title)}">${escapeHtml(paper.board)}</button>`
  ).join("") : '<p class="empty">No matching boards in this session. Search across sessions at the top of the page.</p>';
}

function openAfternoon() {
  const first = state.session - (state.session % 2 === 0 ? 1 : 0);
  const slot = slots.get(first);
  const schedule = "https://neurips.cc/virtual/2026/loc/sydney/calendar?filter_events=&filter_rooms=";
  const talkPath = { 1: 178414, 3: 178416, 5: 178418 }[first];
  const events = [
    ["14:00–15:00", "Invited talk", `https://neurips.cc/virtual/2026/invited-talk/${talkPath}`],
    ["15:30–17:00", "Parallel oral sessions", schedule],
  ];
  if (first === 1) {
    events.unshift(
      ["13:30–14:00", "Test of Time Award", "https://neurips.cc/virtual/2026/test-of-time/180658"],
      ["13:30–16:30", "Affinity Joint Poster Session · Halls 1–4", "https://neurips.cc/virtual/2026/affinity-poster-session/180917"],
    );
  }
  if (first === 5) {
    events.unshift(["13:30–14:00", "Sejnowski–Hinton Award", "https://neurips.cc/virtual/2026/award/180677"]);
  }
  $("afternoon-events").innerHTML = `<p>${weekday.format(new Date(slot.start))} ${date.format(new Date(slot.start))} · Sydney time (AEDT)</p>
    ${events.map(([hours, title, url]) => `<div class="event-line"><span><strong>${title}</strong><small>${hours}</small></span>
      <a href="${url}" class="button" target="_blank" rel="noopener">Program</a></div>`).join("")}
    <div class="paper-links"><a href="${schedule}" target="_blank" rel="noopener">Full Sydney schedule</a></div>`;
  $("afternoon-dialog").showModal();
}

function openToday() {
  const now = new Date();
  const today = dayKey.format(now);
  const sessions = program.sessions.filter(s => dayKey.format(new Date(s.start)) === today);
  const orals = program.orals.filter(t => dayKey.format(new Date(t.start)) === today && Date.parse(t.end) > now);
  const list = [...sessions.map(s => ({ ...s, title: `Poster session ${s.id}`, room: "Exhibition Halls 1–4", slot: s.id })),
    ...orals.slice(0, 5)].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  $("today-events").innerHTML = list.length ? `<p>${date.format(now)} · Sydney time (AEDT)</p>` + list.map(event => {
    const inProgress = Date.parse(event.start) <= now && now < Date.parse(event.end);
    const action = event.slot ? `<button type="button" class="button" data-session="${event.slot}">Show map</button>`
      : `<a class="button" href="${escapeHtml(event.url)}" target="_blank" rel="noopener">Talk</a>`;
    return `<div class="event-line"><span><strong>${escapeHtml(event.title)}</strong><small>${time(event.start)}–${time(event.end)} · ${escapeHtml(event.room)}${inProgress ? " · Now" : ""}</small></span>${action}</div>`;
  }).join("") : '<p>No poster sessions or upcoming paper talks today. Main poster sessions run 8–10 Dec at 10:00–13:00 and 17:00–20:00 AEDT.</p>';
  $("today-dialog").showModal();
}

function shareVisit() {
  const url = new URL(location.href);
  url.hash = "visit";
  url.searchParams.set("visit", [...saved].map(([id, item]) => id + (item.priority === "must" ? "m" : "")).join("."));
  if (url.href.length > 6500) {
    notify("This list is too large for a single share link.");
    return;
  }
  $("share-description").textContent = "The link contains paper IDs and priorities. Visit notes and visited status stay on this device.";
  $("share-url").hidden = false;
  $("share-url").value = url.href;
  $("copy-share").hidden = false;
  $("import-share").hidden = true;
  $("share-dialog").showModal();
}

function sharedList() {
  const raw = new URLSearchParams(location.search).get("visit");
  if (!raw) return [];
  return [...new Map(raw.split(".").slice(0, 900).flatMap(field => {
    const match = /^(\d+)(m?)$/.exec(field);
    if (!match || !byId.has(Number(match[1]))) return [];
    return [[Number(match[1]), match[2] ? "must" : "maybe"]];
  }))];
}

function loadRoute() {
  const [tab, session, paper] = location.hash.replace(/^#/, "").split("/");
  if (tab === "papers" || tab === "visit") return changeTab(tab);
  if (tab === "map") {
    state.selected = null;
    state.layer = paper === "boards" ? "boards" : "venue";
    const slot = Number(session?.slice(1));
    if (slots.has(slot)) state.session = slot;
    if (byId.has(Number(paper))) return selectPaper(byId.get(Number(paper)));
  }
  changeTab("map");
  renderMap();
  map.fit();
}

$("sessions").addEventListener("pointerdown", closeSearch);
$("saved-only").addEventListener("change", event => {
  state.savedOnly = event.target.checked;
  renderMap();
});
$("zoom-in").addEventListener("click", () => map.zoomAt(1.45));
$("zoom-out").addEventListener("click", () => map.zoomAt(1 / 1.45));
$("fit-map").addEventListener("click", () => map.fit());
$("browse-boards").addEventListener("click", openBoardFinder);
$("board-input").addEventListener("input", renderBoardFinder);
$("board-input").addEventListener("keydown", event => {
  if (event.key === "Enter") $("board-results").querySelector("button")?.click();
});
$("now-button").addEventListener("click", openToday);
$("afternoon-button").addEventListener("click", openAfternoon);
$("share-visit").addEventListener("click", shareVisit);
$("copy-share").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("share-url").value);
    notify("Visit link copied.");
  } catch {
    $("share-url").select();
    notify("Select and copy the link.");
  }
});
$("search-form").addEventListener("submit", event => {
  event.preventDefault();
  if (state.tab === "papers" && state.searchFocus < 0) {
    closeSearch();
    return;
  }
  const paper = state.suggested[Math.max(0, state.searchFocus)];
  if (paper && !suggestions.hidden) selectPaper(paper, { scroll: true });
});
search.addEventListener("keydown", searchKey);
search.addEventListener("focus", showSearch);
search.addEventListener("input", () => {
  state.pageSize = 24;
  showSearch();
  if (state.tab === "papers") renderPapers();
});

$("more-papers").addEventListener("click", () => {
  state.pageSize += 24;
  renderPapers();
});
for (const id of ["papers-session", "papers-topic", "papers-kind"]) {
  $(id).addEventListener("change", () => {
    state.pageSize = 24;
    renderPapers();
  });
  if (id === "papers-session") {
    for (const slot of program.sessions) $(id).add(new Option(`Session ${slot.id}`, slot.id));
  }
  if (id === "papers-topic") {
    const topics = [...new Set(program.papers.map(p => p.topic).filter(Boolean))].sort();
    for (const topic of topics) $(id).add(new Option(topic, topic));
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!event.target.closest(".search-wrap")) closeSearch();
  if (!button) return;
  const { tab, session, pick, row, save, visited, layer, hall } = button.dataset;
  if (tab) changeTab(tab);
  if (layer) changeLayer(layer);
  if (hall) {
    selectHall(Number(hall));
    $("inspector").querySelector(`[data-hall="${hall}"]`).focus({ preventScroll: true });
  }
  if (session) {
    $("today-dialog").close();
    changeTab("map");
    changeSession(Number(session));
    $("sessions").querySelector(`[data-session="${session}"]`).focus({ preventScroll: true });
  }
  if (pick) {
    $("board-dialog").close();
    selectPaper(byId.get(Number(pick)), { scroll: true });
  }
  if (row) {
    $("board-input").value = row;
    renderBoardFinder();
    $("board-input").focus();
  }
  if (save) {
    const id = Number(save);
    const wasSaved = saved.delete(id);
    if (!wasSaved) saved.set(id, { priority: "maybe", visited: false, note: "" });
    updateSaved();
    notify(wasSaved ? "Removed from My visit." : "Saved to My visit.");
    document.querySelector(`[data-save="${id}"]`)?.focus({ preventScroll: true });
  }
  if (visited) {
    const item = saved.get(Number(visited));
    if (item) {
      item.visited = !item.visited;
      updateSaved();
      document.querySelector(`[data-visited="${visited}"]`)?.focus({ preventScroll: true });
    }
  }
  if (button.id === "close-poster") clearSelection();
});

document.addEventListener("input", event => {
  const item = saved.get(Number(event.target.dataset.note));
  if (item) {
    item.note = event.target.value;
    persist();
  }
});
document.addEventListener("change", event => {
  const item = saved.get(Number(event.target.dataset.priority));
  if (item) {
    item.priority = event.target.value;
    persist();
  }
});
document.addEventListener("keydown", event => {
  if (event.key !== "/" || event.target.matches("input, textarea, select") || document.querySelector("dialog[open]")) return;
  event.preventDefault();
  search.focus();
});
window.addEventListener("hashchange", loadRoute);
renderSessions();
setInterval(() => {
  const now = activeSession()?.id;
  document.querySelector(".live-dot").classList.toggle("active", Boolean(now));
  for (const button of $("sessions").querySelectorAll("button")) {
    button.classList.toggle("is-now", Number(button.dataset.session) === now);
  }
}, 30_000);
loadRoute();
$("saved-count").hidden = !saved.size;
$("saved-count").textContent = saved.size;

const importable = sharedList();
if (importable.length) {
  $("share-description").textContent = `This shared list has ${importable.length} ${importable.length === 1 ? "paper" : "papers"}.`;
  $("share-url").hidden = true;
  $("copy-share").hidden = true;
  $("import-share").hidden = false;
  $("share-dialog").showModal();
  $("import-share").addEventListener("click", () => {
    for (const [id, priority] of importable) {
      if (!saved.has(id)) saved.set(id, { priority, visited: false, note: "" });
    }
    const url = new URL(location.href);
    url.searchParams.delete("visit");
    history.replaceState(null, "", url.href);
    $("share-dialog").close();
    updateSaved();
    changeTab("visit");
    notify("Shared papers added to My visit.");
  }, { once: true });
}

if (window.isSecureContext && "serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
