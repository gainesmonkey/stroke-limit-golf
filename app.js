// Stroke Limit Golf - Main Application Controller
// Zero-download party scramble scorecard, stroke limit capper, first-tee QR share, and free GPS rangefinder.

import { COURSES, getCourseById } from "./courses.js";
import { renderQrSvg } from "./qr.js";
import { GolfRangefinder } from "./gps.js";
import {
  searchCoursesByName,
  findNearbyCourses,
  loadCourseLayout,
  getCachedCourses,
  getCachedCourseById
} from "./course-search.js";
import {
  FREE_HOLE_LIMIT,
  FORMAT_LABELS,
  CAP_RULES,
  createDefaultOuting,
  getHoleCap,
  evaluateHoleScore,
  formatToPar,
  computeLeaderboard,
  resolveOutingCourseName,
  encodeOutingSharePayload,
  decodeOutingSharePayload,
  buildTextSummary,
  exportScorecardPng
} from "./scorecard.js";

// Live Stripe Payment Links (Gaines Capital LLC, automatic tax enabled)
// - Single Outing Pass ($9.99):             redirects to https://strokelimit.com/?pass=outing2026
// - Season Pass ($39/yr Founding Golfer):   redirects to https://strokelimit.com/?pass=season2026
const CHECKOUT_OUTING_URL = "https://buy.stripe.com/fZu7sL6aDdAN5v71zP6g80r";
const CHECKOUT_SEASON_URL = "https://buy.stripe.com/5kQ5kD1Un9kx5v792h6g80t";
const PROSHOP_WEBHOOK_URL = "https://hook.us2.make.com/lw6hbts20t0j3x6p5vz8dep7ckx3mcd2";
const STORAGE_KEY = "stroke_limit_golf_state_v1";
const PROSHOP_WAITLIST_KEY = "stroke_limit_proshop_waitlist_v1";
const URL_PASS_TOKENS = {
  outing2026: "outing",
  group2026: "outing",
  season2026: "season"
};
const VALID_PASS_CODES = {
  GROUP2026: "outing",
  STROKELIMIT: "outing",
  SEASON2026: "season"
};

let state = loadState();
let rangefinder = null;
let toastTimer = null;
let activeView = "home";
let deferredInstallPrompt = null;
const courseFinderState = {
  gps: { results: [], loadingId: null },
  outing: { results: [], loadingId: null }
};

function getActiveCourse() {
  if (state.customCourse && state.customCourse.id === state.courseId) {
    return state.customCourse;
  }
  const cached = getCachedCourseById(state.courseId);
  if (cached) {
    state.customCourse = cached;
    return cached;
  }
  return getCourseById(state.courseId);
}

function hasRecordedScores(currentState) {
  if (!currentState || !Array.isArray(currentState.teams)) return false;
  return currentState.teams.some((team) => {
    if (!team || !team.scores || typeof team.scores !== "object") return false;
    return Object.values(team.scores).some(
      (val) => val !== undefined && val !== null && val !== ""
    );
  });
}

function loadState() {
  const fallback = createDefaultOuting();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;

    const merged = {
      ...fallback,
      ...parsed,
      sideGames: { ...fallback.sideGames, ...(parsed.sideGames || {}) },
      honors: {
        ctp: { ...(parsed.honors?.ctp || {}) },
        longDrive: { ...(parsed.honors?.longDrive || {}) }
      }
    };

    if (!merged.customCourse && merged.courseId && String(merged.courseId).startsWith("osm-")) {
      merged.customCourse = getCachedCourseById(merged.courseId);
    }
    if (!Array.isArray(merged.pars) || merged.pars.length !== 18) {
      const activeCourse = merged.customCourse || getCourseById(merged.courseId);
      merged.pars = activeCourse.holes.map((h) => h.par);
    }
    if (!Array.isArray(merged.teams) || merged.teams.length === 0) {
      merged.teams = fallback.teams;
    }
    if (merged.passUnlocked && !merged.passTier) {
      merged.passTier = "outing";
    }
    return merged;
  } catch {
    return fallback;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

function loadProShopWaitlist() {
  try {
    const raw = localStorage.getItem(PROSHOP_WAITLIST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

function saveProShopWaitlist(entry) {
  try {
    localStorage.setItem(PROSHOP_WAITLIST_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

function applyPassUnlock(tier = "outing") {
  state.passUnlocked = true;
  if (tier === "season" || state.passTier !== "season") {
    state.passTier = tier === "season" ? "season" : "outing";
  }
  saveState();
}

function showToast(message) {
  const el = document.getElementById("toast-banner");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add("hidden");
  }, 3200);
}

function isHoleLocked(holeNumber) {
  return !state.passUnlocked && holeNumber > FREE_HOLE_LIMIT;
}

function handleIncomingUrlParams() {
  const params = new URLSearchParams(window.location.search);
  let changedUrl = false;
  let hadJoinParam = false;
  let hadPassParam = false;

  // 1. Incoming 1st-Tee QR join payload (?join=...)
  const joinPayload = params.get("join");
  if (joinPayload) {
    hadJoinParam = true;
    try {
      const joined = decodeOutingSharePayload(joinPayload);
      const keepLocalPass = state.passUnlocked;
      const keepLocalTier = state.passTier;
      state = joined;
      if (keepLocalPass) {
        state.passUnlocked = true;
        state.passTier = keepLocalTier === "season" ? "season" : (state.passTier || keepLocalTier || "outing");
      }
      saveState();
      showToast(`Joined "${state.outingName}" (${state.teams.length} groups).`);
    } catch {
      showToast("Could not read outing join link. Using your saved round.");
    }
    params.delete("join");
    changedUrl = true;
  }

  // 2. Instant post-checkout pass unlock (?pass=outing2026 | season2026 | group2026)
  const rawPassParam = params.get("pass");
  const passParam = (rawPassParam || "").trim().toLowerCase();
  if (rawPassParam !== null && rawPassParam.trim() !== "") {
    hadPassParam = true;
  }
  const matchedTier = URL_PASS_TOKENS[passParam];
  if (matchedTier) {
    applyPassUnlock(matchedTier);
    showToast(
      matchedTier === "season"
        ? "Season Pass unlocked. Unlimited rounds and 15% Pro Shop perks active."
        : "Single Outing Pass unlocked. All 18 holes are open."
    );
    params.delete("pass");
    changedUrl = true;
  }

  if (changedUrl && window.history && window.history.replaceState) {
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`;
    window.history.replaceState({}, "", cleanUrl);
  }

  return { hadJoinParam, hadPassParam };
}

function renderHomeView() {
  renderTopBar();
  const outingLink = document.getElementById("btn-home-checkout-outing");
  const seasonLink = document.getElementById("btn-home-checkout-season");
  const statusBadge = document.getElementById("home-pass-status-badge");

  if (outingLink) outingLink.href = CHECKOUT_OUTING_URL;
  if (seasonLink) seasonLink.href = CHECKOUT_SEASON_URL;
  if (statusBadge) {
    if (state.passUnlocked) {
      statusBadge.textContent =
        state.passTier === "season" ? "Season Pass Active" : "Outing Pass Active";
    } else {
      statusBadge.textContent = "Founding Rate Open";
    }
  }
}

function jumpToGiftVoucher() {
  switchView("shop", { scroll: false });
  setTimeout(() => {
    document.getElementById("gift-voucher-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80);
}

function switchView(viewName, options = { scroll: true }) {
  activeView = viewName;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));

  const viewEl = document.getElementById(`view-${viewName}`);
  if (viewEl) viewEl.classList.add("active");

  const navBtn = document.querySelector(`.nav-tab[data-nav="${viewName}"]`);
  if (navBtn) navBtn.classList.add("active");

  const brandBtn = document.getElementById("btn-brand-home");
  if (brandBtn) brandBtn.classList.toggle("is-home-active", viewName === "home");

  if (viewName === "home") {
    renderHomeView();
  } else if (viewName === "gps") {
    const isFirstInit = !rangefinder;
    ensureRangefinder();
    if (rangefinder) rangefinder.invalidateSize(isFirstInit);
  } else if (viewName === "board") {
    renderBoardView();
  } else if (viewName === "outing") {
    renderOutingView();
  } else if (viewName === "shop") {
    renderShopView();
  } else {
    renderScoreView();
  }

  if (options?.scroll !== false) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function renderTopBar() {
  document.getElementById("topbar-outing-label").textContent = state.outingName || "Stroke Limit Golf";
  const passBtn = document.getElementById("btn-pass-pill");
  if (state.passUnlocked) {
    passBtn.textContent = state.passTier === "season" ? "Season Pass Active" : "Outing Pass Active";
    passBtn.classList.add("is-unlocked");
  } else {
    passBtn.textContent = "$9.99 / $39 Pass";
    passBtn.classList.remove("is-unlocked");
  }
}

function getScoreDescriptor(effective, par, capped) {
  if (capped) return { text: "CAPPED", cls: "is-capped-tag" };
  const diff = effective - par;
  if (effective === 1) return { text: "ACE", cls: "is-birdie" };
  if (diff <= -2) return { text: "EAGLE", cls: "is-birdie" };
  if (diff === -1) return { text: "BIRDIE", cls: "is-birdie" };
  if (diff === 0) return { text: "PAR", cls: "" };
  if (diff === 1) return { text: "BOGEY", cls: "" };
  if (diff === 2) return { text: "DOUBLE", cls: "" };
  return { text: `+${diff}`, cls: "" };
}

function renderScoreView() {
  renderTopBar();
  const hole = Math.max(1, Math.min(state.holesCount, state.activeHole));
  state.activeHole = hole;

  const course = getActiveCourse();
  const holeMeta = course.holes[hole - 1] || { par: 4, yards: 380 };
  const par = state.pars[hole - 1] || holeMeta.par;
  const capMax = getHoleCap(par, state.capRule);
  const capMeta = CAP_RULES[state.capRule] || CAP_RULES.double_par;

  document.getElementById("active-hole-heading").textContent = `Hole ${hole}`;
  document.getElementById("active-hole-par").textContent = `Par ${par}`;
  document.getElementById("active-hole-yards").textContent = `${holeMeta.yards} yds`;
  document.getElementById("jump-gps-hole-num").textContent = String(hole);
  document.getElementById("active-hole-cap-line").textContent =
    capMax !== null
      ? `Stroke Limit: ${capMeta.shortLabel} (Pick up at ${capMax})`
      : "Stroke Limit: Off (Counting every swing)";

  // Hole strip selector
  const strip = document.getElementById("hole-selector-strip");
  strip.innerHTML = Array.from({ length: state.holesCount }, (_, idx) => {
    const hNum = idx + 1;
    const locked = isHoleLocked(hNum);
    const hasScore = state.teams.some((t) => t.scores[hNum] !== undefined && t.scores[hNum] !== null);
    const classes = ["hole-pill"];
    if (hNum === hole) classes.push("active");
    if (hasScore) classes.push("has-score");
    if (locked) classes.push("is-locked");
    return `<button type="button" class="${classes.join(" ")}" data-select-hole="${hNum}" aria-label="Hole ${hNum}${locked ? " locked" : ""}">${hNum}</button>`;
  }).join("");

  const lockBanner = document.getElementById("hole-lock-banner");
  const activeBody = document.getElementById("score-active-body");

  if (isHoleLocked(hole)) {
    lockBanner.classList.remove("hidden");
    activeBody.classList.add("hidden");
    return;
  }

  lockBanner.classList.add("hidden");
  activeBody.classList.remove("hidden");

  // Skins live status strip
  const { rows, skins } = computeLeaderboard(state);
  const skinsStrip = document.getElementById("hole-skins-strip");
  if (state.sideGames.skins && state.teams.length >= 2) {
    skinsStrip.classList.remove("hidden");
    const holeSkin = skins.perHole[hole] || { status: "open", value: 1 };
    let skinText = `Skins Active: Hole ${hole} worth ${holeSkin.value} skin${holeSkin.value === 1 ? "" : "s"}`;
    if (holeSkin.status === "won") {
      skinText = `Skin Won: ${holeSkin.winnerName} took ${holeSkin.value} skin${holeSkin.value === 1 ? "" : "s"} with a ${holeSkin.score}`;
    } else if (holeSkin.status === "push") {
      skinText = state.sideGames.skinsCarryOver
        ? `Tied at ${holeSkin.score}: ${holeSkin.value} skin${holeSkin.value === 1 ? "" : "s"} carry over to Hole ${Math.min(state.holesCount, hole + 1)}`
        : `Tied at ${holeSkin.score}: No skin awarded on Hole ${hole}`;
    }
    skinsStrip.innerHTML = `<span>${escapeHtml(skinText)}</span><span>${state.sideGames.skinsCarryOver ? "Carry-Over" : "Straight"}</span>`;
  } else {
    skinsStrip.classList.add("hidden");
  }

  // Team scoring rows
  const rowMap = new Map(rows.map((r) => [r.teamId, r]));
  const listEl = document.getElementById("team-score-list");

  listEl.innerHTML = state.teams.map((team) => {
    const evalScore = evaluateHoleScore(team.scores[hole], par, state.capRule);
    const summary = rowMap.get(team.id);
    const toParStr = summary ? formatToPar(summary.toPar) : "--";
    const runClass =
      summary && summary.toPar !== null
        ? summary.toPar < 0
          ? "under"
          : summary.toPar > 0
            ? "over"
            : ""
        : "";

    let displayNum = "--";
    let subHtml = `<span class="score-sub-tag">Tap + or Par ${par}</span>`;
    if (evalScore.entered) {
      displayNum = String(evalScore.effective);
      const desc = getScoreDescriptor(evalScore.effective, par, evalScore.capped);
      subHtml = `<span class="score-sub-tag ${desc.cls}">${desc.text}</span>`;
    }

    return `
      <div class="team-score-card ${evalScore.capped ? "is-capped" : ""}">
        <div class="team-card-top">
          <div>
            <div class="team-name">${escapeHtml(team.name)}</div>
            ${team.members ? `<div class="team-members">${escapeHtml(team.members)}</div>` : ""}
          </div>
          <div class="team-running-pill ${runClass}">${toParStr} (${summary?.gross || 0})</div>
        </div>
        <div class="stepper-row">
          <button type="button" class="btn-stroke" data-step-team="${team.id}" data-delta="-1" aria-label="Decrease score for ${escapeHtml(team.name)}">&minus;</button>
          <div class="score-display-box">
            <div class="score-big-num">${displayNum}</div>
            ${subHtml}
          </div>
          <button type="button" class="btn-stroke btn-stroke-plus" data-step-team="${team.id}" data-delta="1" aria-label="Increase score for ${escapeHtml(team.name)}">+</button>
        </div>
        ${!evalScore.entered ? `<button type="button" class="btn-par-quick" data-quick-par="${team.id}">Card Par (${par})</button>` : ""}
      </div>
    `;
  }).join("");

  renderHoleHonors(hole, par);
}

function renderHoleHonors(hole, par) {
  const card = document.getElementById("hole-sidegames-card");
  const grid = document.getElementById("hole-honors-grid");
  const showCtp = state.sideGames.ctp && par === 3;
  const showLd = state.sideGames.longDrive && par >= 4;

  if (!showCtp && !showLd) {
    card.classList.add("hidden");
    return;
  }

  card.classList.remove("hidden");
  const teamOptions = state.teams
    .map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`)
    .join("");

  const blocks = [];

  if (showCtp) {
    const current = state.honors.ctp[hole] || { teamId: "", note: "" };
    blocks.push(`
      <div class="honor-box">
        <label for="select-ctp-team">Closest to the Pin (Hole ${hole} Par 3)</label>
        <div class="honor-inputs">
          <select id="select-ctp-team" data-honor-type="ctp">
            <option value="">No winner yet</option>
            ${teamOptions}
          </select>
          <input type="text" id="input-ctp-note" data-honor-note="ctp" maxlength="16" placeholder="e.g. 6 ft" value="${escapeHtml(current.note || "")}" />
        </div>
      </div>
    `);
  }

  if (showLd) {
    const current = state.honors.longDrive[hole] || { teamId: "", note: "" };
    blocks.push(`
      <div class="honor-box">
        <label for="select-ld-team">Longest Drive (Hole ${hole} Par ${par})</label>
        <div class="honor-inputs">
          <select id="select-ld-team" data-honor-type="longDrive">
            <option value="">No winner yet</option>
            ${teamOptions}
          </select>
          <input type="text" id="input-ld-note" data-honor-note="longDrive" maxlength="16" placeholder="e.g. 278 yds" value="${escapeHtml(current.note || "")}" />
        </div>
      </div>
    `);
  }

  grid.innerHTML = blocks.join("");

  if (showCtp && state.honors.ctp[hole]?.teamId) {
    document.getElementById("select-ctp-team").value = state.honors.ctp[hole].teamId;
  }
  if (showLd && state.honors.longDrive[hole]?.teamId) {
    document.getElementById("select-ld-team").value = state.honors.longDrive[hole].teamId;
  }
}

function stepTeamScore(teamId, delta) {
  const hole = state.activeHole;
  if (isHoleLocked(hole)) {
    openPassModal();
    return;
  }
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return;

  const par = state.pars[hole - 1] || 4;
  const capMax = getHoleCap(par, state.capRule);
  const current = team.scores[hole];

  if (current === undefined || current === null) {
    team.scores[hole] = delta > 0 ? par : Math.max(1, par - 1);
  } else {
    const next = current + delta;
    if (next < 1) {
      delete team.scores[hole];
    } else if (capMax !== null && next > capMax) {
      team.scores[hole] = capMax;
      showToast(`Stroke Limit reached (${capMax}). Pick up to keep pace of play moving.`);
    } else {
      team.scores[hole] = Math.min(20, next);
      if (capMax !== null && team.scores[hole] === capMax && delta > 0) {
        showToast(`Capped at ${capMax} (${CAP_RULES[state.capRule].shortLabel}).`);
      }
    }
  }

  saveState();
  renderScoreView();
}

function setQuickPar(teamId) {
  const hole = state.activeHole;
  if (isHoleLocked(hole)) {
    openPassModal();
    return;
  }
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return;
  team.scores[hole] = state.pars[hole - 1] || 4;
  saveState();
  renderScoreView();
}

// VIEW 2: GPS RANGEFINDER & WORLDWIDE COURSE FINDER
function setActiveHole(nextHole, syncGps = true) {
  const clamped = Math.max(1, Math.min(state.holesCount, Number(nextHole) || 1));
  state.activeHole = clamped;
  saveState();
  renderScoreView();
  if (syncGps && rangefinder) {
    rangefinder.setHole(clamped, true);
  }
}

function ensureRangefinder() {
  const activeCourse = getActiveCourse();
  if (!rangefinder) {
    rangefinder = new GolfRangefinder({
      mapElId: "gps-map",
      unit: state.unit || "yards",
      onUpdate: renderGpsHud,
      onDriveMeasured: (meters) => {
        if (meters && meters > 10) {
          const label = state.unit === "meters" ? `${Math.round(meters)} m` : `${Math.round(meters * 1.0936133)} yds`;
          showToast(`Drive measured: ${label}`);
        }
      }
    });
    rangefinder.init(activeCourse, state.activeHole);
  } else if (rangefinder.activeCourse?.id !== activeCourse.id) {
    rangefinder.loadCourse(activeCourse, state.activeHole, true);
  } else if (rangefinder.activeHoleNumber !== state.activeHole) {
    rangefinder.setHole(state.activeHole, true);
  }
  renderGpsCourseChips();
  renderSavedCourseChips();
  renderGpsHud(rangefinder.getMetrics());
}

function renderGpsCourseChips() {
  const wrap = document.getElementById("gps-course-chips");
  if (!wrap) return;
  wrap.innerHTML = COURSES.filter((c) => c.id !== "custom")
    .map(
      (c) => `
      <button type="button" class="course-chip ${state.courseId === c.id ? "active" : ""}" data-gps-course="${c.id}">
        ${escapeHtml(c.name)}
      </button>
    `
    )
    .join("");
}

function renderSavedCourseChips() {
  const cached = getCachedCourses();
  ["gps", "outing"].forEach((scope) => {
    const wrap = document.getElementById(`${scope}-saved-courses-wrap`);
    const container = document.getElementById(`${scope}-saved-courses-chips`);
    if (!wrap || !container) return;
    if (cached.length === 0) {
      wrap.classList.add("hidden");
      container.innerHTML = "";
      return;
    }
    wrap.classList.remove("hidden");
    container.innerHTML = cached
      .map((c) => {
        const tag = c.osmMappedHoles > 0 ? `${c.osmMappedHoles}G` : "Sat";
        return `
          <button type="button" class="saved-course-chip ${state.courseId === c.id ? "active" : ""}" data-saved-course="${escapeHtml(c.id)}">
            <span>${escapeHtml(c.name)}</span>
            <span class="saved-course-chip-tag">(${tag})</span>
          </button>
        `;
      })
      .join("");
  });
}

function setCourseSearchStatus(scope, message, options = { loading: false, isError: false }) {
  const el = document.getElementById(`${scope}-course-search-status`);
  if (!el) return;
  if (!message) {
    el.classList.add("hidden");
    el.classList.remove("is-error");
    el.innerHTML = "";
    return;
  }
  el.classList.remove("hidden");
  el.classList.toggle("is-error", Boolean(options.isError));
  const spinner = options.loading ? `<span class="slg-spinner is-dark" aria-hidden="true"></span>` : "";
  el.innerHTML = `${spinner}<span>${escapeHtml(message)}</span>`;
}

function renderCourseSearchResults(scope) {
  const container = document.getElementById(`${scope}-course-search-results`);
  if (!container) return;
  const { results, loadingId } = courseFinderState[scope];

  if (!Array.isArray(results) || results.length === 0) {
    container.classList.add("hidden");
    container.innerHTML = "";
    return;
  }

  container.classList.remove("hidden");
  container.innerHTML = results
    .map((c, idx) => {
      const cached = getCachedCourseById(c.id);
      const isActive = state.courseId === c.id;
      const isLoading = loadingId === c.id;
      const distHtml =
        typeof c.distanceMiles === "number"
          ? `<span class="course-dist-badge">${c.distanceMiles.toFixed(1)} mi</span>`
          : "";

      let badgeHtml = "";
      if (cached) {
        if (cached.osmMappedHoles > 0) {
          badgeHtml = `<div class="course-verified-badge">${cached.osmMappedHoles} Greens Mapped</div>`;
        } else {
          badgeHtml = `<div class="course-verified-badge is-tap-mode">Satellite Tap-to-Pin Mode</div>`;
        }
      }

      const btnLabel = isLoading
        ? `<span class="slg-spinner" aria-hidden="true"></span><span>Loading...</span>`
        : isActive
          ? "Loaded"
          : "Load Course";

      return `
        <div class="course-result-pill ${isActive ? "is-loaded" : ""}">
          <div class="course-result-meta">
            <div class="course-result-name">${escapeHtml(c.name)}</div>
            <div class="course-result-sub">
              <span>${escapeHtml(c.locationLabel || c.city || "Worldwide Course")}</span>
              ${distHtml}
            </div>
            ${badgeHtml}
          </div>
          <button
            type="button"
            class="btn-load-course ${isActive ? "is-loaded" : ""}"
            data-load-course-scope="${scope}"
            data-load-course-idx="${idx}"
            ${isLoading ? "disabled" : ""}
          >
            ${btnLabel}
          </button>
        </div>
      `;
    })
    .join("");
}

function applyLoadedCourse(loadedCourse, options = { notify: true }) {
  state.courseId = loadedCourse.id;
  state.customCourse = loadedCourse;
  state.customCourseName = loadedCourse.name;
  state.pars = loadedCourse.holes.map((h) => h.par);
  state.activeHole = 1;
  saveState();

  if (rangefinder) {
    rangefinder.loadCourse(loadedCourse, 1, true);
  }
  renderSavedCourseChips();
  renderGpsCourseChips();
  renderCourseSearchResults("gps");
  renderCourseSearchResults("outing");
  renderScoreView();
  if (activeView === "outing") {
    renderOutingView();
  } else if (activeView === "board") {
    renderBoardView();
  } else if (activeView === "gps" && rangefinder) {
    renderGpsHud(rangefinder.getMetrics());
  }

  if (options.notify) {
    showToast(`Loaded ${loadedCourse.name}. ${loadedCourse.mapStatusLabel}.`);
  }
}

async function handleCourseSearch(scope) {
  const input = document.getElementById(`${scope}-course-search-input`);
  const query = (input?.value || "").trim();
  if (query.length < 2) {
    setCourseSearchStatus(scope, "Enter a course name or city (e.g. Pebble Beach or Coeur d'Alene).", {
      isError: true
    });
    return;
  }

  setCourseSearchStatus(scope, `Searching OpenStreetMap for "${query}"...`, { loading: true });
  try {
    const results = await searchCoursesByName(query);
    courseFinderState[scope].results = results;
    renderCourseSearchResults(scope);
    if (results.length === 0) {
      setCourseSearchStatus(
        scope,
        `No golf courses found for "${query}". Try adding a city or state name.`,
        { isError: true }
      );
    } else {
      setCourseSearchStatus(
        scope,
        `Found ${results.length} course${results.length === 1 ? "" : "s"}. Tap Load Course to map holes and greens.`
      );
    }
  } catch (err) {
    setCourseSearchStatus(
      scope,
      err?.message || "Could not reach OpenStreetMap search. Check your connection or pick a saved course.",
      { isError: true }
    );
  }
}

function handleNearbyCourseSearch(scope) {
  if (!navigator.geolocation) {
    setCourseSearchStatus(scope, "Browser geolocation is not supported on this device.", { isError: true });
    return;
  }

  setCourseSearchStatus(scope, "Getting live GPS to find courses within 15 miles...", { loading: true });
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      setCourseSearchStatus(scope, "Scanning OpenStreetMap for nearby golf courses...", { loading: true });
      try {
        const results = await findNearbyCourses(lat, lon, 25000);
        courseFinderState[scope].results = results;
        renderCourseSearchResults(scope);
        if (results.length === 0) {
          setCourseSearchStatus(
            scope,
            "No OpenStreetMap golf courses found within 15 miles. Try searching by course name.",
            { isError: true }
          );
        } else {
          setCourseSearchStatus(
            scope,
            `Found ${results.length} nearby course${results.length === 1 ? "" : "s"} sorted by distance.`
          );
        }
      } catch (err) {
        setCourseSearchStatus(
          scope,
          err?.message || "Could not load nearby courses right now. Try searching by name.",
          { isError: true }
        );
      }
    },
    (err) => {
      const msg =
        err.code === 1
          ? "Location permission denied. Allow location in Safari/Chrome or search by course name."
          : "Could not lock GPS signal right now. Try searching by course name instead.";
      setCourseSearchStatus(scope, msg, { isError: true });
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
  );
}

async function handleLoadSearchedCourse(scope, idx) {
  const candidate = courseFinderState[scope].results[idx];
  if (!candidate) return;

  courseFinderState[scope].loadingId = candidate.id;
  renderCourseSearchResults(scope);
  setCourseSearchStatus(scope, `Loading holes, pars, and green GPS for ${candidate.name}...`, {
    loading: true
  });

  try {
    const loaded = await loadCourseLayout(candidate, { useCacheFirst: true });
    courseFinderState[scope].loadingId = null;
    applyLoadedCourse(loaded, { notify: true });
    setCourseSearchStatus(scope, `${loaded.name}: ${loaded.mapStatusLabel}.`);
  } catch (err) {
    courseFinderState[scope].loadingId = null;
    renderCourseSearchResults(scope);
    setCourseSearchStatus(scope, err?.message || "Could not load course layout. Please try again.", {
      isError: true
    });
  }
}

function handleSelectSavedCourse(courseId) {
  const cached = getCachedCourseById(courseId);
  if (!cached) return;
  applyLoadedCourse(cached, { notify: true });
}

function renderGpsHud(metrics) {
  const sourcePill = document.getElementById("gps-source-pill");
  if (metrics.source === "live") {
    sourcePill.textContent = "LIVE GPS";
    sourcePill.classList.add("is-live");
  } else {
    sourcePill.textContent = "DEMO TEE (DESK TEST)";
    sourcePill.classList.remove("is-live");
  }

  const course = getActiveCourse();
  const courseNameEl = document.getElementById("gps-active-course-name");
  const courseBadgeEl = document.getElementById("gps-active-course-badge");
  const holeLabelEl = document.getElementById("gps-hole-label");
  if (courseNameEl) courseNameEl.textContent = course.name;
  if (courseBadgeEl) {
    courseBadgeEl.classList.remove("is-mapped", "is-tap-mode");
    if (course.source === "osm") {
      if (course.osmMappedHoles > 0) {
        courseBadgeEl.textContent = `${course.osmMappedHoles} Greens Mapped`;
        courseBadgeEl.classList.add("is-mapped");
      } else {
        courseBadgeEl.textContent = "Satellite Tap-to-Pin Mode";
        courseBadgeEl.classList.add("is-tap-mode");
      }
    } else if (course.id === "custom") {
      courseBadgeEl.textContent = "Custom Course";
    } else {
      courseBadgeEl.textContent = "Spokane Preset";
    }
  }
  if (holeLabelEl) {
    const par = state.pars[state.activeHole - 1] || 4;
    holeLabelEl.textContent = `Hole ${state.activeHole} | Par ${par}`;
  }

  const frontLabel = document.getElementById("gps-front-label");
  const centerLabel = document.getElementById("gps-center-label");
  const backLabel = document.getElementById("gps-back-label");
  if (frontLabel) frontLabel.textContent = metrics.exactGreen ? "FRONT" : "EST. FRONT";
  if (centerLabel) centerLabel.textContent = metrics.exactGreen ? "CENTER" : "TO PIN";
  if (backLabel) backLabel.textContent = metrics.exactGreen ? "BACK" : "EST. BACK";

  document.getElementById("gps-front").textContent = metrics.front;
  document.getElementById("gps-center").textContent = metrics.center;
  document.getElementById("gps-back").textContent = metrics.back;
  document.getElementById("gps-status-line").textContent = metrics.statusMessage;

  document.querySelectorAll("[data-unit-label]").forEach((el) => {
    el.textContent = metrics.unitLabel;
  });

  document.querySelectorAll("[data-layer]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.layer === metrics.layer);
  });
  document.querySelectorAll("[data-unit]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.unit === metrics.unit);
  });

  const layupBar = document.getElementById("gps-layup-bar");
  if (metrics.hasLayup) {
    layupBar.classList.remove("hidden");
    document.getElementById("gps-to-layup").textContent = metrics.toLayup;
    document.getElementById("gps-layup-pin").textContent = metrics.layupToPin;
  } else {
    layupBar.classList.add("hidden");
  }

  const driveBar = document.getElementById("gps-drive-bar");
  if (metrics.driveActive) {
    driveBar.classList.remove("hidden");
    document.getElementById("gps-drive-dist").textContent = metrics.driveDistance;
  } else {
    driveBar.classList.add("hidden");
  }
}

// VIEW 3: LEADERBOARD & 19TH HOLE
function renderBoardView() {
  renderTopBar();
  const courseLabel = resolveOutingCourseName(state);
  const capLabel = CAP_RULES[state.capRule]?.shortLabel || "Double Par";

  document.getElementById("board-outing-title").textContent = state.outingName;
  document.getElementById("board-meta-line").textContent = `${courseLabel} | ${state.holesCount} Holes | Cap: ${capLabel}`;
  document.getElementById("board-format-badge").textContent = FORMAT_LABELS[state.format] || "Party Scramble";

  const { rows, skins } = computeLeaderboard(state);

  const tbody = document.getElementById("leaderboard-tbody");
  tbody.innerHTML = rows
    .map((r) => {
      const toParCls =
        r.toPar === null ? "score-even" : r.toPar < 0 ? "score-under" : r.toPar > 0 ? "score-over" : "score-even";
      return `
        <tr>
          <td><strong>${escapeHtml(r.rank)}</strong></td>
          <td>
            <strong>${escapeHtml(r.name)}</strong>
            ${r.members ? `<div class="team-members">${escapeHtml(r.members)}</div>` : ""}
          </td>
          <td class="num">${r.holesPlayed || "-"}</td>
          <td class="num">${r.holesPlayed ? r.gross : "-"}</td>
          <td class="num ${toParCls}">${formatToPar(r.toPar)}</td>
          <td class="num">${state.sideGames.skins ? r.skins : "-"}</td>
        </tr>
      `;
    })
    .join("");

  // Side games & honors summary
  const carryLabel = document.getElementById("board-skins-carry");
  carryLabel.textContent = state.sideGames.skins
    ? skins.carryPool > 0
      ? `${skins.carryPool} Skin${skins.carryPool === 1 ? "" : "s"} Carrying Over`
      : "Skins Active"
    : "Skins Off";

  const honorsSummary = document.getElementById("board-honors-summary");
  const honorItems = [];

  Object.entries(state.honors.ctp || {}).forEach(([h, entry]) => {
    if (entry && entry.teamId) {
      const team = state.teams.find((t) => t.id === entry.teamId);
      if (team) {
        honorItems.push(
          `<div class="honors-recap-item"><span><strong>Hole ${h} Closest to Pin</strong></span><span>${escapeHtml(team.name)}${entry.note ? ` (${escapeHtml(entry.note)})` : ""}</span></div>`
        );
      }
    }
  });

  Object.entries(state.honors.longDrive || {}).forEach(([h, entry]) => {
    if (entry && entry.teamId) {
      const team = state.teams.find((t) => t.id === entry.teamId);
      if (team) {
        honorItems.push(
          `<div class="honors-recap-item"><span><strong>Hole ${h} Longest Drive</strong></span><span>${escapeHtml(team.name)}${entry.note ? ` (${escapeHtml(entry.note)})` : ""}</span></div>`
        );
      }
    }
  });

  if (honorItems.length === 0) {
    honorsSummary.innerHTML = `<p class="muted-copy">No Closest to the Pin or Longest Drive honors recorded yet. Log them right on each hole scorecard.</p>`;
  } else {
    honorsSummary.innerHTML = honorItems.join("");
  }

  // Full 19th-Hole hole-by-hole table
  const table = document.getElementById("full-scorecard-table");
  const holesArr = Array.from({ length: state.holesCount }, (_, i) => i + 1);
  const totalPar = holesArr.reduce((acc, h) => acc + (state.pars[h - 1] || 4), 0);

  let html = `<thead><tr><th class="sticky-col">Hole</th>`;
  holesArr.forEach((h) => {
    html += `<th>${h}</th>`;
  });
  html += `<th>TOT</th></tr></thead><tbody>`;

  html += `<tr class="par-row"><td class="sticky-col">Par</td>`;
  holesArr.forEach((h) => {
    html += `<td>${state.pars[h - 1] || 4}</td>`;
  });
  html += `<td>${totalPar}</td></tr>`;

  state.teams.forEach((team) => {
    let total = 0;
    let played = 0;
    html += `<tr><td class="sticky-col">${escapeHtml(team.name)}</td>`;
    holesArr.forEach((h) => {
      const par = state.pars[h - 1] || 4;
      const ev = evaluateHoleScore(team.scores[h], par, state.capRule);
      if (!ev.entered) {
        html += `<td>-</td>`;
      } else {
        total += ev.effective;
        played += 1;
        const cls = ev.capped ? "cell-capped" : ev.effective < par ? "cell-under" : "";
        html += `<td class="${cls}" title="${ev.capped ? "Capped at stroke limit" : ""}">${ev.effective}</td>`;
      }
    });
    html += `<td><strong>${played ? total : "-"}</strong></td></tr>`;
  });

  html += `</tbody>`;
  table.innerHTML = html;
}

// VIEW 4: OUTING SETUP & 1ST-TEE QR
function buildShareUrl(includeScores) {
  const encoded = encodeOutingSharePayload(state, includeScores);
  const base = `${window.location.origin}${window.location.pathname}`;
  const safeBase = base.startsWith("http") ? base : "https://strokelimitgolf.com/";
  return `${safeBase}?join=${encoded}`;
}

function renderQrCode() {
  const includeScores = document.getElementById("chk-qr-include-scores").checked;
  const container = document.getElementById("qr-svg-container");
  const meta = document.getElementById("qr-meta-caption");
  try {
    const shareUrl = buildShareUrl(includeScores);
    const rendered = renderQrSvg(shareUrl, { darkColor: "#0B3D2E", lightColor: "#FFFFFF" });
    container.innerHTML = rendered.svg;
    meta.textContent = `QR Version ${rendered.version} (${shareUrl.length} chars) | ${includeScores ? "Setup + Scores" : "1st-Tee Setup"}`;
  } catch {
    // Fallback to setup-only if scores payload exceeds QR Version 14
    const fallbackUrl = buildShareUrl(false);
    const rendered = renderQrSvg(fallbackUrl, { darkColor: "#0B3D2E", lightColor: "#FFFFFF" });
    container.innerHTML = rendered.svg;
    meta.textContent = "Large score payload: showing 1st-Tee Setup QR. Use Copy Join Link for full score sync.";
  }
}

function renderOutingView() {
  renderTopBar();

  document.getElementById("input-outing-name").value = state.outingName;

  const courseSelect = document.getElementById("select-course");
  const presetOptions = COURSES.filter((c) => c.id !== "custom").map(
    (c) => `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(c.city)})</option>`
  );
  const cachedCourses = getCachedCourses();
  const dynamicCourses = [...cachedCourses];
  if (
    state.customCourse &&
    state.customCourse.id &&
    !dynamicCourses.some((c) => c.id === state.customCourse.id)
  ) {
    dynamicCourses.unshift(state.customCourse);
  }
  const dynamicOptions = dynamicCourses.map((c) => {
    const tag = c.osmMappedHoles > 0 ? `${c.osmMappedHoles} Greens Mapped` : "Satellite Mode";
    return `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${tag})</option>`;
  });
  const customPreset = COURSES.find((c) => c.id === "custom");
  const customOption = customPreset
    ? `<option value="${customPreset.id}">${escapeHtml(customPreset.name)} (${escapeHtml(customPreset.city)})</option>`
    : "";
  courseSelect.innerHTML = [...presetOptions, ...dynamicOptions, customOption].join("");
  courseSelect.value = state.courseId;

  const customWrap = document.getElementById("custom-course-name-wrap");
  customWrap.classList.toggle("hidden", state.courseId !== "custom");
  document.getElementById("input-custom-course").value = state.customCourseName || "";
  renderSavedCourseChips();

  document.getElementById("select-holes-count").value = String(state.holesCount);

  const startSelect = document.getElementById("select-starting-hole");
  startSelect.innerHTML = Array.from({ length: state.holesCount }, (_, i) => {
    const h = i + 1;
    return `<option value="${h}">Hole ${h}${h === 1 ? " (Standard)" : " (Shotgun)"}</option>`;
  }).join("");
  startSelect.value = String(Math.min(state.startingHole, state.holesCount));

  document.getElementById("select-format").value = state.format;
  document.getElementById("select-cap-rule").value = state.capRule;
  document.getElementById("cap-rule-help").textContent = CAP_RULES[state.capRule]?.description || "";

  document.getElementById("chk-sg-skins").checked = Boolean(state.sideGames.skins);
  document.getElementById("chk-sg-carry").checked = Boolean(state.sideGames.skinsCarryOver);
  document.getElementById("chk-sg-carry").disabled = !state.sideGames.skins;
  document.getElementById("chk-sg-ctp").checked = Boolean(state.sideGames.ctp);
  document.getElementById("chk-sg-ld").checked = Boolean(state.sideGames.longDrive);

  const teamsList = document.getElementById("teams-editor-list");
  teamsList.innerHTML = state.teams
    .map(
      (team, idx) => `
      <div class="team-edit-row" data-team-row="${team.id}">
        <div class="team-edit-fields">
          <input type="text" data-edit-team-name="${team.id}" maxlength="32" value="${escapeHtml(team.name)}" placeholder="Team / Player ${idx + 1}" />
          <input type="text" data-edit-team-members="${team.id}" maxlength="40" value="${escapeHtml(team.members || "")}" placeholder="Golfers (e.g. Matt / Mike)" />
        </div>
        ${state.teams.length > 1 ? `<button type="button" class="btn-remove-team" data-remove-team="${team.id}" aria-label="Remove ${escapeHtml(team.name)}">&times;</button>` : ""}
      </div>
    `
    )
    .join("");

  renderQrCode();
  updatePwaInstallUi();
}

function isStandaloneMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function updatePwaInstallUi() {
  const btn = document.getElementById("btn-install-pwa");
  const badge = document.getElementById("pwa-install-badge");
  const copy = document.getElementById("pwa-install-copy");
  if (!btn || !badge || !copy) return;

  if (isStandaloneMode()) {
    badge.textContent = "Installed";
    copy.textContent = "Stroke Limit Golf is installed on your home screen with offline scorecard support ready for Hole 14.";
    btn.textContent = "Installed on Home Screen";
    btn.disabled = true;
  } else {
    badge.textContent = deferredInstallPrompt ? "1-Tap Install" : "Zero App Store";
    copy.textContent = "Add Stroke Limit Golf to your home screen for one-tap full-screen scoring and offline scorecard backup when signal drops on Hole 14.";
    btn.textContent = "Install on Home Screen";
    btn.disabled = false;
  }
}

function openIosInstallModal() {
  document.getElementById("ios-install-modal").classList.remove("hidden");
}

function closeIosInstallModal() {
  document.getElementById("ios-install-modal").classList.add("hidden");
}

function getVoucherData() {
  const toVal = (document.getElementById("input-voucher-to")?.value || "").trim() || "Favorite Golfer";
  const fromVal = (document.getElementById("input-voucher-from")?.value || "").trim() || "Your Golf Crew";
  const noteVal =
    (document.getElementById("input-voucher-note")?.value || "").trim() ||
    "Unlimited 2027 rounds and fast pace of play. Merry Christmas!";
  const isSeason = state.passUnlocked && state.passTier === "season";
  return {
    to: toVal,
    from: fromVal,
    note: noteVal,
    isSeason,
    unlockLabel: isSeason ? "PASS STATUS" : "UNLOCK CODE",
    unlockCopy: isSeason
      ? "Season Pass Active on This Device - Redeem via your confirmation email or receipt link at strokelimit.com"
      : "Enter the code from your confirmation email or scan your receipt link at strokelimit.com"
  };
}

function renderVoucherPreview() {
  const data = getVoucherData();
  const toEl = document.getElementById("voucher-preview-to");
  const fromEl = document.getElementById("voucher-preview-from");
  const noteEl = document.getElementById("voucher-preview-note");
  const unlockLabelEl = document.getElementById("voucher-preview-unlock-label");
  const unlockCopyEl = document.getElementById("voucher-preview-unlock-copy");
  const buyBtn = document.getElementById("btn-voucher-buy-pass");

  if (toEl) toEl.textContent = data.to;
  if (fromEl) fromEl.textContent = data.from;
  if (noteEl) noteEl.textContent = `"${data.note}"`;
  if (unlockLabelEl) unlockLabelEl.textContent = data.unlockLabel;
  if (unlockCopyEl) unlockCopyEl.textContent = data.unlockCopy;
  if (buyBtn) buyBtn.href = CHECKOUT_SEASON_URL;
}

function wrapCanvasText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  words.forEach((word) => {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  });
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function exportVoucherPng() {
  const data = getVoucherData();
  const width = 1200;
  const height = 760;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Clubhouse Emerald background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0B3D2E");
  grad.addColorStop(1, "#072A1F");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Outer & inner Championship Gold certificate border
  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 26);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#C89B2B";
  ctx.stroke();

  drawRoundedRect(ctx, 44, 44, width - 88, height - 88, 18);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(242, 210, 123, 0.45)";
  ctx.stroke();

  // Top eyebrow + rate pill
  ctx.fillStyle = "#F2D27B";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("CHRISTMAS FOUNDING GOLFER GIFT VOUCHER", 82, 106);

  drawRoundedRect(ctx, 770, 74, 348, 46, 23);
  ctx.fillStyle = "#C89B2B";
  ctx.fill();
  ctx.fillStyle = "#141A17";
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("$39/yr Founding Rate (Reg. $49/yr)", 794, 104);

  // Title & subheading
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 58px system-ui, -apple-system, sans-serif";
  ctx.fillText("Stroke Limit Golf", 82, 184);

  ctx.fillStyle = "#CFE6DA";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("2027 Season Pass  |  Unlimited Rounds + 15% Off Pro Shop", 82, 228);

  // Gold divider
  ctx.fillStyle = "#C89B2B";
  ctx.fillRect(82, 252, width - 164, 3);

  // Presented To & Gift From boxes
  const boxY = 282;
  const boxW = 496;
  const boxH = 112;
  [
    { x: 82, label: "PRESENTED TO", val: data.to },
    { x: 622, label: "GIFT FROM", val: data.from }
  ].forEach((item) => {
    drawRoundedRect(ctx, item.x, boxY, boxW, boxH, 14);
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(200, 155, 43, 0.55)";
    ctx.stroke();

    ctx.fillStyle = "#F2D27B";
    ctx.font = "800 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(item.label, item.x + 24, boxY + 38);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 32px system-ui, -apple-system, sans-serif";
    ctx.fillText(item.val.slice(0, 26), item.x + 24, boxY + 84);
  });

  // Personal note bar
  drawRoundedRect(ctx, 82, 420, width - 164, 104, 12);
  ctx.fillStyle = "rgba(247, 245, 239, 0.11)";
  ctx.fill();
  ctx.fillStyle = "#C89B2B";
  ctx.fillRect(82, 420, 8, 104);

  ctx.fillStyle = "#F7F5EF";
  ctx.font = "italic 600 24px system-ui, -apple-system, sans-serif";
  const noteLines = wrapCanvasText(ctx, `"${data.note}"`, width - 220).slice(0, 2);
  noteLines.forEach((line, idx) => {
    ctx.fillText(line, 112, 464 + idx * 34);
  });

  // Unlock / status box (Warm Sand)
  drawRoundedRect(ctx, 82, 548, width - 164, 108, 14);
  ctx.fillStyle = "#F7F5EF";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#C89B2B";
  ctx.stroke();

  ctx.fillStyle = "#0B3D2E";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(data.unlockLabel, 108, 584);

  ctx.fillStyle = "#141A17";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  const unlockLines = wrapCanvasText(ctx, data.unlockCopy, width - 220).slice(0, 2);
  unlockLines.forEach((line, idx) => {
    ctx.fillText(line, 108, 616 + idx * 28);
  });

  // Footer
  ctx.fillStyle = "#B7D4C5";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("strokelimit.com", 82, 696);
  ctx.fillText("Zero-Download Golf GPS & QR Scorecard", 706, 696);

  return canvas.toDataURL("image/png");
}

// VIEW 5: PRO SHOP (COMING SOON)
function renderShopView() {
  renderTopBar();
  renderVoucherPreview();
  const isSeason = state.passUnlocked && state.passTier === "season";
  const perkEl = document.getElementById("proshop-member-perk");
  const viewPassBtn = document.getElementById("btn-shop-view-pass");

  if (isSeason) {
    perkEl.textContent = "Season Pass Active: Your 15% Pro Shop Discount Is Ready";
    perkEl.classList.add("is-active");
    viewPassBtn.classList.add("hidden");
  } else {
    perkEl.textContent = "Season Pass Perk: 15% Off Every Apparel Drop";
    perkEl.classList.remove("is-active");
    viewPassBtn.classList.remove("hidden");
  }

  const saved = loadProShopWaitlist();
  const form = document.getElementById("proshop-waitlist-form");
  const feedback = document.getElementById("proshop-waitlist-feedback");
  const confirmed = document.getElementById("proshop-waitlist-confirmed");
  const emailNote = document.getElementById("proshop-confirmed-email");

  feedback.textContent = "";
  if (saved && saved.email) {
    form.classList.add("hidden");
    confirmed.classList.remove("hidden");
    emailNote.textContent = `Registered email: ${saved.email}`;
  } else {
    form.classList.remove("hidden");
    confirmed.classList.add("hidden");
  }
}

// PASS MODAL
function openPassModal() {
  const modal = document.getElementById("pass-modal");
  modal.classList.remove("hidden");
  document.getElementById("code-feedback").textContent = "";
  document.getElementById("code-feedback").classList.remove("is-ok");
  document.getElementById("input-unlock-code").value = "";

  document.getElementById("btn-checkout-outing").href = CHECKOUT_OUTING_URL;
  document.getElementById("btn-checkout-season").href = CHECKOUT_SEASON_URL;
  document.getElementById("btn-upgrade-season-link").href = CHECKOUT_SEASON_URL;

  const isSeason = state.passUnlocked && state.passTier === "season";
  document.getElementById("pass-unlocked-title").textContent = isSeason
    ? "Season Pass Active"
    : "Single Outing Pass Active";
  document.getElementById("pass-unlocked-desc").textContent = isSeason
    ? "Unlimited rounds, all 18 holes, QR joins, 19th-Hole PNG exports, and 15% off Stroke Limit Pro Shop drops are active on this device."
    : "All 18 holes, QR joins, and 19th-Hole PNG exports are unlocked for this outing on this device and any phone joining your QR link.";
  document.getElementById("pass-upgrade-season-wrap").classList.toggle("hidden", !state.passUnlocked || isSeason);

  document.getElementById("pass-unlocked-box").classList.toggle("hidden", !state.passUnlocked);
  document.getElementById("pass-checkout-box").classList.toggle("hidden", state.passUnlocked);
}

function closePassModal() {
  document.getElementById("pass-modal").classList.add("hidden");
}

function openParModal() {
  const hole = state.activeHole;
  const par = state.pars[hole - 1] || 4;
  document.getElementById("par-modal-hole").textContent = String(hole);
  document.querySelectorAll("[data-set-par]").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.setPar) === par);
  });
  document.getElementById("par-modal").classList.remove("hidden");
}

function closeParModal() {
  document.getElementById("par-modal").classList.add("hidden");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function bindEvents() {
  // Bottom nav tabs
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.nav));
  });

  // Topbar quick actions & brand home toggle
  document.getElementById("btn-brand-home").addEventListener("click", () => switchView("home"));
  document.getElementById("btn-open-qr").addEventListener("click", () => switchView("outing"));
  document.getElementById("btn-pass-pill").addEventListener("click", openPassModal);

  // Clubhouse Homepage actions
  document.getElementById("btn-home-open-score").addEventListener("click", () => switchView("score"));
  document.getElementById("btn-home-open-pass").addEventListener("click", openPassModal);
  document.getElementById("btn-home-gift-voucher").addEventListener("click", jumpToGiftVoucher);
  document.getElementById("btn-home-try-free").addEventListener("click", () => switchView("score"));
  document.getElementById("btn-home-proshop-teaser").addEventListener("click", () => switchView("shop"));
  document.getElementById("btn-home-voucher-teaser").addEventListener("click", jumpToGiftVoucher);

  // Hole navigation (auto-advances GPS green pin when switching active holes)
  document.getElementById("btn-prev-hole").addEventListener("click", () => {
    const next = state.activeHole > 1 ? state.activeHole - 1 : state.holesCount;
    setActiveHole(next, true);
  });
  document.getElementById("btn-next-hole").addEventListener("click", () => {
    const next = state.activeHole < state.holesCount ? state.activeHole + 1 : 1;
    setActiveHole(next, true);
  });

  document.getElementById("hole-selector-strip").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-hole]");
    if (!btn) return;
    setActiveHole(Number(btn.dataset.selectHole), true);
  });

  // Lock card actions
  document.getElementById("btn-unlock-from-hole").addEventListener("click", openPassModal);
  document.getElementById("btn-back-to-hole-1").addEventListener("click", () => {
    setActiveHole(1, true);
  });

  // Scorecard score clicks (event delegation)
  document.getElementById("team-score-list").addEventListener("click", (e) => {
    const stepBtn = e.target.closest("[data-step-team]");
    if (stepBtn) {
      stepTeamScore(stepBtn.dataset.stepTeam, Number(stepBtn.dataset.delta));
      return;
    }
    const parBtn = e.target.closest("[data-quick-par]");
    if (parBtn) {
      setQuickPar(parBtn.dataset.quickPar);
    }
  });

  // Hole honors inputs
  document.getElementById("hole-honors-grid").addEventListener("change", (e) => {
    const sel = e.target.closest("[data-honor-type]");
    if (!sel) return;
    const type = sel.dataset.honorType;
    const hole = state.activeHole;
    const existing = state.honors[type][hole] || { teamId: "", note: "" };
    state.honors[type][hole] = { ...existing, teamId: sel.value };
    saveState();
  });

  document.getElementById("hole-honors-grid").addEventListener("input", (e) => {
    const inp = e.target.closest("[data-honor-note]");
    if (!inp) return;
    const type = inp.dataset.honorNote;
    const hole = state.activeHole;
    const existing = state.honors[type][hole] || { teamId: "", note: "" };
    state.honors[type][hole] = { ...existing, note: inp.value.trim() };
    saveState();
  });

  document.getElementById("btn-jump-gps").addEventListener("click", () => switchView("gps"));
  document.getElementById("btn-edit-hole-par").addEventListener("click", openParModal);

  // Par modal
  document.getElementById("btn-close-par-modal").addEventListener("click", closeParModal);
  document.querySelectorAll("[data-set-par]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const newPar = Number(btn.dataset.setPar);
      state.pars[state.activeHole - 1] = newPar;
      saveState();
      closeParModal();
      renderScoreView();
      if (rangefinder) renderGpsHud(rangefinder.getMetrics());
      showToast(`Hole ${state.activeHole} set to Par ${newPar}.`);
    });
  });

  // GPS controls
  document.querySelectorAll("[data-layer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ensureRangefinder();
      rangefinder.setTileLayer(btn.dataset.layer);
    });
  });

  document.querySelectorAll("[data-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.unit = btn.dataset.unit;
      saveState();
      ensureRangefinder();
      rangefinder.setUnit(state.unit);
    });
  });

  // GPS hole stepper (synced with Scorecard active hole & OSM green pin)
  document.getElementById("btn-gps-prev-hole").addEventListener("click", () => {
    ensureRangefinder();
    const next = state.activeHole > 1 ? state.activeHole - 1 : state.holesCount;
    setActiveHole(next, true);
  });

  document.getElementById("btn-gps-next-hole").addEventListener("click", () => {
    ensureRangefinder();
    const next = state.activeHole < state.holesCount ? state.activeHole + 1 : 1;
    setActiveHole(next, true);
  });

  document.getElementById("btn-locate-me").addEventListener("click", () => {
    ensureRangefinder();
    rangefinder.startLiveGps();
  });

  document.getElementById("btn-demo-tee").addEventListener("click", () => {
    ensureRangefinder();
    rangefinder.loadCourse(getActiveCourse(), state.activeHole, true);
  });

  // Worldwide Course Finder controls (both GPS tab and Outing tab)
  ["gps", "outing"].forEach((scope) => {
    const searchBtn = document.getElementById(`btn-${scope}-course-search`);
    const nearbyBtn = document.getElementById(`btn-${scope}-course-nearby`);
    const input = document.getElementById(`${scope}-course-search-input`);
    const resultsEl = document.getElementById(`${scope}-course-search-results`);
    const savedEl = document.getElementById(`${scope}-saved-courses-chips`);

    if (searchBtn) {
      searchBtn.addEventListener("click", () => handleCourseSearch(scope));
    }
    if (nearbyBtn) {
      nearbyBtn.addEventListener("click", () => handleNearbyCourseSearch(scope));
    }
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleCourseSearch(scope);
        }
      });
    }
    if (resultsEl) {
      resultsEl.addEventListener("click", (e) => {
        const loadBtn = e.target.closest("[data-load-course-idx]");
        if (!loadBtn) return;
        const idx = Number(loadBtn.dataset.loadCourseIdx);
        handleLoadSearchedCourse(scope, idx);
      });
    }
    if (savedEl) {
      savedEl.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-saved-course]");
        if (!chip) return;
        handleSelectSavedCourse(chip.dataset.savedCourse);
      });
    }
  });

  document.getElementById("btn-layup-mode").addEventListener("click", () => {
    ensureRangefinder();
    rangefinder.setTapMode("layup");
  });

  document.getElementById("btn-clear-layup").addEventListener("click", () => {
    if (rangefinder) rangefinder.clearLayup(true);
  });

  document.getElementById("btn-measure-drive").addEventListener("click", () => {
    ensureRangefinder();
    const m = rangefinder.getMetrics();
    if (m.driveActive && m.source === "live") {
      rangefinder.measureCurrentDrive();
    } else {
      rangefinder.markDriveTee();
    }
  });

  document.getElementById("btn-reset-drive").addEventListener("click", () => {
    if (rangefinder) rangefinder.clearDrive(true);
  });

  document.getElementById("btn-log-drive").addEventListener("click", () => {
    if (!rangefinder) return;
    const metrics = rangefinder.getMetrics();
    if (!metrics.driveActive || metrics.driveDistance === "--") return;
    const hole = state.activeHole;
    const distText = `${metrics.driveDistance} ${metrics.unitLabel}`;
    const existing = state.honors.longDrive[hole] || { teamId: state.teams[0]?.id || "", note: "" };
    state.honors.longDrive[hole] = {
      teamId: existing.teamId || state.teams[0]?.id || "",
      note: distText
    };
    saveState();
    showToast(`Logged ${distText} to Hole ${hole} Longest Drive.`);
  });

  document.getElementById("gps-course-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-gps-course]");
    if (!chip) return;
    const courseId = chip.dataset.gpsCourse;
    state.courseId = courseId;
    state.customCourse = null;
    state.customCourseName = "";
    const course = getCourseById(courseId);
    state.pars = course.holes.map((h) => h.par);
    saveState();
    ensureRangefinder();
    rangefinder.loadCourse(course, state.activeHole, true);
    renderGpsCourseChips();
    renderSavedCourseChips();
    showToast(`Loaded ${course.name} Demo Tee.`);
  });

  // Leaderboard & 19th-Hole Export
  document.getElementById("btn-copy-recap").addEventListener("click", async () => {
    const text = buildTextSummary(state);
    try {
      await navigator.clipboard.writeText(text);
      showToast("19th-Hole scorecard recap copied.");
    } catch {
      window.prompt("Copy your 19th-Hole recap:", text);
    }
  });

  document.getElementById("btn-print-card").addEventListener("click", () => {
    window.print();
  });

  document.getElementById("btn-download-png").addEventListener("click", () => {
    if (!state.passUnlocked) {
      openPassModal();
      showToast("Unlock the $9.99 Outing Pass or $39/yr Season Pass to export the 19th-Hole PNG card.");
      return;
    }
    const dataUrl = exportScorecardPng(state);
    const link = document.createElement("a");
    const slug = (state.outingName || "stroke-limit-golf").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    link.download = `${slug}-scorecard.png`;
    link.href = dataUrl;
    link.click();
    showToast("19th-Hole scorecard PNG saved.");
  });

  // Outing Setup & QR
  document.getElementById("chk-qr-include-scores").addEventListener("change", renderQrCode);

  document.getElementById("btn-copy-join-link").addEventListener("click", async () => {
    const includeScores = document.getElementById("chk-qr-include-scores").checked;
    const url = buildShareUrl(includeScores);
    try {
      await navigator.clipboard.writeText(url);
      showToast("Outing join link copied. Text it to your group.");
    } catch {
      window.prompt("Copy outing join link:", url);
    }
  });

  document.getElementById("btn-import-link").addEventListener("click", () => {
    const raw = window.prompt("Paste an outing join link or sync code from another cart:");
    if (!raw) return;
    try {
      let token = raw.trim();
      if (token.includes("join=")) {
        const parsedUrl = new URL(token);
        token = parsedUrl.searchParams.get("join") || "";
      }
      const imported = decodeOutingSharePayload(token);
      const keepPass = state.passUnlocked;
      const keepTier = state.passTier;
      state = imported;
      if (keepPass) {
        state.passUnlocked = true;
        state.passTier = keepTier === "season" ? "season" : (state.passTier || keepTier || "outing");
      }
      saveState();
      renderOutingView();
      showToast(`Synced "${state.outingName}" (${state.teams.length} groups).`);
    } catch {
      showToast("Could not read that sync link. Double-check the full link.");
    }
  });

  document.getElementById("input-outing-name").addEventListener("input", (e) => {
    state.outingName = e.target.value.trim() || "Saturday Morning Scramble";
    saveState();
    renderTopBar();
    renderQrCode();
  });

  document.getElementById("select-course").addEventListener("change", (e) => {
    const nextCourseId = e.target.value;
    const cached = getCachedCourseById(nextCourseId);
    if (cached) {
      applyLoadedCourse(cached, { notify: true });
      return;
    }
    if (state.customCourse && state.customCourse.id === nextCourseId) {
      applyLoadedCourse(state.customCourse, { notify: true });
      return;
    }
    state.courseId = nextCourseId;
    state.customCourse = null;
    if (nextCourseId !== "custom") {
      state.customCourseName = "";
    }
    const course = getCourseById(state.courseId);
    state.pars = course.holes.map((h) => h.par);
    saveState();
    if (rangefinder) rangefinder.loadCourse(course, state.activeHole, true);
    renderOutingView();
  });

  document.getElementById("input-custom-course").addEventListener("input", (e) => {
    state.customCourseName = e.target.value.trim();
    saveState();
    renderQrCode();
  });

  document.getElementById("select-holes-count").addEventListener("change", (e) => {
    state.holesCount = Number(e.target.value) === 9 ? 9 : 18;
    if (state.activeHole > state.holesCount) state.activeHole = 1;
    if (state.startingHole > state.holesCount) state.startingHole = 1;
    saveState();
    if (rangefinder) rangefinder.setHole(state.activeHole, true);
    renderOutingView();
  });

  document.getElementById("select-starting-hole").addEventListener("change", (e) => {
    state.startingHole = Number(e.target.value) || 1;
    state.activeHole = state.startingHole;
    saveState();
    if (rangefinder) rangefinder.setHole(state.activeHole, true);
    renderQrCode();
  });

  document.getElementById("select-format").addEventListener("change", (e) => {
    state.format = e.target.value;
    saveState();
    renderQrCode();
  });

  document.getElementById("select-cap-rule").addEventListener("change", (e) => {
    state.capRule = e.target.value;
    document.getElementById("cap-rule-help").textContent = CAP_RULES[state.capRule]?.description || "";
    saveState();
    renderQrCode();
  });

  document.getElementById("chk-sg-skins").addEventListener("change", (e) => {
    state.sideGames.skins = e.target.checked;
    document.getElementById("chk-sg-carry").disabled = !state.sideGames.skins;
    saveState();
    renderQrCode();
  });

  document.getElementById("chk-sg-carry").addEventListener("change", (e) => {
    state.sideGames.skinsCarryOver = e.target.checked;
    saveState();
    renderQrCode();
  });

  document.getElementById("chk-sg-ctp").addEventListener("change", (e) => {
    state.sideGames.ctp = e.target.checked;
    saveState();
    renderQrCode();
  });

  document.getElementById("chk-sg-ld").addEventListener("change", (e) => {
    state.sideGames.longDrive = e.target.checked;
    saveState();
    renderQrCode();
  });

  document.getElementById("btn-add-team").addEventListener("click", () => {
    if (state.teams.length >= 12) {
      showToast("Maximum 12 groups per outing.");
      return;
    }
    const nextNum = state.teams.length + 1;
    state.teams.push({
      id: `t${Date.now().toString(36)}`,
      name: `Group ${String.fromCharCode(64 + Math.min(26, nextNum))} (Cart ${nextNum})`,
      members: "",
      scores: {}
    });
    saveState();
    renderOutingView();
  });

  document.getElementById("teams-editor-list").addEventListener("input", (e) => {
    const nameInput = e.target.closest("[data-edit-team-name]");
    if (nameInput) {
      const team = state.teams.find((t) => t.id === nameInput.dataset.editTeamName);
      if (team) {
        team.name = nameInput.value;
        saveState();
        renderQrCode();
      }
      return;
    }
    const memInput = e.target.closest("[data-edit-team-members]");
    if (memInput) {
      const team = state.teams.find((t) => t.id === memInput.dataset.editTeamMembers);
      if (team) {
        team.members = memInput.value;
        saveState();
        renderQrCode();
      }
    }
  });

  document.getElementById("teams-editor-list").addEventListener("click", (e) => {
    const rmBtn = e.target.closest("[data-remove-team]");
    if (!rmBtn || state.teams.length <= 1) return;
    const id = rmBtn.dataset.removeTeam;
    state.teams = state.teams.filter((t) => t.id !== id);
    saveState();
    renderOutingView();
  });

  document.getElementById("btn-clear-scores").addEventListener("click", () => {
    if (!window.confirm("Clear all hole scores and honors while keeping your groups?")) return;
    state.teams.forEach((t) => {
      t.scores = {};
    });
    state.honors = { ctp: {}, longDrive: {} };
    state.activeHole = state.startingHole || 1;
    saveState();
    renderOutingView();
    showToast("Scores cleared. Ready for Hole 1.");
  });

  document.getElementById("btn-reset-outing").addEventListener("click", () => {
    if (!window.confirm("Reset the entire outing back to default teams and settings?")) return;
    const keepPass = state.passUnlocked;
    const keepTier = state.passTier;
    state = createDefaultOuting();
    state.passUnlocked = keepPass;
    state.passTier = keepTier;
    saveState();
    if (rangefinder) rangefinder.loadCourse(getActiveCourse(), state.activeHole, true);
    renderOutingView();
    showToast("Outing reset to fresh defaults.");
  });

  // Pro Shop waitlist, gift voucher & perk actions
  document.getElementById("btn-shop-view-pass").addEventListener("click", openPassModal);

  ["input-voucher-to", "input-voucher-from", "input-voucher-note"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", renderVoucherPreview);
  });

  document.getElementById("btn-download-voucher-png").addEventListener("click", () => {
    const dataUrl = exportVoucherPng();
    const link = document.createElement("a");
    const slug = (document.getElementById("input-voucher-to")?.value || "golfer")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "golfer";
    link.download = `stroke-limit-christmas-voucher-${slug}.png`;
    link.href = dataUrl;
    link.click();
    showToast("Christmas Golfer Gift Voucher PNG saved.");
  });

  document.getElementById("btn-print-voucher").addEventListener("click", () => {
    document.body.classList.add("printing-voucher");
    const cleanup = () => {
      document.body.classList.remove("printing-voucher");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  });

  document.getElementById("btn-modal-gift-voucher").addEventListener("click", () => {
    closePassModal();
    jumpToGiftVoucher();
  });

  // PWA Install on Home Screen
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updatePwaInstallUi();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    updatePwaInstallUi();
    showToast("Stroke Limit Golf added to your home screen.");
  });

  document.getElementById("btn-install-pwa").addEventListener("click", async () => {
    if (isStandaloneMode()) {
      showToast("Stroke Limit Golf is already installed on your home screen.");
      return;
    }
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          showToast("Installing Stroke Limit Golf to your home screen.");
        }
      } catch {
        // User dismissed or browser cancelled
      }
      deferredInstallPrompt = null;
      updatePwaInstallUi();
    } else {
      openIosInstallModal();
    }
  });

  document.getElementById("btn-close-ios-modal").addEventListener("click", closeIosInstallModal);
  document.getElementById("btn-ios-install-done").addEventListener("click", closeIosInstallModal);
  document.getElementById("ios-install-modal").addEventListener("click", (e) => {
    if (e.target.id === "ios-install-modal") closeIosInstallModal();
  });

  document.getElementById("proshop-waitlist-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const emailInput = document.getElementById("proshop-email-input");
    const submitBtn = document.getElementById("proshop-submit-btn");
    const feedback = document.getElementById("proshop-waitlist-feedback");
    const email = emailInput.value.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      feedback.textContent = "Enter a valid email address to claim your 15% early access code.";
      emailInput.focus();
      return;
    }

    feedback.textContent = "";
    submitBtn.disabled = true;

    const nowIso = new Date().toISOString();
    const activeTier = state.passUnlocked ? (state.passTier || "outing") : "free";
    const entry = {
      email,
      source: "stroke_limit_pro_shop_drop_1",
      tier: activeTier,
      passTier: activeTier,
      timestamp: nowIso,
      joinedAt: nowIso
    };

    if (PROSHOP_WEBHOOK_URL) {
      fetch(PROSHOP_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry)
      }).catch(() => {
        // Fallback no-cors post if strict browser CORS policy blocks preflight
        fetch(PROSHOP_WEBHOOK_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain" },
          body: JSON.stringify(entry)
        }).catch(() => {});
      });
    }

    saveProShopWaitlist(entry);
    submitBtn.disabled = false;
    emailInput.value = "";
    renderShopView();
    showToast("You are on the Drop #1 list. Watch your inbox for your 15% early access code.");
  });

  // Pass modal events
  document.getElementById("btn-close-pass-modal").addEventListener("click", closePassModal);
  document.getElementById("pass-modal").addEventListener("click", (e) => {
    if (e.target.id === "pass-modal") closePassModal();
  });
  document.getElementById("par-modal").addEventListener("click", (e) => {
    if (e.target.id === "par-modal") closeParModal();
  });

  document.getElementById("form-unlock-code").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("input-unlock-code");
    const feedback = document.getElementById("code-feedback");
    const normalized = input.value.trim().toUpperCase().replace(/\s+/g, "");
    const matchedTier = VALID_PASS_CODES[normalized];

    if (matchedTier) {
      applyPassUnlock(matchedTier);
      feedback.textContent =
        matchedTier === "season"
          ? "Season Pass unlocked. Unlimited rounds and 15% Pro Shop perks active."
          : "Single Outing Pass unlocked for your group.";
      feedback.classList.add("is-ok");
      renderTopBar();
      setTimeout(() => {
        closePassModal();
        if (activeView === "home") renderHomeView();
        if (activeView === "score") renderScoreView();
        if (activeView === "board") renderBoardView();
        if (activeView === "outing") renderOutingView();
        if (activeView === "shop") renderShopView();
      }, 650);
    } else {
      feedback.classList.remove("is-ok");
      feedback.textContent = "Code not recognized. Check your confirmation email or pick a pass above.";
    }
  });
}

// Register offline-first Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Ignore SW registration failures in restricted/file contexts
    });
  });
}

// Boot with smart auto-routing:
// - Cold visitors / SEO / Christmas shoppers -> Clubhouse Homepage ("home")
// - Returning mid-round golfers (1+ recorded score) or ?join= / ?pass= arrivals -> Scorecard ("score")
const urlFlags = handleIncomingUrlParams();
bindEvents();
const initialView =
  urlFlags.hadJoinParam || urlFlags.hadPassParam || hasRecordedScores(state)
    ? "score"
    : "home";
switchView(initialView, { scroll: false });
renderVoucherPreview();
updatePwaInstallUi();
