// Stroke Limit Golf - Main Application Controller
// Zero-download party scramble scorecard, stroke limit capper, first-tee QR share, and free GPS rangefinder.

import { COURSES, getCourseById } from "./courses.js";
import { encodeQrMatrix, renderQrSvg } from "./qr.js";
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
  normalizeHandicap,
  getHoleStrokeIndex,
  getStrokesReceived,
  computeLeaderboard,
  resolveOutingCourseName,
  encodeOutingSharePayload,
  decodeOutingSharePayload,
  buildTextSummary,
  exportScorecardPng
} from "./scorecard.js";
import {
  getDeviceId,
  generateRoomCode,
  isRoomCode,
  normalizeRoomCode,
  buildRoomJoinUrl,
  resolvePassType,
  getPassLifecycleBadge,
  canEditTeamScore,
  isFirebaseConfigured,
  saveRoom,
  fetchRoom,
  subscribeToRoom,
  createHostLobby,
  joinRoomAsGuest,
  updateGuestEmail,
  assignGuestCart,
  startHostRound,
  completeHostRound
} from "./live-sync.js";

// Live Stripe Payment Links (Gaines Capital LLC, automatic tax enabled)
// - Single Outing Pass ($9.99):             redirects to https://strokelimit.com/?pass=outing2026
// - Season Pass ($39/yr Founding Golfer):   redirects to https://strokelimit.com/?pass=season2026
//   (Note: current live Season Pass base URL is CHECKOUT_SEASON_URL below; planned GHL Affiliate Manager swap target once funnel step is built: https://join.strokelimit.com/season-pass)
const CHECKOUT_OUTING_URL = "https://buy.stripe.com/fZu7sL6aDdAN5v71zP6g80r";
const CHECKOUT_SEASON_URL = "https://buy.stripe.com/5kQ5kD1Un9kx5v792h6g80t";
const PROSHOP_WEBHOOK_URL = "https://websitesecretshopper.com/api/slg-proshop-waitlist";
const STORAGE_KEY = "stroke_limit_golf_state_v1";
const PROSHOP_WAITLIST_KEY = "stroke_limit_proshop_waitlist_v1";
const URL_PASS_TOKENS = {
  outing2026: "outing",
  group2026: "outing",
  season2026: "season",
  sully2026: "season",
  bombtech2026: "season",
  sub70: "season",
  takomo: "season",
  vicegolf: "season",
  snell: "season",
  haywood: "season",
  stix: "season",
  lazrus: "season",
  sunday: "season",
  pinsaces: "season",
  badbirdie: "season",
  caley: "season",
  birdicorn: "season",
  ghost: "season",
  seedgolf: "season",
  primo: "season"
};
const VALID_PASS_CODES = {
  GROUP2026: "outing",
  STROKELIMIT: "outing",
  SEASON2026: "season",
  SULLY2026: "season",
  BOMBTECH2026: "season",
  SUB70: "season",
  TAKOMO: "season",
  VICEGOLF: "season",
  SNELL: "season",
  HAYWOOD: "season",
  STIX: "season",
  LAZRUS: "season",
  SUNDAY: "season",
  PINSACES: "season",
  BADBIRDIE: "season",
  CALEY: "season",
  BIRDICORN: "season",
  GHOST: "season",
  SEEDGOLF: "season",
  PRIMO: "season"
};
const SPONSOR_PASS_KEYS = {
  sully2026: "bombtech",
  bombtech2026: "bombtech",
  sub70: "sub70",
  takomo: "takomo",
  vicegolf: "vicegolf",
  snell: "snell",
  haywood: "haywood",
  stix: "stix",
  lazrus: "lazrus",
  sunday: "sunday",
  pinsaces: "pinsaces",
  badbirdie: "badbirdie",
  caley: "caley",
  birdicorn: "birdicorn",
  ghost: "ghost",
  seedgolf: "seedgolf",
  primo: "primo"
};
const SPONSOR_CONFIGS = {
  bombtech: {
    name: "BombTech Golf",
    url: "https://www.bombtechgolf.com/",
    gearText: "Rough day with the irons? Maybe it's time for a new set of clubs. Check out BombTech Golf →",
    gearCta: "Check Out BombTech Golf →"
  },
  sub70: {
    name: "Sub 70 Golf",
    url: "https://www.golfsub70.com",
    gearText: "Rough day with the irons? Dial in tour-grade direct-to-player clubs without the markup. Check out Sub 70 Golf →",
    gearCta: "Check Out Sub 70 Golf →"
  },
  takomo: {
    name: "Takomo Golf",
    url: "https://takomogolf.com",
    gearText: "Ready to break 90 with cleaner iron strikes? Upgrade your bag without the retail markup. Check out Takomo Golf →",
    gearCta: "Check Out Takomo Golf →"
  },
  vicegolf: {
    name: "Vice Golf",
    url: "https://www.vicegolf.com",
    gearText: "Left a few balls in the woods today? Restock tour-grade golf balls and gear for your next round. Check out Vice Golf →",
    gearCta: "Check Out Vice Golf →"
  },
  snell: {
    name: "Snell Golf",
    url: "https://www.snellgolf.com",
    gearText: "Need a fresh sleeve for next weekend? Get honest tour performance without overpaying. Check out Snell Golf →",
    gearCta: "Check Out Snell Golf →"
  },
  haywood: {
    name: "Haywood Golf",
    url: "https://www.haywoodgolf.com",
    gearText: "Rough day with the irons? Step into clean, no-nonsense DTC clubs built for everyday players. Check out Haywood Golf →",
    gearCta: "Check Out Haywood Golf →"
  },
  stix: {
    name: "Stix Golf",
    url: "https://stix.golf",
    gearText: "Want a simpler, more forgiving setup for your next round? Explore modern complete club sets. Check out Stix Golf →",
    gearCta: "Check Out Stix Golf →"
  },
  lazrus: {
    name: "Lazrus Golf",
    url: "https://lazrusgolf.com",
    gearText: "Rough day with the wedges or irons? Upgrade to solid clubs without the country club ego. Check out Lazrus Golf →",
    gearCta: "Check Out Lazrus Golf →"
  },
  sunday: {
    name: "Sunday Golf",
    url: "https://www.sundaygolf.com",
    gearText: "Make your next weekend loop lighter and easier to carry. Check out bags and gear from Sunday Golf →",
    gearCta: "Check Out Sunday Golf →"
  },
  pinsaces: {
    name: "Pins & Aces",
    url: "https://pinsandaces.com",
    gearText: "Keep the good vibes rolling past the 18th green. Upgrade your headcovers, apparel, and accessories at Pins & Aces →",
    gearCta: "Check Out Pins & Aces →"
  },
  badbirdie: {
    name: "Bad Birdie",
    url: "https://badbirdiegolf.com",
    gearText: "Look sharp for next Saturday's tee time. Refresh your golf polo and apparel rotation at Bad Birdie →",
    gearCta: "Check Out Bad Birdie →"
  },
  caley: {
    name: "Caley Golf",
    url: "https://caleygolf.com",
    gearText: "Looking for more forgiveness on approach shots? Discover clean, direct-to-player irons. Check out Caley Golf →",
    gearCta: "Check Out Caley Golf →"
  },
  birdicorn: {
    name: "Birdicorn",
    url: "https://birdicorn.com",
    gearText: "Fix pitch marks and upgrade your pocket gear before the next outing. Check out Birdicorn →",
    gearCta: "Check Out Birdicorn →"
  },
  ghost: {
    name: "Ghost Golf",
    url: "https://ghostgolf.com",
    gearText: "Upgrade your bag setup with magnetic towels and ANYDAY bags built for weekend foursomes. Check out Ghost Golf →",
    gearCta: "Check Out Ghost Golf →"
  },
  seedgolf: {
    name: "Seed Golf",
    url: "https://seedgolf.com",
    gearText: "Never show up to the first tee short on golf balls. Explore direct-to-player ball subscriptions at Seed Golf →",
    gearCta: "Check Out Seed Golf →"
  },
  primo: {
    name: "Primo Golf",
    url: "https://primogolfapparel.com",
    gearText: "Comfort and style from the first tee to the 19th hole. Check out joggers and polos from Primo Golf →",
    gearCta: "Check Out Primo Golf →"
  }
};
const TOURNAMENT_CODES = {
  CHARITY2026: "Charity Scramble Guest Pass",
  SCRAMBLE2026: "Tournament Guest Pass",
  SPOKANE2026: "Spokane League Guest Pass",
  FIRSTTEE26: "First-Tee Guest Pass",
  SCOTTSDALEOPEN: "Scottsdale Chamber Open Guest Pass",
  SUNRISEROTARY: "Scottsdale Sunrise Rotary Guest Pass",
  FRESHSTARTAZ: "Fresh Start Charity Classic Guest Pass",
  DESERTSHOOTOUT: "Desert Shootout Guest Pass",
  NAPLESSCRAMBLE: "Estero Charity Scramble Guest Pass",
  SWFLCLASSIC: "SWFL Golf Classic Guest Pass",
  PURPLEPLAYAS: "Purple Playas Charity Guest Pass",
  PAGSCLASSIC: "Pags Family Golf Classic Guest Pass",
  AUSTINROTARY: "Austin-Southwest Rotary Guest Pass",
  STRIDESDFW: "STRIDES Annual Golf Guest Pass",
  CHAMPIONSROTARY: "Champions Rotary Golf Guest Pass",
  METRORELIEF: "Metro Relief Golf Classic Guest Pass",
  PLACENTIAROTARY: "Placentia Rotary Golf Guest Pass",
  SCDFCLASSIC: "SCDF Charity Golf Classic Guest Pass",
  ELEVATESD: "Elevate Charities Golf Guest Pass",
  TOWNELAKEGA: "Towne Lake Rotary Golf Guest Pass",
  CHATEAUELAN: "Chateau Elan Military Support Guest Pass",
  DUNWOODYROTARY: "Dunwoody Rotary Golf Guest Pass",
  FISHERHOUSESC: "Fisher House Golf Classic Guest Pass",
  KIDSCHANCESC: "Kids' Chance SC Golf Guest Pass",
  MYRTLEBEACH27: "Family Golf Week Guest Pass",
  DOWNRIVER27: "Downriver Men's Club Guest Pass",
  COTTONCLASSIC: "Cotton Classic Charity Guest Pass",
  MAXEYOPEN: "The Maxey Open Guest Pass",
  CDACHAMBER: "CdA Leadership Classic Guest Pass"
};

let state = loadState();
let rangefinder = null;
let toastTimer = null;
let activeView = "home";
let deferredInstallPrompt = null;
let liveRoom = null;
let liveRoomUnsub = null;
let pendingGuestRoomCode = null;
let roundClockInterval = null;
const PACE_MINUTES_PER_HOLE = 240 / 18; // 13.33 min/hole = 4h 00m 18-hole pace
const currentDeviceId = getDeviceId();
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

function formatTournamentNameFromSlug(slug) {
  const cleaned = String(slug || "")
    .replace(/^TOURN[-_]?/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!cleaned) return "Tournament Guest Pass";
  return cleaned
    .split(/\s+/)
    .map((w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}

function resolveTournamentPass(rawCode, rawEventName = "") {
  const codeNorm = String(rawCode || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  const eventClean = String(rawEventName || "").trim().slice(0, 44);
  const eventCodeNorm = eventClean.toUpperCase().replace(/[^A-Z0-9-]/g, "");

  if (codeNorm && TOURNAMENT_CODES[codeNorm]) {
    const label = eventClean && eventCodeNorm !== codeNorm ? `${eventClean} Guest Pass` : TOURNAMENT_CODES[codeNorm];
    return {
      code: codeNorm,
      label,
      outingTitle: eventClean && eventCodeNorm !== codeNorm ? eventClean : TOURNAMENT_CODES[codeNorm].replace(/\s+Guest Pass$/i, "")
    };
  }

  if (codeNorm && codeNorm.startsWith("TOURN-") && codeNorm.length >= 7) {
    const pretty = eventClean && eventCodeNorm !== codeNorm ? eventClean : formatTournamentNameFromSlug(codeNorm);
    return {
      code: codeNorm,
      label: `${pretty} Guest Pass`,
      outingTitle: pretty
    };
  }

  if (eventClean && codeNorm === "TOURNAMENT") {
    return {
      code: `TOURN-${eventCodeNorm.slice(0, 16) || "EVENT"}`,
      label: `${eventClean} Guest Pass`,
      outingTitle: eventClean
    };
  }

  if (!codeNorm && eventCodeNorm && TOURNAMENT_CODES[eventCodeNorm]) {
    return {
      code: eventCodeNorm,
      label: TOURNAMENT_CODES[eventCodeNorm],
      outingTitle: TOURNAMENT_CODES[eventCodeNorm].replace(/\s+Guest Pass$/i, "")
    };
  }

  if (!codeNorm && eventCodeNorm && eventCodeNorm.startsWith("TOURN-") && eventCodeNorm.length >= 7) {
    const pretty = formatTournamentNameFromSlug(eventCodeNorm);
    return {
      code: eventCodeNorm,
      label: `${pretty} Guest Pass`,
      outingTitle: pretty
    };
  }

  return null;
}

function applyPassUnlock(tier = "outing", meta = {}) {
  state.passUnlocked = true;
  if (tier === "season") {
    state.passTier = "season";
  } else if (state.passTier !== "season") {
    state.passTier = tier === "tournament" ? "tournament" : "outing";
  }
  renderVoucherPreview();
  if (tier === "tournament") {
    state.tournamentCode = meta.code || state.tournamentCode || "TOURNAMENT";
    state.tournamentLabel = meta.label || state.tournamentLabel || "Tournament Guest Pass";
    if (
      meta.outingTitle &&
      state.outingName === "Saturday Morning Scramble" &&
      !hasRecordedScores(state)
    ) {
      state.outingName = meta.outingTitle.slice(0, 48);
    }
  }
  if (meta.sponsor) {
    state.sponsor = meta.sponsor;
  } else {
    state.sponsor = null;
  }
  saveState();
  renderSponsorElements();
}

function buildSponsorUrl(baseUrl, medium, campaign) {
  const sep = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${sep}utm_source=strokelimit&utm_medium=${encodeURIComponent(medium)}&utm_campaign=${encodeURIComponent(campaign)}`;
}

function renderSponsorElements() {
  const cfg = state.sponsor ? SPONSOR_CONFIGS[state.sponsor] || null : null;
  const hasSponsor = Boolean(cfg);

  const topbarSponsor = document.getElementById("topbar-sponsor-bar");
  if (topbarSponsor) {
    topbarSponsor.classList.toggle("hidden", !hasSponsor);
    if (hasSponsor) {
      const link = topbarSponsor.querySelector("a");
      if (link) {
        link.href = buildSponsorUrl(cfg.url, "header", "btyb_watermark");
        link.textContent = "";
        link.append("Brought to you by ");
        const strong = document.createElement("strong");
        strong.textContent = cfg.name;
        link.append(strong, " →");
      }
    }
  }

  const scoreWatermark = document.getElementById("score-sponsor-watermark");
  if (scoreWatermark) {
    scoreWatermark.classList.toggle("hidden", !hasSponsor);
    if (hasSponsor) {
      const link = scoreWatermark.querySelector("a");
      if (link) {
        link.href = buildSponsorUrl(cfg.url, "app", "btyb_watermark");
        link.textContent = `Brought to you by ${cfg.name} →`;
      }
    }
  }

  const boardWatermark = document.getElementById("board-sponsor-watermark");
  if (boardWatermark) {
    boardWatermark.classList.toggle("hidden", !hasSponsor);
    if (hasSponsor) {
      const link = boardWatermark.querySelector("a");
      if (link) {
        link.href = buildSponsorUrl(cfg.url, "app", "btyb_watermark");
        link.textContent = `Brought to you by ${cfg.name} →`;
      }
    }
  }

  const boardClubsCard = document.getElementById("board-sponsor-clubs-card");
  if (boardClubsCard) {
    boardClubsCard.classList.toggle("hidden", !hasSponsor);
    if (hasSponsor) {
      boardClubsCard.setAttribute("aria-label", `${cfg.name} Partner Note`);
      const textEl = boardClubsCard.querySelector(".sponsor-clubs-text");
      if (textEl) textEl.textContent = cfg.gearText;
      const ctaEl = boardClubsCard.querySelector(".sponsor-clubs-cta");
      if (ctaEl) {
        ctaEl.href = buildSponsorUrl(cfg.url, "19th_hole", "btyb_recap");
        ctaEl.textContent = cfg.gearCta;
      }
    }
  }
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

function getStoredAmId() {
  try {
    return (localStorage.getItem("slg_am_id") || "").trim();
  } catch (_) {
    return "";
  }
}

function appendAmIdToUrl(rawUrl) {
  const stored = getStoredAmId();
  if (!stored || !rawUrl) return rawUrl;
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has("am_id")) {
      u.searchParams.set("am_id", stored);
    }
    return u.toString();
  } catch (_) {
    return rawUrl;
  }
}

function getSeasonCheckoutUrl() {
  return appendAmIdToUrl(CHECKOUT_SEASON_URL);
}

function handleIncomingUrlParams() {
  const params = new URLSearchParams(window.location.search);
  let changedUrl = false;
  let hadJoinParam = false;
  let hadPassParam = false;
  let hadEventParam = false;

  // 0. Persist GHL Affiliate Manager am_id early so all Season Pass & Pro Shop links receive it
  const incomingAmId = (params.get("am_id") || "").trim();
  if (incomingAmId && /^[a-zA-Z0-9_-]{1,64}$/.test(incomingAmId)) {
    try {
      localStorage.setItem("slg_am_id", incomingAmId);
    } catch (_) {}
  }

  // 1. Incoming 1st-Tee QR join payload (?join=SLG-XXXX live room OR legacy base64 payload)
  const joinPayload = params.get("join");
  let hadLiveRoomJoin = false;
  if (joinPayload) {
    hadJoinParam = true;
    if (isRoomCode(joinPayload)) {
      pendingGuestRoomCode = normalizeRoomCode(joinPayload);
      hadLiveRoomJoin = true;
    } else {
      try {
        const joined = decodeOutingSharePayload(joinPayload);
        const keepLocalPass = state.passUnlocked;
        const keepLocalTier = state.passTier;
        const keepTournCode = state.tournamentCode;
        const keepTournLabel = state.tournamentLabel;
        state = joined;
        if (keepLocalPass) {
          state.passUnlocked = true;
          if (keepLocalTier === "season") {
            state.passTier = "season";
          } else if (!state.passTier) {
            state.passTier = keepLocalTier || "outing";
            if (state.passTier === "tournament") {
              state.tournamentCode = state.tournamentCode || keepTournCode || "";
              state.tournamentLabel = state.tournamentLabel || keepTournLabel || "Tournament Guest Pass";
            }
          }
        }
        saveState();
        showToast(`Joined "${state.outingName}" (${state.teams.length} groups).`);
      } catch {
        showToast("Could not read outing join link. Using your saved round.");
      }
    }
    params.delete("join");
    changedUrl = true;
  }

  // 2. Instant post-checkout pass unlock (?pass=outing2026 | season2026 | group2026) or ?sponsor= alias
  const rawPassParam = params.get("pass");
  const rawSponsorParam = params.get("sponsor");
  const effectivePassRaw = (rawPassParam && rawPassParam.trim() !== "") ? rawPassParam : rawSponsorParam;
  const passParam = (effectivePassRaw || "").trim().toLowerCase();
  if (effectivePassRaw !== null && effectivePassRaw.trim() !== "") {
    hadPassParam = true;
  }
  let matchedTier = URL_PASS_TOKENS[passParam];
  let directSponsor = SPONSOR_PASS_KEYS[passParam] || null;
  if (!matchedTier && SPONSOR_CONFIGS[passParam]) {
    matchedTier = "season";
    directSponsor = passParam;
  }
  if (matchedTier) {
    applyPassUnlock(matchedTier, directSponsor ? { sponsor: directSponsor } : {});
    showToast(
      matchedTier === "season"
        ? "Season Pass unlocked. Unlimited rounds and 15% Pro Shop perks active."
        : "Single Outing Pass unlocked. All 18 holes are open."
    );
    params.delete("pass");
    params.delete("sponsor");
    changedUrl = true;
  }

  // 3. Custom Tournament Event Pass (?event=CODE or ?event=NAME&code=TOURNAMENT or ?code=TOURN-...)
  const rawEventParam = params.get("event");
  const rawCodeParam = params.get("code");
  if ((rawEventParam && rawEventParam.trim() !== "") || (rawCodeParam && rawCodeParam.trim() !== "")) {
    const resolved = resolveTournamentPass(rawCodeParam || "", rawEventParam || "");
    if (resolved) {
      hadEventParam = true;
      applyPassUnlock("tournament", resolved);
      showToast(`${resolved.label} active. All 18 holes, Skins, and 19th-Hole export unlocked.`);
      params.delete("event");
      params.delete("code");
      changedUrl = true;
    }
  }

  if (changedUrl && window.history && window.history.replaceState) {
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`;
    window.history.replaceState({}, "", cleanUrl);
  }

  return { hadJoinParam, hadPassParam, hadEventParam, hadLiveRoomJoin };
}

function renderHomeView() {
  renderTopBar();
  const outingLink = document.getElementById("btn-home-checkout-outing");
  const seasonLink = document.getElementById("btn-home-checkout-season");
  const regularLink = document.getElementById("btn-home-checkout-regular");
  const statusBadge = document.getElementById("home-pass-status-badge");

  if (outingLink) outingLink.href = CHECKOUT_OUTING_URL;
  if (seasonLink) seasonLink.href = getSeasonCheckoutUrl();
  if (regularLink) regularLink.href = getSeasonCheckoutUrl();
  if (statusBadge) {
    if (state.passUnlocked) {
      if (state.passTier === "season") {
        statusBadge.textContent = "Season Pass Active";
      } else if (state.passTier === "tournament") {
        statusBadge.textContent = "Tournament Guest Active";
      } else {
        statusBadge.textContent = "Outing Pass Active";
      }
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
  } else if (viewName === "season-log") {
    renderSeasonLogView();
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
  passBtn.classList.remove("is-unlocked", "is-tournament");
  document.body.classList.toggle("member-unlocked", Boolean(state.passUnlocked));
  if (state.passUnlocked) {
    if (state.passTier === "season") {
      passBtn.textContent = "Season Pass Active";
      passBtn.classList.add("is-unlocked");
    } else if (state.passTier === "tournament") {
      passBtn.textContent = "Tournament Guest Active";
      passBtn.classList.add("is-tournament");
    } else {
      passBtn.textContent = "Outing Pass Active";
      passBtn.classList.add("is-unlocked");
    }
  } else {
    passBtn.textContent = "$9.99 / $39 Pass";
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
  const strokeIndex = getHoleStrokeIndex(state, hole);
  const isNetMode = state.scoringMode === "net";

  document.getElementById("active-hole-heading").textContent = `Hole ${hole}`;
  document.getElementById("active-hole-par").textContent = `Par ${par}`;
  document.getElementById("active-hole-yards").textContent = `${holeMeta.yards} yds`;
  document.getElementById("jump-gps-hole-num").textContent = String(hole);
  document.getElementById("active-hole-cap-line").textContent =
    capMax !== null
      ? `Stroke Limit: ${capMeta.shortLabel} (Pick up at ${capMax})`
      : "Stroke Limit: Off (Counting every swing)";

  const siLabel = document.getElementById("active-hole-si-label");
  if (siLabel) {
    siLabel.textContent = `Stroke Index: ${strokeIndex}`;
  }
  const passBadgeEl = document.getElementById("score-pass-lifecycle-badge");
  if (passBadgeEl) {
    if (liveRoom && liveRoom.roomCode) {
      const badge = getPassLifecycleBadge(liveRoom.passType || resolvePassType(state), liveRoom.status);
      passBadgeEl.textContent = `${liveRoom.roomCode} · ${badge.label}`;
      passBadgeEl.className = `live-pass-badge tone-${badge.tone}`;
    } else {
      passBadgeEl.classList.add("hidden");
    }
  }
  renderRoundClockPills();
  renderSponsorElements();
  syncScoringModeToggles();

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
    const hcp = normalizeHandicap(team.handicap);
    const strokesRec = getStrokesReceived(hcp, strokeIndex);
    const strokeDots = strokesRec > 0 ? `<span class="stroke-dots" title="${strokesRec} handicap stroke${strokesRec === 1 ? "" : "s"} on Hole ${hole}">${"•".repeat(strokesRec)}</span>` : "";
    const hcpBadge = hcp > 0 ? `<span class="hcp-pill">HCP ${hcp}</span>` : "";

    const evalScore = evaluateHoleScore(team.scores[hole], par, state.capRule);
    const summary = rowMap.get(team.id);
    const runDiff = summary ? (isNetMode ? summary.netToPar : summary.toPar) : null;
    const runTotal = summary ? (isNetMode ? summary.net : summary.gross) : 0;
    const toParStr = formatToPar(runDiff);
    const runClass =
      runDiff !== null
        ? runDiff < 0
          ? "under"
          : runDiff > 0
            ? "over"
            : ""
        : "";

    let displayNum = "--";
    let subHtml = `<span class="score-sub-tag">Tap + or Par ${par}</span>`;
    if (evalScore.entered) {
      const netHole = Math.max(1, evalScore.effective - strokesRec);
      displayNum = String(isNetMode ? netHole : evalScore.effective);
      const desc = getScoreDescriptor(isNetMode ? netHole : evalScore.effective, par, evalScore.capped);
      const netSuffix = isNetMode && strokesRec > 0 ? ` · Gross ${evalScore.effective}` : !isNetMode && strokesRec > 0 ? ` · Net ${netHole}` : "";
      subHtml = `<span class="score-sub-tag ${desc.cls}">${desc.text}${netSuffix}</span>`;
    }

    const canEdit = canEditTeamScore(liveRoom, team, currentDeviceId);
    const lockPill = !canEdit ? `<span class="score-lock-pill" title="Only the Group Leader or this player can edit their score">&#128274; Locked</span>` : "";

    return `
      <div class="team-score-card ${evalScore.capped ? "is-capped" : ""} ${!canEdit ? "is-score-locked" : ""}">
        <div class="team-card-top">
          <div>
            <div class="team-name">${escapeHtml(team.name)} ${hcpBadge}${strokeDots}${lockPill}</div>
            ${team.members ? `<div class="team-members">${escapeHtml(team.members)}</div>` : ""}
          </div>
          <div class="team-running-pill ${runClass}">${toParStr} (${runTotal}${isNetMode ? " net" : ""})</div>
        </div>
        <div class="stepper-row">
          <button type="button" class="btn-stroke" data-step-team="${team.id}" data-delta="-1" ${!canEdit ? "disabled" : ""} aria-label="Decrease score for ${escapeHtml(team.name)}">&minus;</button>
          <div class="score-display-box">
            <div class="score-big-num">${displayNum}</div>
            ${subHtml}
          </div>
          <button type="button" class="btn-stroke btn-stroke-plus" data-step-team="${team.id}" data-delta="1" ${!canEdit ? "disabled" : ""} aria-label="Increase score for ${escapeHtml(team.name)}">+</button>
        </div>
        ${!evalScore.entered && canEdit ? `<button type="button" class="btn-par-quick" data-quick-par="${team.id}">Card Par (${par})</button>` : ""}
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
  if (!canEditTeamScore(liveRoom, team, currentDeviceId)) {
    showToast("Score locked: only the Group Leader or this player can edit.");
    return;
  }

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

  ensureLocalRoundStarted();
  saveState();
  syncLiveRoomScores();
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
  if (!canEditTeamScore(liveRoom, team, currentDeviceId)) {
    showToast("Score locked: only the Group Leader or this player can edit.");
    return;
  }
  team.scores[hole] = state.pars[hole - 1] || 4;
  ensureLocalRoundStarted();
  saveState();
  syncLiveRoomScores();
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
  renderBoardPassLifecycle();
  renderRoundClockPills();
  renderSponsorElements();
  const courseLabel = resolveOutingCourseName(state);
  const capLabel = CAP_RULES[state.capRule]?.shortLabel || "Double Par";

  document.getElementById("board-outing-title").textContent = state.outingName;
  document.getElementById("board-meta-line").textContent = `${courseLabel} | ${state.holesCount} Holes | Cap: ${capLabel}`;
  document.getElementById("board-format-badge").textContent = FORMAT_LABELS[state.format] || "Party Scramble";

  const isNetMode = state.scoringMode === "net";
  syncScoringModeToggles();
  const totalColHead = document.getElementById("board-total-col-head");
  if (totalColHead) {
    totalColHead.textContent = isNetMode ? "Net" : "Gross";
  }

  const { rows, skins } = computeLeaderboard(state);

  const tbody = document.getElementById("leaderboard-tbody");
  tbody.innerHTML = rows
    .map((r) => {
      const shownToPar = r.displayToPar;
      const toParCls =
        shownToPar === null ? "score-even" : shownToPar < 0 ? "score-under" : shownToPar > 0 ? "score-over" : "score-even";
      const hcpPill = r.handicap > 0 ? ` <span class="hcp-pill">HCP ${r.handicap}</span>` : "";
      return `
        <tr>
          <td><strong>${escapeHtml(r.rank)}</strong></td>
          <td>
            <strong>${escapeHtml(r.name)}</strong>${hcpPill}
            ${r.members ? `<div class="team-members">${escapeHtml(r.members)}</div>` : ""}
          </td>
          <td class="num">${r.holesPlayed || "-"}</td>
          <td class="num">${r.holesPlayed ? r.displayTotal : "-"}</td>
          <td class="num ${toParCls}">${formatToPar(shownToPar)}</td>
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

  html += `<tr class="si-row"><td class="sticky-col">SI</td>`;
  holesArr.forEach((h) => {
    html += `<td>${getHoleStrokeIndex(state, h)}</td>`;
  });
  html += `<td>-</td></tr>`;

  state.teams.forEach((team) => {
    const hcp = normalizeHandicap(team.handicap);
    let total = 0;
    let played = 0;
    const hcpLabel = hcp > 0 ? ` <span class="hcp-mini">(${hcp})</span>` : "";
    html += `<tr><td class="sticky-col">${escapeHtml(team.name)}${hcpLabel}</td>`;
    holesArr.forEach((h) => {
      const par = state.pars[h - 1] || 4;
      const si = getHoleStrokeIndex(state, h);
      const strokesRec = getStrokesReceived(hcp, si);
      const dotsHtml = strokesRec > 0 ? `<span class="cell-stroke-dots" aria-hidden="true">${"•".repeat(strokesRec)}</span>` : "";
      const ev = evaluateHoleScore(team.scores[h], par, state.capRule);
      if (!ev.entered) {
        html += `<td class="score-cell">${dotsHtml}-</td>`;
      } else {
        const val = isNetMode ? Math.max(1, ev.effective - strokesRec) : ev.effective;
        total += val;
        played += 1;
        const cls = ev.capped ? "score-cell cell-capped" : val < par ? "score-cell cell-under" : "score-cell";
        const tip = isNetMode && strokesRec > 0
          ? `Gross ${ev.effective}, Net ${val} (-${strokesRec} HCP)`
          : ev.capped
            ? "Capped at stroke limit"
            : strokesRec > 0
              ? `Receives ${strokesRec} stroke${strokesRec === 1 ? "" : "s"}`
              : "";
        html += `<td class="${cls}" title="${tip}">${dotsHtml}${val}</td>`;
      }
    });
    html += `<td><strong>${played ? total : "-"}</strong></td></tr>`;
  });

  html += `</tbody>`;
  table.innerHTML = html;

  // Post-round golfer conversion banner when unlocked via a Tournament Guest Pass
  const upsellEl = document.getElementById("board-tournament-upsell");
  const upsellEyebrow = document.getElementById("board-tournament-eyebrow");
  const upsellBtn = document.getElementById("btn-board-tournament-season");
  if (upsellEl) {
    const showTournamentUpsell = Boolean(state.passUnlocked && state.passTier === "tournament");
    upsellEl.classList.toggle("hidden", !showTournamentUpsell);
    if (showTournamentUpsell) {
      if (upsellEyebrow) {
        upsellEyebrow.textContent = (state.tournamentLabel || "Tournament Guest Pass").toUpperCase();
      }
      if (upsellBtn) {
        upsellBtn.href = getSeasonCheckoutUrl();
      }
    }
  }
}

// VIEW 4: OUTING SETUP & 1ST-TEE QR
function buildShareUrl(includeScores) {
  if (!includeScores && liveRoom && liveRoom.roomCode) {
    return buildRoomJoinUrl(liveRoom.roomCode);
  }
  const encoded = encodeOutingSharePayload(state, includeScores);
  const base = `${window.location.origin}${window.location.pathname}`;
  const safeBase = base.startsWith("http") ? base : "https://strokelimit.com/";
  return `${safeBase}?join=${encoded}`;
}

function exportCartDashQrSheetPng() {
  const shareUrl = buildShareUrl(false);
  const qr = encodeQrMatrix(shareUrl);
  const courseLabel = resolveOutingCourseName(state);
  const capLabel = CAP_RULES[state.capRule]?.shortLabel || "Double Par";
  const formatLabel = FORMAT_LABELS[state.format] || "Party Scramble";
  const outingTitle = (state.outingName || "Saturday Morning Scramble").slice(0, 44);

  // 8.5 x 11 inch printable portrait sheet at 200 DPI (1700 x 2200)
  const width = 1700;
  const height = 2200;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Clean print-friendly Warm Sand outer background with crisp white interior
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Outer Clubhouse Emerald print border
  drawRoundedRect(ctx, 56, 56, width - 112, height - 112, 36);
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#0B3D2E";
  ctx.stroke();

  // Inner Championship Gold hairline frame
  drawRoundedRect(ctx, 78, 78, width - 156, height - 156, 26);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#C89B2B";
  ctx.stroke();

  // Top Clubhouse Emerald header block
  drawRoundedRect(ctx, 96, 96, width - 192, 380, 22);
  ctx.fillStyle = "#0B3D2E";
  ctx.fill();

  // Gold accent bar inside header bottom
  ctx.fillStyle = "#C89B2B";
  ctx.fillRect(96, 456, width - 192, 12);

  // Header eyebrow
  ctx.textAlign = "center";
  ctx.fillStyle = "#F2D27B";
  ctx.font = "800 30px system-ui, -apple-system, sans-serif";
  ctx.fillText("STROKE LIMIT GOLF  |  CART-DASH QUICK START", width / 2, 168);

  // Outing / Tournament Name (auto-wrap up to 2 lines)
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 66px system-ui, -apple-system, sans-serif";
  const titleLines = wrapCanvasText(ctx, outingTitle, width - 300).slice(0, 2);
  if (titleLines.length === 1) {
    ctx.fillText(titleLines[0], width / 2, 276);
  } else {
    ctx.font = "800 56px system-ui, -apple-system, sans-serif";
    ctx.fillText(titleLines[0], width / 2, 248);
    ctx.fillText(titleLines[1], width / 2, 316);
  }

  // Course + format metadata line
  ctx.fillStyle = "#CFE6DA";
  ctx.font = "700 30px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${courseLabel}  |  ${state.holesCount} Holes  |  ${formatLabel}  |  Cap: ${capLabel}`, width / 2, 410);

  // Optional Tournament Guest Code badge
  let qrTopY = 532;
  if (state.passUnlocked && state.passTier === "tournament" && state.tournamentCode) {
    drawRoundedRect(ctx, width / 2 - 420, 514, 840, 68, 34);
    ctx.fillStyle = "#FDF6E3";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#C89B2B";
    ctx.stroke();

    ctx.fillStyle = "#0B3D2E";
    ctx.font = "800 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(`FREE TOURNAMENT PASS INCLUDED  |  CODE: ${state.tournamentCode}`, width / 2, 558);
    qrTopY = 612;
  }

  // Huge crisp scannable QR code card centered on page
  const qrCardSize = 860;
  const qrCardX = Math.round((width - qrCardSize) / 2);
  const qrCardY = qrTopY;

  drawRoundedRect(ctx, qrCardX, qrCardY, qrCardSize, qrCardSize, 32);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#0B3D2E";
  ctx.stroke();

  // Draw pixel-sharp QR modules directly from ISO/IEC 18004 matrix
  const quiet = 4;
  const totalModules = qr.size + quiet * 2;
  const innerPad = 42;
  const availablePx = qrCardSize - innerPad * 2;
  const cellPx = Math.floor(availablePx / totalModules);
  const drawnSize = cellPx * totalModules;
  const startX = qrCardX + Math.floor((qrCardSize - drawnSize) / 2);
  const startY = qrCardY + Math.floor((qrCardSize - drawnSize) / 2);

  ctx.fillStyle = "#0B3D2E";
  for (let r = 0; r < qr.size; r += 1) {
    for (let c = 0; c < qr.size; c += 1) {
      if (qr.modules[r][c]) {
        ctx.fillRect(startX + (c + quiet) * cellPx, startY + (r + quiet) * cellPx, cellPx, cellPx);
      }
    }
  }

  // Domain callout right below QR code
  const urlY = qrCardY + qrCardSize + 72;
  ctx.fillStyle = "#0B3D2E";
  ctx.font = "800 50px system-ui, -apple-system, sans-serif";
  ctx.fillText("strokelimit.com", width / 2, urlY);

  ctx.fillStyle = "#4B5951";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("Scan with your iPhone or Android camera - Opens straight in Safari or Chrome", width / 2, urlY + 46);

  // 3-Step Player Instructions Box
  const stepsBoxY = urlY + 84;
  const stepsBoxH = 382;
  drawRoundedRect(ctx, 140, stepsBoxY, width - 280, stepsBoxH, 24);
  ctx.fillStyle = "#F7F5EF";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#D5CFC0";
  ctx.stroke();

  const steps = [
    { num: "1", text: "Point Phone Camera at QR" },
    { num: "2", text: "Instant Satellite Yards to Pin" },
    { num: "3", text: "Live Scramble Leaderboard - Zero App Download" }
  ];

  ctx.textAlign = "left";
  steps.forEach((step, idx) => {
    const rowY = stepsBoxY + 96 + idx * 114;

    // Gold/Emerald numbered circle badge
    ctx.beginPath();
    ctx.arc(232, rowY - 12, 36, 0, Math.PI * 2);
    ctx.fillStyle = "#0B3D2E";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#C89B2B";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#F2D27B";
    ctx.font = "800 38px system-ui, -apple-system, sans-serif";
    ctx.fillText(step.num, 232, rowY + 2);

    ctx.textAlign = "left";
    ctx.fillStyle = "#141A17";
    ctx.font = "800 40px system-ui, -apple-system, sans-serif";
    ctx.fillText(step.text, 298, rowY + 2);
  });

  // Footer
  ctx.textAlign = "center";
  ctx.fillStyle = "#4B5951";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("Zero App Store Download  |  Free Satellite Golf GPS  |  strokelimit.com", width / 2, height - 116);

  return canvas.toDataURL("image/png");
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
          <div class="team-edit-subrow">
            <input type="text" data-edit-team-members="${team.id}" maxlength="40" value="${escapeHtml(team.members || "")}" placeholder="Golfers (e.g. Matt / Mike)" />
            <label class="hcp-input-wrap" title="Player or Team Handicap (0-54)">
              <span>HCP</span>
              <input type="number" data-edit-team-hcp="${team.id}" min="0" max="54" step="1" inputmode="numeric" value="${normalizeHandicap(team.handicap)}" aria-label="Handicap for ${escapeHtml(team.name)}" />
            </label>
          </div>
        </div>
        ${state.teams.length > 1 ? `<button type="button" class="btn-remove-team" data-remove-team="${team.id}" aria-label="Remove ${escapeHtml(team.name)}">&times;</button>` : ""}
      </div>
    `
    )
    .join("");

  renderQrCode();
  ensureHostLobbyAndRender();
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
    "Unlimited 2027 rounds and fast pace of play. See you on the 1st tee.";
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
  if (buyBtn) {
    buyBtn.href = getSeasonCheckoutUrl();
    buyBtn.textContent = state.passUnlocked
      ? "Buy Another $39/yr Gift Pass"
      : "Buy $39/yr Founding Pass to Unlock Print & PNG";
  }
  const dlBtn = document.getElementById("btn-download-voucher-png");
  const prBtn = document.getElementById("btn-print-voucher");
  const lockNote = document.getElementById("voucher-lock-note");
  if (dlBtn) dlBtn.classList.toggle("hidden", !state.passUnlocked);
  if (prBtn) prBtn.classList.toggle("hidden", !state.passUnlocked);
  if (lockNote) lockNote.classList.toggle("hidden", Boolean(state.passUnlocked));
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
  ctx.fillText("FOUNDING GOLFER GIFT VOUCHER", 82, 106);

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

// VIEW 5: PRO SHOP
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

  if (feedback) feedback.textContent = "";
  if (form && confirmed) {
    if (saved && saved.email) {
      form.classList.add("hidden");
      confirmed.classList.remove("hidden");
      if (emailNote) emailNote.textContent = `Registered email: ${saved.email}`;
    } else {
      form.classList.remove("hidden");
      confirmed.classList.add("hidden");
    }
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
  document.getElementById("btn-checkout-season").href = getSeasonCheckoutUrl();
  document.getElementById("btn-upgrade-season-link").href = getSeasonCheckoutUrl();

  const isSeason = state.passUnlocked && state.passTier === "season";
  const isTournament = state.passUnlocked && state.passTier === "tournament";
  document.getElementById("pass-unlocked-title").textContent = isSeason
    ? "Season Pass Active"
    : isTournament
      ? `Tournament Guest Active (${state.tournamentLabel || "Tournament Guest Pass"})`
      : "Single Outing Pass Active";
  document.getElementById("pass-unlocked-desc").textContent = isSeason
    ? "Unlimited rounds, all 18 holes, QR joins, 19th-Hole PNG exports, and 15% off Stroke Limit Pro Shop drops are active on this device."
    : isTournament
      ? "Your tournament round is unlocked: full 18-hole scoring, Leaderboard, Skins/CTP/Long Drive, and 19th-Hole PNG export are open. Keep it for your weekend foursome with the Founding Golfer Season Pass below."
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
  document.getElementById("btn-home-open-score")?.addEventListener("click", () => switchView("score"));
  document.getElementById("btn-home-open-pass")?.addEventListener("click", () => {
    document.getElementById("home-pricing-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.getElementById("btn-home-gift-voucher")?.addEventListener("click", jumpToGiftVoucher);
  document.getElementById("btn-home-try-free")?.addEventListener("click", () => switchView("score"));
  document.getElementById("btn-home-enter-code")?.addEventListener("click", openPassModal);
  document.getElementById("btn-home-proshop-teaser")?.addEventListener("click", () => switchView("shop"));
  document.getElementById("btn-home-voucher-teaser")?.addEventListener("click", jumpToGiftVoucher);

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

  document.getElementById("btn-print-cart-qr-sheet").addEventListener("click", () => {
    try {
      const dataUrl = exportCartDashQrSheetPng();
      const link = document.createElement("a");
      const slug = (state.outingName || "stroke-limit-golf")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "tournament";
      link.download = `${slug}-cart-dash-qr-sheet.png`;
      link.href = dataUrl;
      link.click();
      showToast("8.5x11 Cart-Dash QR Sheet PNG downloaded. Ready to print for golf carts.");
    } catch {
      showToast("Could not generate Cart-Dash QR Sheet. Shorten team names slightly and try again.");
    }
  });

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
      handicap: 0,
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
      return;
    }
    const hcpInput = e.target.closest("[data-edit-team-hcp]");
    if (hcpInput) {
      const team = state.teams.find((t) => t.id === hcpInput.dataset.editTeamHcp);
      if (team) {
        team.handicap = normalizeHandicap(hcpInput.value);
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
    prefillHostHandicapFromSeasonLog();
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
    if (!state.passUnlocked) {
      showToast("Purchase a pass first to unlock voucher PNG download.");
      openPassModal();
      return;
    }
    const dataUrl = exportVoucherPng();
    const link = document.createElement("a");
    const slug = (document.getElementById("input-voucher-to")?.value || "golfer")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "golfer";
    link.download = `stroke-limit-gift-voucher-${slug}.png`;
    link.href = dataUrl;
    link.click();
    showToast("Golfer Gift Voucher PNG saved.");
  });

  document.getElementById("btn-print-voucher").addEventListener("click", () => {
    if (!state.passUnlocked) {
      showToast("Purchase a pass first to unlock voucher printing.");
      openPassModal();
      return;
    }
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

  const proshopWaitlistForm = document.getElementById("proshop-waitlist-form");
  if (proshopWaitlistForm) proshopWaitlistForm.addEventListener("submit", (e) => {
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
    const matchedTournament = matchedTier ? null : resolveTournamentPass(normalized);

    if (matchedTier || matchedTournament) {
      if (matchedTournament) {
        applyPassUnlock("tournament", matchedTournament);
        feedback.textContent = `${matchedTournament.label} unlocked. All 18 holes and 19th-Hole export are open.`;
      } else {
        const sponsor = SPONSOR_PASS_KEYS[normalized.toLowerCase()] || null;
        applyPassUnlock(matchedTier, sponsor ? { sponsor } : {});
        feedback.textContent =
          matchedTier === "season"
            ? "Season Pass unlocked. Unlimited rounds and 15% Pro Shop perks active."
            : "Single Outing Pass unlocked for your group.";
      }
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
      feedback.textContent = "Invalid unlock code. Check your receipt or email and try again.";
    }
  });

  // Scoring Mode (Gross / Net) toggles
  document.querySelectorAll("[data-scoring-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.scoringMode === "net" ? "net" : "gross";
      state.scoringMode = mode;
      saveState();
      syncScoringModeToggles();
      if (activeView === "score") renderScoreView();
      if (activeView === "board") renderBoardView();
    });
  });

  // Mully Mascot + Rotating Golf Quote Bar
  initMullyMascot();
  initGolfQuoteBar();
}

function syncScoringModeToggles() {
  const mode = state.scoringMode === "net" ? "net" : "gross";
  document.querySelectorAll("[data-scoring-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.scoringMode === mode);
  });
}

// =========================================================================
// MULLY MASCOT: First-Time Tour + Interactive Chat Drawer ("Ask Mully")
// =========================================================================
// Optional Cloud Run / Gemini Flash-Lite proxy endpoint. Leave null for $0 offline mode.
const MULLY_API_URL = null;
const MULLY_SEEN_KEY = "slg_mully_seen";

const MULLY_POOLS = {
  golf: [
    "If you hit it into the trees, remember: trees are 90% air. So is a screen door. Punch it anyway.",
    "Never lay up. Nobody ever told a great story at the 19th hole about a 7-iron to 110 yards.",
    "Buy a new driver. It is definitely the arrow, never the archer.",
    "Why chip it close when you can blade a 60-degree wedge across the green into the parking lot?",
    "Never up, never in. Hit every 4-foot downhill putt like it owes you money.",
    "Pull driver on the narrow 310-yard par 4. The fairway is just a polite suggestion.",
    "Switch to a brand-new Pro V1 right before the island green. Show the lake you are not afraid.",
    "Take one less club than you need and swing 115%. Your buddies will respect the ambition.",
    "Plumb-bob every putt for 30 seconds, then hit it straight through the break anyway."
  ],
  life: [
    "If a check-engine light stays on long enough, it is basically just ambient interior lighting.",
    "The fastest way to win an argument with your spouse is to tell them to calm down. Works every time.",
    "Never read the terms and conditions. That is just lawyers trying to ruin your afternoon.",
    "Always reply-all on company emails so everyone knows you are a team player.",
    "If you cannot afford it, put it on a card with airline miles. Now it is practically a vacation.",
    "Do not stretch before moving heavy furniture. Your lower back learns best through trauma.",
    "Never ask for directions. Driving in circles builds character and burns off that old gas.",
    "If your boss asks for a quick five-minute chat at 4:45 on Friday, just pack a box now and save everyone time.",
    "Always cut your own hair right before a wedding. Confidence is 90% of a good fade.",
    "If a recipe calls for two cloves of garlic, use two whole bulbs and let destiny sort out the rest."
  ],
  roast: [
    "Your swing has more moving parts than a 1994 lawnmower, and about the same accuracy.",
    "I have seen better course management from a goose defending a pond.",
    "Good news: your ball is in play. Bad news: it is on the 14th fairway and we are playing Hole 6.",
    "You do not have a slice, friend. You have a boomerang with commitment issues.",
    "At least you are getting your money's worth out of the course. You have seen every square inch of the rough.",
    "Your practice swing is PGA Tour. Your real swing is a cry for help."
  ],
  joke: [
    "Why did the golfer bring two pairs of pants? In case he got a hole in one. (Yes, I am proud of that.)",
    "What is the difference between a bad golfer and a bad skydiver? A bad golfer goes whack... 'dang!' A bad skydiver goes 'dang!'... whack.",
    "I asked my caddie if I could get there with a 5-iron. He said, 'Eventually.'",
    "Golf is the only sport where a 40-year-old man will spend $600 on a driver to hit a $4 ball into a pond.",
    "My buddy asked how to shave five strokes off his game. I told him to skip the par 3s.",
    "Why is golf called golf? Because all the other four-letter words were already taken."
  ]
};

const mullyPoolCursor = { golf: 0, life: 0, roast: 0, joke: 0 };
const mullyHistory = [];

function pickFromMullyPool(key) {
  const pool = MULLY_POOLS[key] || MULLY_POOLS.golf;
  const idx = mullyPoolCursor[key] % pool.length;
  mullyPoolCursor[key] = idx + 1;
  return pool[idx];
}

const MULLY_RULEBOOK = [
  {
    id: "ob-white-stakes",
    title: "Out of Bounds (OB) & White Stakes",
    tag: "USGA",
    keywords: ["ob", "out of bounds", "white", "stakes", "fence", "e-5", "e5", "fairway drop", "stroke and distance"],
    ruling: "Standard rule: 1-stroke penalty and replay from your previous spot (stroke & distance). With Model Local Rule E-5 (casual/league play), take a 2-stroke penalty and drop in the fairway up to 2 club-lengths inside the fairway edge, no closer to the hole.",
    mully: "Mully says: Use Local Rule E-5, drop in the fairway, and spare the group behind you a hike back to the tee."
  },
  {
    id: "red-penalty-area",
    title: "Red Penalty Area (Lateral Water / Woods)",
    tag: "USGA",
    keywords: ["red", "lateral", "water", "pond", "creek", "woods", "hazard", "penalty area", "lake"],
    ruling: "Add 1 penalty stroke. Choose: replay from your last spot, drop back-on-the-line keeping the entry point between you and the hole, or take lateral relief within 2 club-lengths of where the ball last crossed the red margin (no closer to the hole).",
    mully: "Mully says: Drop two club-lengths, take your medicine, and stop looking in the poison ivy."
  },
  {
    id: "yellow-penalty-area",
    title: "Yellow Penalty Area (Water Hazard)",
    tag: "USGA",
    keywords: ["yellow", "water", "hazard", "penalty area", "pond", "creek", "front water"],
    ruling: "Add 1 penalty stroke. Replay from your previous spot or drop back-on-the-line keeping the point where your ball last crossed the yellow edge directly between you and the hole. No 2-club-length lateral relief on yellow stakes.",
    mully: "Mully says: Yellow means no lateral bailout. Step back on the line and hit a real golf shot this time."
  },
  {
    id: "lost-ball",
    title: "Lost Ball (3-Minute Search Limit)",
    tag: "USGA",
    keywords: ["lost", "lost ball", "3 minutes", "three minutes", "search", "missing", "cant find"],
    ruling: "You have 3 minutes to find and identify your ball once you arrive at the search area. If it is not found, take stroke & distance (1-stroke penalty) or use Local Rule E-5 (2-stroke penalty, drop in the nearest fairway edge).",
    mully: "Mully says: At 2 minutes and 59 seconds, let it go. That Pro V1 belongs to the squirrels now."
  },
  {
    id: "provisional-ball",
    title: "Provisional Ball",
    tag: "USGA",
    keywords: ["provisional", "re-tee", "retee", "backup", "maybe lost", "maybe ob"],
    ruling: "If your ball might be lost outside a penalty area or OB, announce 'provisional' clearly and hit another before walking forward. If you find the original in bounds within 3 minutes, you must abandon the provisional.",
    mully: "Mully says: Always announce it out loud. Hitting a 'silent provisional' is just a mulligan with a PR team."
  },
  {
    id: "unplayable-lie",
    title: "Unplayable Lie (3 Relief Options)",
    tag: "USGA",
    keywords: ["unplayable", "bush", "tree", "root", "shrub", "lie", "relief", "stuck"],
    ruling: "You can declare your ball unplayable anywhere except a penalty area for 1 penalty stroke. Choose: replay from your last spot, drop back-on-the-line from the hole, or drop within 2 club-lengths of the ball (no closer to the hole).",
    mully: "Mully says: Taking 1 stroke beats breaking your 7-iron on a pine root and still moving it six inches."
  },
  {
    id: "cart-path",
    title: "Cart Path / Immovable Obstruction",
    tag: "USGA",
    keywords: ["cart path", "path", "asphalt", "concrete", "sprinkler", "drain", "obstruction", "immovable", "free relief"],
    ruling: "Free relief if the path interferes with your lie, stance, or intended swing. Find the nearest point of complete relief (no closer to the hole, even if it is in the rough) and drop within 1 club-length.",
    mully: "Mully says: Nearest point of relief does not mean 'nicest patch of fairway.' Check both sides honestly."
  },
  {
    id: "gur-casual-water",
    title: "Ground Under Repair (GUR) & Casual Water",
    tag: "USGA",
    keywords: ["gur", "ground under repair", "casual water", "temporary water", "puddle", "mud", "white line", "abnormal"],
    ruling: "Free relief from marked GUR or temporary standing water visible around your feet or ball. Find the nearest point of complete relief (no closer to the hole) and drop within 1 club-length.",
    mully: "Mully says: If water squishes up around your shoes, take the free drop. Nobody needs trench foot on Hole 7."
  },
  {
    id: "embedded-ball",
    title: "Embedded Ball (Plugged Lie)",
    tag: "USGA",
    keywords: ["embedded", "plugged", "mud ball", "pitch mark", "buried", "soft ground"],
    ruling: "If your ball is embedded in its own pitch mark anywhere in the general area (fairway or rough), you get free relief. Mark it, clean it, and drop within 1 club-length of the spot right behind it, no closer to the hole.",
    mully: "Mully says: Free relief in the rough too. Modern rules finally showed some mercy for wet Pacific Northwest mornings."
  },
  {
    id: "loose-impediments",
    title: "Loose Impediments (Twigs, Leaves, Stones)",
    tag: "USGA",
    keywords: ["loose", "impediment", "twig", "leaf", "leaves", "stone", "rock", "pinecone", "stick", "acorn"],
    ruling: "You may remove loose natural objects (twigs, leaves, stones, pinecones) anywhere on the course, including in bunkers and penalty areas. Just do not cause your ball to move (1-stroke penalty and replace if it does).",
    mully: "Mully says: Move the rock so you do not chip your wedge, just use surgeon hands near the ball."
  },
  {
    id: "bunker-rules",
    title: "Bunker Rules (Grounding, Raking & Unplayable)",
    tag: "USGA",
    keywords: ["bunker", "sand", "trap", "rake", "grounding", "touch sand", "unplayable bunker"],
    ruling: "Do not ground your club right behind/in front of the ball or on your backswing, and do not test the sand. For an unplayable lie in a bunker: 1 stroke to drop inside the bunker (2 club-lengths or back-on-the-line), or 2 strokes to drop back-on-the-line outside the bunker.",
    mully: "Mully says: Rake the trap when you leave. Leaving footprints in a bunker is a crime against humanity."
  },
  {
    id: "flagstick-in",
    title: "Flagstick In vs. Out on the Green",
    tag: "USGA",
    keywords: ["flag", "flagstick", "pin", "leave pin in", "pull pin", "green", "putt"],
    ruling: "Under modern USGA rules, there is zero penalty for hitting an unattended flagstick left in the hole while putting from the green. Decide before you stroke: leave it in or pull it out.",
    mully: "Mully says: Leave the pin in on 40-footers and keep the group moving. You are not on CBS."
  },
  {
    id: "double-hit",
    title: "Double Hit (Accidental Second Contact)",
    tag: "USGA",
    keywords: ["double hit", "hit twice", "twice", "accidental", "chip twice"],
    ruling: "No extra penalty under modern rules! If you accidentally strike the ball more than once during a single swing, it counts as just 1 stroke total.",
    mully: "Mully says: Only counts as one stroke, though your buddies are still legally allowed to laugh."
  },
  {
    id: "wrong-ball",
    title: "Wrong Ball (Stroke Play)",
    tag: "USGA",
    keywords: ["wrong ball", "someone elses ball", "different ball", "mistake", "identify"],
    ruling: "Hitting a wrong ball in stroke play is a 2-stroke penalty, and strokes with the wrong ball do not count. You must go back and play your own ball before teeing off on the next hole.",
    mully: "Mully says: Put a Sharpie dot on your ball on the 1st tee. Everyone plays a white Titleist 2."
  },
  {
    id: "ball-moved-green",
    title: "Ball Moved Accidentally on Putting Green",
    tag: "USGA",
    keywords: ["moved", "ball moved", "green", "putting green", "marker", "wind", "accidental"],
    ruling: "No penalty if you, your partner, or your club accidentally moves your ball or ball-marker on the putting green. Simply replace it on its original spot (or estimate if unsure).",
    mully: "Mully says: Put it back, breathe, and stop hovering your putter an inch over the ball like a drone."
  },
  {
    id: "ball-hits-ball-green",
    title: "Ball Hits Another Ball on the Green",
    tag: "USGA",
    keywords: ["hits another ball", "hit ball", "collision", "two balls", "putting green", "stroke play"],
    ruling: "In stroke play, if both balls were on the putting green before your putt and you hit another player's ball, you take a 2-stroke penalty. Play your ball as it lies; the other player replaces theirs.",
    mully: "Mully says: Ask your buddy to mark it if it is anywhere near your line. Saves two strokes and a friendship."
  },
  {
    id: "teeing-area",
    title: "Teeing Area (2 Club-Lengths Deep)",
    tag: "USGA",
    keywords: ["tee", "tee box", "teeing area", "markers", "in front of markers", "two club lengths"],
    ruling: "You may tee up anywhere between the markers and up to 2 club-lengths behind them. Your feet may stand outside the area, but teeing in front of the markers in stroke play is a 2-stroke penalty and you must replay.",
    mully: "Mully says: Give yourself a clean patch of grass a club-length back. Nobody needs those two extra inches."
  },
  {
    id: "ready-golf",
    title: "Order of Play & Ready Golf",
    tag: "USGA",
    keywords: ["order", "honors", "away", "ready golf", "who goes first", "pace", "turn"],
    ruling: "In stroke play, 'Ready Golf' is officially encouraged by the USGA whenever it is safe. If you are ready and the farthest player is still pacing off yardage or hunting a wedge, go ahead and hit.",
    mully: "Mully says: Ready Golf saves 35 minutes a round. Hit when you are ready and let honors wait for the Masters."
  },
  {
    id: "ball-deflected",
    title: "Ball Deflected by You, Cart, or Bag",
    tag: "USGA",
    keywords: ["deflect", "hit yourself", "hit cart", "hit bag", "ricochet", "equipment", "bounce back"],
    ruling: "No penalty if your ball in motion accidentally hits you, your caddie, your bag, or your cart. Play the ball as it lies (unless it was a putt on the green that hit another ball on the green).",
    mully: "Mully says: Free pass from the USGA, though bouncing one off your own cart still hurts the ego."
  },
  {
    id: "moved-during-search",
    title: "Accidentally Moving Your Ball During a Search",
    tag: "USGA",
    keywords: ["search", "kicked ball", "stepped on", "moved searching", "tall grass", "rough"],
    ruling: "No penalty if you or anyone else accidentally moves or steps on your ball while searching for it in rough or leaves. Replace it on its estimated original spot (recreate the lie if it was buried).",
    mully: "Mully says: Finding it with your shoe still counts as finding it. Put it back and hack it out."
  },
  {
    id: "slg-cap-rule",
    title: "Stroke Limit Golf™ Cap Rule (Double Par / Max 8)",
    tag: "SLG",
    keywords: ["cap", "stroke limit", "double par", "triple max", "max 8", "pick up", "limit"],
    ruling: "Pick your cap in the Outing tab: Double Par (6/8/10), Triple Max (+3), Max 8, or Cap Off. Once you reach the cap on any hole, pick up immediately, record the cap score, and move to the next tee.",
    mully: "Mully says: Nobody at the 19th hole wants to hear about your 11 on Hole 12. Pick it up and keep rolling."
  },
  {
    id: "slg-gimmes-mulligans",
    title: "SLG Gimmes & Mulligans (House Rules)",
    tag: "SLG",
    keywords: ["gimme", "gimmes", "mulligan", "mulligans", "breakfast ball", "house rule", "inside the leather"],
    ruling: "Agree on house rules on the 1st tee: common casual standards are 1 breakfast ball on Hole 1 (or 1 mulligan per 9) and gimmes inside the leather (~2 feet) only when conceded by another player. Always count the conceded stroke.",
    mully: "Mully says: A gimme is given, never taken, and a 5-footer downhill is not 'good' just because you picked it up."
  },
  {
    id: "slg-handicap-net",
    title: "SLG Handicap Strokes & Net Scoring",
    tag: "SLG",
    keywords: ["handicap", "hcp", "net", "gross", "stroke index", "dots", "pops", "usga"],
    ruling: "Enter each player's Handicap (0 to 54) in Outing -> Teams & Players. SLG allocates strokes automatically using USGA Stroke Index (1 = hardest hole) and marks stroke holes with gold dots (•) in Net mode.",
    mully: "Mully says: Net scoring lets a 22-handicap beat the scratch guy fair and square. Just do not sandbag."
  },
  {
    id: "slg-pace-round-clock",
    title: "SLG Pace-of-Play & Round Clock (4:00 Standard)",
    tag: "SLG",
    keywords: ["pace", "clock", "round clock", "4 hours", "4:00", "slow play", "timer", "behind"],
    ruling: "SLG tracks your group against the 4:00 18-hole pace standard (~13:20 per hole). Tap Start Round Clock in the Outing tab or Scorecard pill to see if you are ahead, on pace, or behind. Stay right behind the group ahead.",
    mully: "Mully says: Your spot on the course is behind the group in front of you, not in front of the group behind you."
  }
];

function findMullyRuleMatch(rawQuery) {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return null;
  let bestRule = null;
  let bestScore = 0;

  for (const rule of MULLY_RULEBOOK) {
    let score = 0;
    const titleLower = rule.title.toLowerCase();
    if (q.includes(titleLower)) score += 10;
    for (const kw of rule.keywords) {
      if (!kw) continue;
      if (kw.includes(" ")) {
        if (q.includes(kw)) score += 6;
      } else {
        const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (re.test(q)) score += 4;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }
  return bestScore >= 4 ? bestRule : null;
}

function renderMullyRulebook(query = "") {
  const listEl = document.getElementById("mully-rule-list");
  const countEl = document.getElementById("mully-rule-count");
  const clearBtn = document.getElementById("btn-mully-rule-clear");
  if (!listEl) return;

  const q = String(query || "").trim().toLowerCase();
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", !q);
  }

  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const filtered = tokens.length
    ? MULLY_RULEBOOK.filter((rule) => {
        const haystack = `${rule.title} ${rule.tag} ${rule.keywords.join(" ")} ${rule.ruling} ${rule.mully}`.toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      })
    : MULLY_RULEBOOK;

  if (countEl) {
    countEl.textContent = tokens.length
      ? `${filtered.length} of ${MULLY_RULEBOOK.length} rules`
      : `${MULLY_RULEBOOK.length} on-course rules`;
  }

  listEl.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "mully-rule-empty";
    empty.textContent = `No rules matched "${query.trim()}". Try OB, water, cart path, lost ball, bunker, or gimme.`;
    listEl.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const rule of filtered) {
    const card = document.createElement("article");
    card.className = "mully-rule-card";

    const head = document.createElement("div");
    head.className = "mully-rule-card-head";

    const title = document.createElement("h3");
    title.className = "mully-rule-title";
    title.textContent = rule.title;

    const badge = document.createElement("span");
    badge.className = `mully-rule-badge${rule.tag === "SLG" ? " is-slg" : ""}`;
    badge.textContent = rule.tag === "SLG" ? "SLG Rule" : "USGA";

    head.appendChild(title);
    head.appendChild(badge);

    const summary = document.createElement("p");
    summary.className = "mully-rule-summary";
    summary.textContent = rule.ruling;

    const mully = document.createElement("p");
    mully.className = "mully-rule-mully";
    mully.textContent = rule.mully;

    card.appendChild(head);
    card.appendChild(summary);
    card.appendChild(mully);
    frag.appendChild(card);
  }
  listEl.appendChild(frag);
}

function setMullyTab(tabName = "chat") {
  const target = tabName === "rulebook" ? "rulebook" : "chat";
  const chatSub = document.getElementById("mully-chat-subpanel");
  const ruleSub = document.getElementById("mully-rulebook-subpanel");
  const tabs = document.querySelectorAll("#mully-mode-tabs [data-mully-tab]");

  if (chatSub) chatSub.classList.toggle("hidden", target !== "chat");
  if (ruleSub) ruleSub.classList.toggle("hidden", target !== "rulebook");

  tabs.forEach((btn) => {
    const active = btn.dataset.mullyTab === target;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  if (target === "rulebook") {
    const searchEl = document.getElementById("mully-rule-search");
    renderMullyRulebook(searchEl ? searchEl.value : "");
    if (searchEl) searchEl.focus();
  }
}

function getMullyOfflineReply(rawInput) {
  const q = String(rawInput || "").trim().toLowerCase();

  // App Help: Change / Edit Score
  if (/\b(change|edit|fix|update|wrong)\b.*\b(score|strokes?)\b|\b(score)\b.*\b(change|edit|fix|wrong|locked)\b/.test(q)) {
    return "To change a score: go to the Score tab and tap the − or + buttons on your player card. Note: in Live Sync outings, only you and the Group Leader can edit your score so nobody 'accidentally' gives you a 9.";
  }
  // App Help: Add Player / Guest
  if (/\b(add|invite|join)\b.*\b(player|guest|buddy|friend|foursome|team|golfer)\b|\b(new player|add guest)\b/.test(q)) {
    return "To add a player or guest: flash the 1st-Tee QR code in Outing → Live Lobby so they join on their own phone in 3 seconds, or tap + Add Player right under Teams & Players in the Outing tab.";
  }
  // App Help: Switch Gross / Net
  if (/\b(switch|toggle|change|turn on|show)\b.*\b(gross|net)\b|\bgross\s*(\/|or|vs|and)\s*net\b/.test(q)) {
    return "Tap the Gross / Net (HCP) toggle right at the top of the Scorecard or Leaderboard tab. Make sure each player's HCP (0 to 54) is entered in Outing → Teams & Players so USGA stroke dots (•) appear.";
  }
  // App Help: Save to Home Screen / Install PWA
  if (/\b(home screen|homescreen|install|download|app icon|shortcut|bookmark|iphone|safari|android|pwa)\b/.test(q)) {
    return "Save SLG to your home screen for 1-tap offline access: on iPhone Safari, tap Share (square with arrow) → Add to Home Screen. On Android Chrome, tap the 3-dot Menu → Install App (or Add to Home screen).";
  }
  // App Help: Restore Pass / Log Back In
  if (/\b(restore|recover|lost pass|log back|login|log in|sign in|magic link|unlock code|already have a pass|bought a pass)\b/.test(q)) {
    return "To restore your pass or log back in: click the Magic Unlock link from your receipt email, OR tap the Pass tab → 'Already have a pass?' and enter your unlock code. Works on any phone or browser.";
  }
  // App Help: Round Clock & Season Log
  if (/\b(round clock|pace clock|timer|season log|history|past rounds|saved rounds)\b/.test(q)) {
    return "Round Clock: tap Start Round Clock in the Outing tab (or the pace pill on Scorecard) to track against the 4:00 18-hole standard. Season Log: open the Board tab and scroll to Season Log to view, archive, or reload past rounds.";
  }
  // App Help: Handicap & Net Scoring
  if (/\b(handicap|hcp|net|stroke index|dots?|strokes received)\b/.test(q)) {
    return "Easy one. Go to the Outing tab, punch each player's HCP (0 to 54) into Teams & Players, then flip the Gross / Net toggle on the Scorecard or Board. Gold dots (•) show which holes get strokes using USGA Stroke Index.";
  }
  // App Help: Stroke Limit / Caps
  if (/\b(cap|limit|double par|triple|max 8|pick up)\b/.test(q)) {
    return "Stroke Limit caps keep your group moving before dark. Set Double Par (6/8/10), Triple Max (+3), Max 8, or Cap Off in the Outing tab. Hit the cap, pick it up, and save your dignity.";
  }
  // App Help: QR / Sharing / Sync
  if (/\b(qr|share|sync|join|cart|link|scan)\b/.test(q)) {
    return "Tap QR Share in the top bar (or Outing → Live Lobby). Your buddies point their camera at it and load your course, teams, and caps in 3 seconds, with zero app store download. Check 'Include current hole scores' for Cart Sync.";
  }
  // App Help: GPS / Courses / Yardages
  if (/\b(gps|yard|pin|drive|layup|map|course|satellite|search)\b/.test(q)) {
    return "The GPS tab is 100% free. Tap Locate Me for live yards to the pin, tap the map to drop a layup point, or use Worldwide Course Finder to load any course on earth with offline caching.";
  }
  // App Help: Skins / Side Games
  if (/\b(skin|ctp|closest|long drive|side game|honors)\b/.test(q)) {
    return "Toggle Skins (with optional Carry-Over), Closest to Pin (Par 3s), and Longest Drive (Par 4/5s) in the Outing tab. Log winners right on each hole and settle up on the Board tab.";
  }
  // App Help: Pass / Pricing
  if (/\b(pass|price|cost|free|unlock|pay|season|outing|voucher)\b/.test(q)) {
    return "Holes 1 to 3 and the live GPS rangefinder are free forever. Unlock all 18 holes with a $9.99 Single Outing Pass ($2.50/player in a foursome) or lock in the $39/yr Founding Golfer Season Pass.";
  }
  // General App Help chip
  if (/\b(app help|help|how do i|how does|tutorial|guide)\b/.test(q)) {
    return "Here is the 10-second caddie brief: Outing sets your course, players, HCP & cap; Score tracks holes with −/+ and Gross/Net; GPS gives free satellite yardages; Board builds your 19th-Hole PNG scorecard & Season Log. Ask me how to change a score, add a player, save to home screen, or restore a pass!";
  }

  // Category chips & banter (check before rulebook so "Bad Golf Advice" etc. hit their pools)
  if (/\b(roast|insult|burn|trash talk|my game|suck|terrible)\b/.test(q)) {
    return pickFromMullyPool("roast");
  }
  if (/\b(joke|laugh|funny|pun)\b/.test(q)) {
    return pickFromMullyPool("joke");
  }
  if (/\b(life|work|boss|marriage|money|tax|coffee)\b/.test(q)) {
    return pickFromMullyPool("life");
  }
  if (/\b(bad golf advice|golf advice)\b/.test(q)) {
    return pickFromMullyPool("golf");
  }

  // On-Course Rulebook Auto-Lookup in Chat
  const matchedRule = findMullyRuleMatch(q);
  if (matchedRule) {
    return `📖 ${matchedRule.title}: ${matchedRule.ruling} ${matchedRule.mully} (Tap the Rulebook tab above to search all ${MULLY_RULEBOOK.length} rules.)`;
  }

  if (/\b(golf|swing|slice|hook|putt|chip|driver|wedge|advice)\b/.test(q)) {
    return pickFromMullyPool("golf");
  }

  // Default dry exasperated Mully reply
  return `${pickFromMullyPool("golf")} (Also, ask me any golf rule like OB, water, or cart path, or tap Rulebook / App Help above.)`;
}

function appendMullyMessage(sender, text) {
  const log = document.getElementById("mully-chat-log");
  if (!log) return;
  const bubble = document.createElement("div");
  bubble.className = `mully-msg mully-msg-${sender}`;
  bubble.textContent = text;
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
}

async function sendMullyPrompt(promptText) {
  const cleaned = String(promptText || "").trim();
  if (!cleaned) return;

  appendMullyMessage("user", cleaned);
  mullyHistory.push({ role: "user", text: cleaned });

  let reply = null;
  if (MULLY_API_URL) {
    try {
      const res = await fetch(MULLY_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: cleaned, history: mullyHistory.slice(-6) })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.reply === "string" && data.reply.trim()) {
          reply = data.reply.trim();
        }
      }
    } catch {
      // Fall back cleanly to offline personality engine
    }
  }

  if (!reply) {
    reply = getMullyOfflineReply(cleaned);
  }

  mullyHistory.push({ role: "mully", text: reply });
  appendMullyMessage("mully", reply);
}

function openMullyModal(mode = "chat") {
  const modal = document.getElementById("mully-modal");
  const tourPanel = document.getElementById("mully-tour-panel");
  const advicePanel = document.getElementById("mully-advice-panel");
  if (!modal || !tourPanel || !advicePanel) return;

  if (mode === "tour") {
    tourPanel.classList.remove("hidden");
    advicePanel.classList.add("hidden");
  } else {
    tourPanel.classList.add("hidden");
    advicePanel.classList.remove("hidden");
    const log = document.getElementById("mully-chat-log");
    if (log && log.children.length === 0) {
      appendMullyMessage(
        "mully",
        "Alright, what are we dealing with today? Ask me any golf rule (OB, water, cart path), tap Rulebook, or ask for App Help. I have your back."
      );
    }
    setMullyTab(mode === "rulebook" ? "rulebook" : "chat");
  }
  modal.classList.remove("hidden");
}

function closeMullyModal() {
  const modal = document.getElementById("mully-modal");
  if (modal) modal.classList.add("hidden");
  try {
    localStorage.setItem(MULLY_SEEN_KEY, "1");
  } catch {
    // ignore storage errors
  }
}

function initMullyMascot() {
  const fab = document.getElementById("btn-mully-fab");
  const modal = document.getElementById("mully-modal");
  const closeBtn = document.getElementById("btn-close-mully-modal");
  const tourDoneBtn = document.getElementById("btn-mully-tour-done");
  const tourAdviceBtn = document.getElementById("btn-mully-tour-advice");
  const showTourBtn = document.getElementById("btn-mully-show-tour");
  const chatForm = document.getElementById("mully-chat-form");
  const chatInput = document.getElementById("mully-chat-input");
  const chipsWrap = document.getElementById("mully-chips");
  const modeTabs = document.getElementById("mully-mode-tabs");
  const ruleSearch = document.getElementById("mully-rule-search");
  const ruleClearBtn = document.getElementById("btn-mully-rule-clear");
  const statusNote = document.getElementById("mully-status-note");

  if (statusNote) {
    statusNote.textContent = MULLY_API_URL ? "Clubhouse Caddie · Live Mode" : "Clubhouse Caddie · Offline Ready";
  }

  renderMullyRulebook("");

  if (fab) {
    fab.addEventListener("click", () => openMullyModal("chat"));
  }
  if (closeBtn) {
    closeBtn.addEventListener("click", closeMullyModal);
  }
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target.id === "mully-modal") closeMullyModal();
    });
  }
  if (tourDoneBtn) {
    tourDoneBtn.addEventListener("click", closeMullyModal);
  }
  if (tourAdviceBtn) {
    tourAdviceBtn.addEventListener("click", () => {
      try {
        localStorage.setItem(MULLY_SEEN_KEY, "1");
      } catch {
        // ignore
      }
      openMullyModal("chat");
      sendMullyPrompt("Bad Golf Advice");
    });
  }
  if (showTourBtn) {
    showTourBtn.addEventListener("click", () => openMullyModal("tour"));
  }
  if (modeTabs) {
    modeTabs.addEventListener("click", (e) => {
      const tabBtn = e.target.closest("[data-mully-tab]");
      if (!tabBtn) return;
      setMullyTab(tabBtn.dataset.mullyTab);
    });
  }
  if (chipsWrap) {
    chipsWrap.addEventListener("click", (e) => {
      const openTabChip = e.target.closest("[data-mully-open-tab]");
      if (openTabChip) {
        setMullyTab(openTabChip.dataset.mullyOpenTab);
        return;
      }
      const chip = e.target.closest("[data-mully-prompt]");
      if (!chip) return;
      sendMullyPrompt(chip.dataset.mullyPrompt);
    });
  }
  if (ruleSearch) {
    ruleSearch.addEventListener("input", () => {
      renderMullyRulebook(ruleSearch.value);
    });
  }
  if (ruleClearBtn && ruleSearch) {
    ruleClearBtn.addEventListener("click", () => {
      ruleSearch.value = "";
      renderMullyRulebook("");
      ruleSearch.focus();
    });
  }
  if (chatForm && chatInput) {
    chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      chatInput.value = "";
      sendMullyPrompt(text);
    });
  }

  // First-time user welcome tour (non-intrusive slight delay)
  let seen = false;
  try {
    seen = localStorage.getItem(MULLY_SEEN_KEY) === "1";
  } catch {
    seen = true;
  }
  if (!seen) {
    setTimeout(() => {
      openMullyModal("tour");
    }, 900);
  }
}

// =========================================================================
// SUBTLE ROTATING GOLF QUOTE BAR
// =========================================================================
const GOLF_QUOTES = [
  { text: "Golf is a good walk spoiled.", author: "Mark Twain" },
  { text: "The most important shot in golf is the next one.", author: "Ben Hogan" },
  { text: "Golf is deceptively simple and endlessly complicated.", author: "Arnold Palmer" },
  { text: "If you drink, don't drive. Don't even putt.", author: "Dean Martin" },
  { text: "The uglier a man's legs are, the better he plays golf.", author: "H.G. Wells" },
  { text: "I have a tip that can take five strokes off anyone's game: it's called an eraser.", author: "Arnold Palmer" },
  { text: "Golf is a game in which you yell 'fore,' shoot six, and write down five.", author: "Paul Harvey" },
  { text: "Success in golf depends less on strength of body than upon strength of mind and character.", author: "Arnold Palmer" },
  { text: "If you watch a game, it's fun. If you play it, it's recreation. If you work at it, it's golf.", author: "Bob Hope" },
  { text: "It takes a lot of balls to golf the way I do.", author: "Clubhouse Wisdom" },
  { text: "Never throw a club farther than you are willing to walk.", author: "1st-Tee Proverb" },
  { text: "Pick up at Double Par and buy the next round at the 19th hole.", author: "Stroke Limit Golf" }
];

function initGolfQuoteBar() {
  const bar = document.getElementById("golf-quote-bar");
  const textEl = document.getElementById("golf-quote-text");
  const authorEl = document.getElementById("golf-quote-author");
  if (!bar || !textEl || !authorEl) return;

  let idx = Math.floor(Math.random() * GOLF_QUOTES.length);

  const renderQuote = (animate = false) => {
    const q = GOLF_QUOTES[idx % GOLF_QUOTES.length];
    if (animate) {
      bar.classList.add("is-fading");
      setTimeout(() => {
        textEl.textContent = q.text;
        authorEl.textContent = `- ${q.author}`;
        bar.classList.remove("is-fading");
      }, 180);
    } else {
      textEl.textContent = q.text;
      authorEl.textContent = `- ${q.author}`;
    }
  };

  const advance = () => {
    idx = (idx + 1) % GOLF_QUOTES.length;
    renderQuote(true);
  };

  renderQuote(false);
  let timer = setInterval(advance, 15000);

  const handleTap = () => {
    clearInterval(timer);
    advance();
    timer = setInterval(advance, 15000);
  };

  bar.addEventListener("click", handleTap);
  bar.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleTap();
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

// =========================================================================
// LIVE LOBBY, GUEST JOIN, WAITING ROOM, SCORE-EDIT LOCK & PASS LIFECYCLE
// =========================================================================

async function syncLiveRoomScores() {
  if (!liveRoom || !liveRoom.roomCode) return;
  const updated = {
    ...liveRoom,
    outingName: state.outingName,
    passType: resolvePassType(state),
    passUnlocked: Boolean(state.passUnlocked),
    passTier: state.passTier || null,
    sponsor: state.sponsor || null,
    teams: state.teams,
    honors: state.honors
  };
  liveRoom = await saveRoom(updated);
}

function applyIncomingRoomState(room) {
  if (!room || !room.roomCode) return;
  liveRoom = room;
  state.roomCode = room.roomCode;

  if (room.outingName) state.outingName = room.outingName;
  if (room.courseId) state.courseId = room.courseId;
  if (room.holesCount) state.holesCount = room.holesCount;
  if (room.startingHole) state.startingHole = room.startingHole;
  if (room.format) state.format = room.format;
  if (room.capRule) state.capRule = room.capRule;
  if (Array.isArray(room.pars) && room.pars.length === 18) state.pars = room.pars;
  if (room.sideGames) state.sideGames = { ...state.sideGames, ...room.sideGames };
  if (room.honors) state.honors = { ...state.honors, ...room.honors };
  if (room.passUnlocked) {
    state.passUnlocked = true;
    state.passTier = room.passTier || state.passTier || "outing";
  }
  if (room.sponsor) {
    state.sponsor = room.sponsor;
  }
  if (Array.isArray(room.teams) && room.teams.length > 0) {
    state.teams = room.teams;
  }
  if (room.startedAt) state.roundStartedAt = room.startedAt;
  if (room.completedAt) {
    state.roundCompletedAt = room.completedAt;
  } else if (room.status === "active") {
    state.roundCompletedAt = null;
  }
  saveState();

  // Auto-transition guest from Waiting Room into Live Scorecard the instant Host hits Start Round
  if (activeView === "guest-waiting" && room.status === "active") {
    showToast("Round started! Live scorecard is open.");
    switchView("score");
    return;
  }

  if (activeView === "outing") {
    renderHostLobbyCard();
    renderQrCode();
  } else if (activeView === "score") {
    renderScoreView();
  } else if (activeView === "board") {
    renderBoardView();
  } else if (activeView === "guest-join") {
    const titleEl = document.getElementById("guest-join-outing-title");
    if (titleEl && room.outingName) titleEl.textContent = room.outingName;
  } else if (activeView === "guest-waiting") {
    const titleEl = document.getElementById("waiting-outing-title");
    if (titleEl && room.outingName) titleEl.textContent = room.outingName;
  }
}

async function attachRoomSubscription(roomCode) {
  if (typeof liveRoomUnsub === "function") {
    liveRoomUnsub();
    liveRoomUnsub = null;
  }
  liveRoomUnsub = await subscribeToRoom(roomCode, (updatedRoom) => {
    applyIncomingRoomState(updatedRoom);
  });
}

async function ensureHostLobbyAndRender() {
  if (!liveRoom || !liveRoom.roomCode) {
    const courseName = resolveOutingCourseName(state);
    liveRoom = await createHostLobby(state, courseName);
    state.roomCode = liveRoom.roomCode;
    saveState();
    await attachRoomSubscription(liveRoom.roomCode);
    renderQrCode();
  }
  renderHostLobbyCard();
}

function renderHostLobbyCard() {
  const codeEl = document.getElementById("lobby-room-code");
  const badgeEl = document.getElementById("lobby-pass-badge");
  const syncEl = document.getElementById("lobby-sync-mode-pill");
  const countEl = document.getElementById("lobby-guest-count");
  const listEl = document.getElementById("lobby-guest-list");
  const startBtn = document.getElementById("btn-lobby-start-round");
  const statusCopy = document.getElementById("lobby-status-copy");
  if (!codeEl || !listEl) return;

  const room = liveRoom;
  if (!room) return;

  codeEl.textContent = room.roomCode;
  const passType = resolvePassType(state);
  const badge = getPassLifecycleBadge(passType, room.status);
  if (badgeEl) {
    badgeEl.textContent = badge.label;
    badgeEl.className = `live-pass-badge tone-${badge.tone}`;
  }
  if (syncEl) {
    syncEl.textContent = isFirebaseConfigured() ? "Firestore Live Sync" : "Local Sync Ready";
  }

  const guests = Array.isArray(room.guests) ? room.guests : [];
  if (countEl) countEl.textContent = String(guests.length);

  if (guests.length === 0) {
    listEl.innerHTML = `<div class="lobby-guest-empty">No guests scanned in yet. Have your crew scan the 1st-Tee QR code below.</div>`;
  } else {
    listEl.innerHTML = guests
      .map((g) => {
        const cartOpts = ["Cart 1", "Cart 2", "Cart 3", "Cart 4"]
          .map((c) => `<option value="${c}" ${g.cartGroup === c ? "selected" : ""}>${c}</option>`)
          .join("");
        const emailMeta = g.email ? ` · ${escapeHtml(g.email)}` : "";
        return `
          <div class="lobby-guest-row">
            <div class="lobby-guest-info">
              <strong>${escapeHtml(g.name)}</strong>
              <span class="lobby-guest-meta">HCP ${normalizeHandicap(g.handicap)}${emailMeta}</span>
            </div>
            <select class="lobby-cart-select" data-guest-cart="${escapeHtml(g.id)}" aria-label="Assign cart for ${escapeHtml(g.name)}">
              ${cartOpts}
            </select>
          </div>
        `;
      })
      .join("");
  }

  if (startBtn && statusCopy) {
    if (room.status === "active") {
      startBtn.textContent = "Round Active: Go to Live Scorecard";
      statusCopy.textContent = `Round started${room.startedAt ? ` at ${new Date(room.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}. All connected phones are live on the scorecard.`;
    } else if (room.status === "completed") {
      startBtn.textContent = "Round Completed: View 19th-Hole Report";
      statusCopy.textContent = "This outing has been finalized at the 19th-Hole Report.";
    } else {
      startBtn.textContent = "Start Round (Open Live Scorecard)";
      statusCopy.textContent = "Flash the QR code below so your group joins free on their phones. Assign carts as they arrive, then hit Start Round to open everyone's live scorecard.";
    }
  }
}

function renderBoardPassLifecycle() {
  const btn = document.getElementById("btn-finalize-19th-hole");
  const note = document.getElementById("board-pass-lifecycle-note");
  if (!btn || !note) return;

  if (!liveRoom || !liveRoom.roomCode) {
    btn.classList.add("hidden");
    note.classList.add("hidden");
    return;
  }

  const isHost = !liveRoom.hostDeviceId || liveRoom.hostDeviceId === currentDeviceId;
  const passType = liveRoom.passType || resolvePassType(state);
  const badge = getPassLifecycleBadge(passType, liveRoom.status);

  note.classList.remove("hidden");
  note.textContent = `${liveRoom.roomCode} · ${badge.label}${liveRoom.status === "completed" ? " · 19th-Hole Report Finalized" : ""}`;

  if (isHost && liveRoom.status !== "completed") {
    btn.classList.remove("hidden");
  } else {
    btn.classList.add("hidden");
  }
}

function bindLiveSyncEvents() {
  // Host Lobby: Start Round
  const startBtn = document.getElementById("btn-lobby-start-round");
  if (startBtn) {
    startBtn.addEventListener("click", async () => {
      if (liveRoom?.status === "completed") {
        switchView("board");
        return;
      }
      const courseName = resolveOutingCourseName(state);
      const code = liveRoom?.roomCode || state.roomCode || generateRoomCode();
      liveRoom = await startHostRound(code, state, courseName);
      state.roomCode = liveRoom.roomCode;
      state.roundStartedAt = liveRoom.startedAt || new Date().toISOString();
      state.roundCompletedAt = null;
      saveState();
      renderHostLobbyCard();
      renderRoundClockPills();
      startRoundClockTicker();
      showToast("Round started! All connected phones are now live.");
      switchView("score");
    });
  }

  // Host Lobby: Generate New Room Code
  const newCodeBtn = document.getElementById("btn-lobby-new-code");
  if (newCodeBtn) {
    newCodeBtn.addEventListener("click", async () => {
      state.roomCode = generateRoomCode();
      liveRoom = null;
      saveState();
      await ensureHostLobbyAndRender();
      renderQrCode();
      showToast(`New 1st-Tee Lobby created: ${liveRoom.roomCode}`);
    });
  }

  // Host Lobby: Assign guest cart pairings
  const guestListEl = document.getElementById("lobby-guest-list");
  if (guestListEl) {
    guestListEl.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-guest-cart]");
      if (!sel || !liveRoom?.roomCode) return;
      const updated = await assignGuestCart(liveRoom.roomCode, sel.dataset.guestCart, sel.value);
      if (updated) {
        liveRoom = updated;
        state.teams = updated.teams;
        saveState();
        renderHostLobbyCard();
        showToast(`Assigned to ${sel.value}.`);
      }
    });
  }

  // Guest Join Form (?join=SLG-XXXX)
  const guestForm = document.getElementById("form-guest-join");
  if (guestForm) {
    guestForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("input-guest-name");
      const emailInput = document.getElementById("input-guest-email");
      const hcpInput = document.getElementById("input-guest-hcp");
      const name = (nameInput?.value || "").trim();
      if (!name) {
        showToast("Please enter your name to join.");
        return;
      }
      const email = (emailInput?.value || "").trim();
      const handicap = Number(hcpInput?.value || 0);
      const roomCode = pendingGuestRoomCode || liveRoom?.roomCode || "SLG-0000";

      const { room } = await joinRoomAsGuest(roomCode, { name, email, handicap });
      applyIncomingRoomState(room);
      await attachRoomSubscription(room.roomCode);

      const waitCodeEl = document.getElementById("waiting-room-code");
      if (waitCodeEl) waitCodeEl.textContent = room.roomCode;
      const waitTitleEl = document.getElementById("waiting-outing-title");
      if (waitTitleEl) waitTitleEl.textContent = room.outingName || "1st-Tee Waiting Room";

      const emailBox = document.getElementById("waiting-optional-email-box");
      const emailSaved = document.getElementById("waiting-email-saved");
      if (email) {
        emailBox?.classList.add("hidden");
        emailSaved?.classList.remove("hidden");
      } else {
        emailBox?.classList.remove("hidden");
        emailSaved?.classList.add("hidden");
      }

      if (room.status === "active") {
        showToast(`Welcome, ${name}! Round is already live.`);
        switchView("score");
      } else {
        showToast(`You're in! Waiting on your Group Leader.`);
        switchView("guest-waiting");
      }
    });
  }

  // Guest Waiting Room optional email form
  const waitEmailForm = document.getElementById("form-waiting-email");
  if (waitEmailForm) {
    waitEmailForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const inp = document.getElementById("input-waiting-email");
      const email = (inp?.value || "").trim();
      if (!email || !liveRoom?.roomCode) return;
      await updateGuestEmail(liveRoom.roomCode, email);
      document.getElementById("waiting-optional-email-box")?.classList.add("hidden");
      document.getElementById("waiting-email-saved")?.classList.remove("hidden");
      showToast("Recap email saved!");
    });
  }

  // 19th-Hole Finalize Button
  const finalizeBtn = document.getElementById("btn-finalize-19th-hole");
  if (finalizeBtn) {
    finalizeBtn.addEventListener("click", async () => {
      if (!liveRoom?.roomCode) return;
      const courseName = resolveOutingCourseName(state);
      liveRoom = await completeHostRound(liveRoom.roomCode, state, courseName);
      state.roundCompletedAt = liveRoom?.completedAt || new Date().toISOString();
      saveState();
      renderBoardPassLifecycle();
      renderRoundClockPills();
      if (isSeasonPassMember()) {
        const res = archiveCurrentRoundToSeasonLog({ silent: true });
        if (res.saved) {
          showToast("19th-Hole Report finalized & saved to My Season Log!");
          return;
        }
      }
      showToast("19th-Hole Report finalized! Single-Round Pass completed.");
    });
  }

  bindSeasonLogEvents();
}

async function initGuestJoinScreen(roomCode) {
  const codeEl = document.getElementById("guest-join-room-code");
  if (codeEl) codeEl.textContent = roomCode;
  const existing = await fetchRoom(roomCode);
  if (existing) {
    liveRoom = existing;
    const titleEl = document.getElementById("guest-join-outing-title");
    if (titleEl && existing.outingName) titleEl.textContent = existing.outingName;
  }
  await attachRoomSubscription(roomCode);
}

// =========================================================
// MY SEASON LOG & AUTOMATIC SLG HANDICAP INDEX (YEAR-PASS PERK)
// =========================================================
const SEASON_LOG_KEY = "slg_season_log_v1";
let seasonLogSelectedYear = null;
const expandedSeasonRoundIds = new Set();

function isSeasonPassMember() {
  return Boolean(state.passUnlocked && state.passTier === "season");
}

function loadSeasonLog() {
  try {
    const raw = localStorage.getItem(SEASON_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r === "object" && typeof r.grossTotal === "number")
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
  } catch {
    return [];
  }
}

function saveSeasonLog(entries) {
  try {
    localStorage.setItem(SEASON_LOG_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function calcSlgIndexFromList(rounds) {
  if (!Array.isArray(rounds) || rounds.length === 0) return null;
  const recent = rounds.slice(0, 20);
  const diffs = recent
    .map((r) => {
      if (typeof r.courseRating === "number" && typeof r.slope === "number" && r.slope > 0) {
        return ((r.grossTotal - r.courseRating) * 113) / r.slope;
      }
      return r.grossTotal - (r.parTotal || 72);
    })
    .sort((a, b) => a - b);

  const count = diffs.length;
  let take = 1;
  if (count >= 20) take = 8;
  else if (count === 19) take = 7;
  else if (count >= 17) take = 6;
  else if (count >= 15) take = 5;
  else if (count >= 12) take = 4;
  else if (count >= 9) take = 3;
  else if (count >= 6) take = 2;

  const best = diffs.slice(0, take);
  const avg = best.reduce((acc, v) => acc + v, 0) / best.length;
  const rawIndex = avg * 0.96;
  const clamped = Math.max(0.0, Math.min(54.0, rawIndex));
  return Math.round(clamped * 10) / 10;
}

function computeSlgHandicapIndex(rounds) {
  const index = calcSlgIndexFromList(rounds);
  if (index === null) {
    return { index: null, previousIndex: null, delta: null };
  }
  const previousIndex = rounds.length >= 2 ? calcSlgIndexFromList(rounds.slice(1)) : null;
  const delta = previousIndex !== null ? Math.round((index - previousIndex) * 10) / 10 : null;
  return { index, previousIndex, delta };
}

function prefillHostHandicapFromSeasonLog() {
  if (!isSeasonPassMember()) return;
  if (!state?.teams?.[0]) return;
  if (hasRecordedScores(state)) return;
  if (normalizeHandicap(state.teams[0].handicap) > 0) return;
  const rounds = loadSeasonLog();
  const { index } = computeSlgHandicapIndex(rounds);
  if (index !== null) {
    state.teams[0].handicap = Math.round(index);
  }
}

function buildSeasonRoundSnapshot() {
  const holesCount = state.holesCount || 18;
  const teams = Array.isArray(state.teams) ? state.teams : [];
  if (!teams.length) return null;

  // Pick the first team/player that has at least one recorded score
  let primaryTeam = null;
  for (const t of teams) {
    const hasScore = Object.values(t.scores || {}).some((v) => v !== "" && v !== null && v !== undefined && Number(v) > 0);
    if (hasScore) {
      primaryTeam = t;
      break;
    }
  }
  if (!primaryTeam) return null;

  const hcp = normalizeHandicap(primaryTeam.handicap);
  const holes = [];
  let parTotal = 0;
  let grossTotal = 0;
  let netTotal = 0;
  let holesPlayed = 0;

  for (let h = 1; h <= holesCount; h += 1) {
    const par = state.pars[h - 1] || 4;
    const si = getHoleStrokeIndex(state, h);
    const strokesRec = getStrokesReceived(hcp, si);
    const ev = evaluateHoleScore(primaryTeam.scores[h], par, state.capRule);
    if (ev.entered) {
      const gross = ev.effective;
      const net = Math.max(1, gross - strokesRec);
      parTotal += par;
      grossTotal += gross;
      netTotal += net;
      holesPlayed += 1;
      holes.push({ hole: h, par, si, gross, net });
    } else {
      holes.push({ hole: h, par, si, gross: null, net: null });
    }
  }

  if (holesPlayed === 0) return null;

  const now = new Date();
  const course = typeof getActiveCourse === "function" ? getActiveCourse() : null;
  const clockStats = getRoundClockStats();
  return {
    id: `slg_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
    date: now.toISOString(),
    year: now.getFullYear(),
    courseName: resolveOutingCourseName(state),
    parTotal,
    strokeLimitLabel: CAP_RULES[state.capRule]?.shortLabel || "Double Par",
    playerName: primaryTeam.name || "Player 1",
    handicap: hcp,
    grossTotal,
    netTotal,
    toParGross: grossTotal - parTotal,
    toParNet: netTotal - parTotal,
    holesPlayed,
    durationMinutes: clockStats ? clockStats.elapsedMinutes : null,
    durationFormatted: clockStats ? clockStats.durationFormatted : "",
    courseRating: typeof course?.courseRating === "number" ? course.courseRating : null,
    slope: typeof course?.slope === "number" ? course.slope : null,
    holes
  };
}

function archiveCurrentRoundToSeasonLog({ silent = false } = {}) {
  if (!isSeasonPassMember()) {
    if (!silent) {
      openPassModal();
      showToast("My Season Log & SLG Handicap Index are included with the Year Pass ($39/yr).");
    }
    return { saved: false, reason: "gated" };
  }

  const snapshot = buildSeasonRoundSnapshot();
  if (!snapshot) {
    if (!silent) {
      showToast("Enter at least one hole score before saving to My Season Log.");
    }
    return { saved: false, reason: "empty" };
  }

  const existing = loadSeasonLog();
  const latest = existing[0];
  const isRecentDuplicate =
    latest &&
    latest.courseName === snapshot.courseName &&
    latest.playerName === snapshot.playerName &&
    latest.grossTotal === snapshot.grossTotal &&
    latest.netTotal === snapshot.netTotal &&
    Math.abs(new Date(snapshot.date).getTime() - new Date(latest.date).getTime()) < 5 * 60 * 1000;

  if (isRecentDuplicate) {
    existing[0] = { ...snapshot, id: latest.id };
  } else {
    existing.unshift(snapshot);
  }

  saveSeasonLog(existing);
  const { index } = computeSlgHandicapIndex(existing);
  if (!silent) {
    const hcpMsg = index !== null ? ` SLG HCP: ${index.toFixed(1)}` : "";
    showToast(`Round saved to My Season Log!${hcpMsg}`);
  }
  return { saved: true, snapshot, index };
}

function formatSeasonDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return iso || "";
  }
}

function renderSeasonMiniScorecard(round) {
  const holes = Array.isArray(round.holes) ? round.holes : [];
  if (!holes.length) return `<p class="muted-copy">No hole-by-hole data saved.</p>`;

  let html = `<div class="table-scroll"><table class="season-mini-card-table"><thead><tr><th class="sticky-col">Hole</th>`;
  holes.forEach((h) => {
    html += `<th>${h.hole}</th>`;
  });
  html += `<th>TOT</th></tr></thead><tbody>`;

  html += `<tr><td class="sticky-col">Par</td>`;
  holes.forEach((h) => {
    html += `<td>${h.par}</td>`;
  });
  html += `<td><strong>${round.parTotal}</strong></td></tr>`;

  html += `<tr><td class="sticky-col">SI</td>`;
  holes.forEach((h) => {
    html += `<td>${h.si ?? "-"}</td>`;
  });
  html += `<td>-</td></tr>`;

  html += `<tr><td class="sticky-col">Gross</td>`;
  holes.forEach((h) => {
    const cls = h.gross !== null && h.gross < h.par ? "cell-under" : "";
    html += `<td class="${cls}">${h.gross !== null ? h.gross : "-"}</td>`;
  });
  html += `<td><strong>${round.grossTotal}</strong></td></tr>`;

  html += `<tr><td class="sticky-col">Net</td>`;
  holes.forEach((h) => {
    const cls = h.net !== null && h.net < h.par ? "cell-under" : "";
    html += `<td class="${cls}">${h.net !== null ? h.net : "-"}</td>`;
  });
  html += `<td><strong>${round.netTotal}</strong></td></tr>`;

  html += `</tbody></table></div>`;
  return html;
}

function renderSeasonLogView() {
  renderTopBar();
  const isMember = isSeasonPassMember();
  const gateCard = document.getElementById("season-log-gate-card");
  const memberContent = document.getElementById("season-log-member-content");
  const badge = document.getElementById("season-log-member-badge");

  if (badge) {
    badge.textContent = isMember ? "Year Pass Active" : "Year-Pass Perk";
  }

  if (!isMember) {
    gateCard?.classList.remove("hidden");
    memberContent?.classList.add("hidden");
    return;
  }

  gateCard?.classList.add("hidden");
  memberContent?.classList.remove("hidden");

  const allRounds = loadSeasonLog();
  const currentYear = new Date().getFullYear();
  const yearsSet = new Set([currentYear]);
  allRounds.forEach((r) => {
    const yr = Number(r.year) || new Date(r.date).getFullYear();
    if (yr) yearsSet.add(yr);
  });
  const years = Array.from(yearsSet).sort((a, b) => b - a);
  if (!seasonLogSelectedYear || !yearsSet.has(seasonLogSelectedYear)) {
    seasonLogSelectedYear = currentYear;
  }

  const yearSelect = document.getElementById("season-log-year-filter");
  if (yearSelect) {
    yearSelect.innerHTML = years
      .map((y) => `<option value="${y}"${y === seasonLogSelectedYear ? " selected" : ""}>${y}</option>`)
      .join("");
  }

  // Live SLG Handicap Index (computed from all saved rounds, most recent 20)
  const hcpStats = computeSlgHandicapIndex(allRounds);
  const hcpValEl = document.getElementById("stat-slg-hcp");
  const hcpTrendEl = document.getElementById("stat-slg-hcp-trend");
  if (hcpValEl) {
    hcpValEl.textContent = hcpStats.index !== null ? hcpStats.index.toFixed(1) : "-";
  }
  if (hcpTrendEl) {
    hcpTrendEl.classList.remove("is-down", "is-up");
    if (hcpStats.delta !== null && hcpStats.delta !== 0) {
      const isDown = hcpStats.delta < 0;
      hcpTrendEl.textContent = isDown
        ? `↓ ${hcpStats.delta.toFixed(1)}`
        : `↑ +${hcpStats.delta.toFixed(1)}`;
      hcpTrendEl.classList.add(isDown ? "is-down" : "is-up");
    } else {
      hcpTrendEl.textContent = hcpStats.index !== null ? "Live" : "";
    }
  }

  // Filtered year stats
  const yearRounds = allRounds.filter((r) => (Number(r.year) || new Date(r.date).getFullYear()) === seasonLogSelectedYear);
  const roundsCount = yearRounds.length;
  const avgGross = roundsCount ? (yearRounds.reduce((s, r) => s + r.grossTotal, 0) / roundsCount).toFixed(1) : "-";
  const avgNet = roundsCount ? (yearRounds.reduce((s, r) => s + r.netTotal, 0) / roundsCount).toFixed(1) : "-";
  const bestRound = roundsCount ? Math.min(...yearRounds.map((r) => r.grossTotal)) : "-";

  const elCount = document.getElementById("stat-rounds-played");
  const elAvgG = document.getElementById("stat-avg-gross");
  const elAvgN = document.getElementById("stat-avg-net");
  const elBest = document.getElementById("stat-best-round");
  if (elCount) elCount.textContent = String(roundsCount);
  if (elAvgG) elAvgG.textContent = String(avgGross);
  if (elAvgN) elAvgN.textContent = String(avgNet);
  if (elBest) elBest.textContent = String(bestRound);

  const listEl = document.getElementById("season-log-list");
  if (!listEl) return;

  if (roundsCount === 0) {
    listEl.innerHTML = `
      <div class="card" style="text-align:center;padding:24px 18px;">
        <div class="card-kicker">${seasonLogSelectedYear} SEASON</div>
        <h3 class="card-title" style="margin:6px 0;">No Rounds Logged Yet</h3>
        <p class="muted-copy" style="margin-bottom:14px;">Finish a round and tap <strong>Save to Season Log</strong> on the Leaderboard (or <strong>Finalize 19th-Hole Report</strong>) to archive it here automatically.</p>
        <button type="button" class="btn btn-primary" id="btn-season-empty-to-score">Open Scorecard</button>
      </div>
    `;
    document.getElementById("btn-season-empty-to-score")?.addEventListener("click", () => switchView("score"));
    return;
  }

  listEl.innerHTML = yearRounds
    .map((r) => {
      const expanded = expandedSeasonRoundIds.has(r.id);
      const toParCls = r.toParGross < 0 ? "score-under" : r.toParGross > 0 ? "score-over" : "score-even";
      const toParLabel = formatToPar(r.toParGross);
      const netToParLabel = formatToPar(r.toParNet);
      return `
        <article class="card season-round-card${expanded ? " is-expanded" : ""}" data-round-id="${escapeHtml(r.id)}">
          <button type="button" class="season-round-summary-btn" data-toggle-round="${escapeHtml(r.id)}" aria-expanded="${expanded}">
            <div class="season-round-meta">
              <div class="season-round-date-row">
                <span>${escapeHtml(formatSeasonDate(r.date))}</span>
                <span class="season-cap-pill">${escapeHtml(r.strokeLimitLabel || "Double Par")}</span>
                ${r.durationFormatted ? `<span class="season-duration-pill">⏱ ${escapeHtml(r.durationFormatted)}</span>` : ""}
              </div>
              <div class="season-round-course">${escapeHtml(r.courseName || "Golf Course")}</div>
              <div class="season-round-player">${escapeHtml(r.playerName || "Player 1")}${r.handicap > 0 ? ` · HCP ${r.handicap}` : ""}</div>
            </div>
            <div class="season-round-scores">
              <div class="season-score-col">
                <div class="season-score-main">${r.grossTotal} <span class="${toParCls}" style="font-size:0.84rem;">(${toParLabel})</span></div>
                <div class="season-score-sub">Net ${r.netTotal} (${netToParLabel})</div>
              </div>
              <span class="season-chevron" aria-hidden="true">&#9662;</span>
            </div>
          </button>
          ${
            expanded
              ? `<div class="season-round-detail">
                  ${renderSeasonMiniScorecard(r)}
                  <div class="season-round-detail-footer">
                    <span class="muted-copy" style="font-size:0.74rem;">Par ${r.parTotal} · ${r.holesPlayed || r.holes?.length || 18} Holes</span>
                    <button type="button" class="season-delete-btn" data-delete-round="${escapeHtml(r.id)}">Delete Round</button>
                  </div>
                </div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-toggle-round]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.toggleRound;
      if (expandedSeasonRoundIds.has(id)) {
        expandedSeasonRoundIds.delete(id);
      } else {
        expandedSeasonRoundIds.add(id);
      }
      renderSeasonLogView();
    });
  });

  listEl.querySelectorAll("[data-delete-round]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.deleteRound;
      if (!window.confirm("Remove this round from your Season Log?")) return;
      const updated = loadSeasonLog().filter((r) => r.id !== id);
      expandedSeasonRoundIds.delete(id);
      saveSeasonLog(updated);
      renderSeasonLogView();
      showToast("Round removed from Season Log.");
    });
  });
}

function exportSeasonLogCsv() {
  if (!isSeasonPassMember()) {
    openPassModal();
    return;
  }
  const allRounds = loadSeasonLog();
  const year = seasonLogSelectedYear || new Date().getFullYear();
  const rows = allRounds.filter((r) => (Number(r.year) || new Date(r.date).getFullYear()) === year);
  if (!rows.length) {
    showToast(`No rounds to export for ${year}.`);
    return;
  }

  const headers = [
    "Date",
    "Course",
    "Player",
    "HCP",
    "Stroke Cap",
    "Par",
    "Gross",
    "To Par (Gross)",
    "Net",
    "To Par (Net)",
    "Duration",
    ...Array.from({ length: 18 }, (_, i) => `H${i + 1}`)
  ];

  const csvEscape = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [headers.join(",")];
  rows.forEach((r) => {
    const holeScores = Array.from({ length: 18 }, (_, i) => {
      const h = (r.holes || []).find((x) => x.hole === i + 1);
      return h && h.gross !== null ? h.gross : "";
    });
    const line = [
      (r.date || "").slice(0, 10),
      r.courseName,
      r.playerName,
      r.handicap,
      r.strokeLimitLabel,
      r.parTotal,
      r.grossTotal,
      r.toParGross,
      r.netTotal,
      r.toParNet,
      r.durationFormatted || "",
      ...holeScores
    ].map(csvEscape);
    lines.push(line.join(","));
  });

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `stroke-limit-season-log-${year}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Exported ${rows.length} round${rows.length === 1 ? "" : "s"} to CSV.`);
}

function bindSeasonLogEvents() {
  document.getElementById("btn-home-open-season-log")?.addEventListener("click", () => switchView("season-log"));
  document.getElementById("btn-board-open-season-log")?.addEventListener("click", () => switchView("season-log"));
  document.getElementById("btn-season-log-back")?.addEventListener("click", () => switchView("home"));
  document.getElementById("btn-season-log-to-board")?.addEventListener("click", () => switchView("board"));
  document.getElementById("btn-season-log-unlock")?.addEventListener("click", openPassModal);
  document.getElementById("btn-save-season-log")?.addEventListener("click", () => {
    archiveCurrentRoundToSeasonLog({ silent: false });
  });
  document.getElementById("btn-export-season-csv")?.addEventListener("click", exportSeasonLogCsv);
  document.getElementById("season-log-year-filter")?.addEventListener("change", (e) => {
    seasonLogSelectedYear = Number(e.target.value) || new Date().getFullYear();
    renderSeasonLogView();
  });
}

function formatRoundDuration(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

function ensureLocalRoundStarted() {
  if (!liveRoom?.startedAt && !state.roundStartedAt) {
    state.roundStartedAt = new Date().toISOString();
    state.roundCompletedAt = null;
    startRoundClockTicker();
  }
}

function getCurrentPaceHole() {
  const holesCount = state.holesCount || 18;
  let maxScored = 0;
  (state.teams || []).forEach((t) => {
    Object.keys(t.scores || {}).forEach((k) => {
      const hNum = Number(k);
      const val = t.scores[k];
      if (Number.isFinite(hNum) && val !== "" && val !== null && val !== undefined) {
        if (hNum > maxScored) maxScored = hNum;
      }
    });
  });
  return Math.max(1, Math.min(holesCount, Math.max(state.activeHole || 1, maxScored)));
}

function getRoundClockStats() {
  const startedAt = liveRoom?.startedAt || state.roundStartedAt || null;
  if (!startedAt) return null;

  const completedAt = liveRoom?.completedAt || state.roundCompletedAt || null;
  const isCompleted = liveRoom?.status === "completed" || Boolean(completedAt);
  const startMs = new Date(startedAt).getTime();
  const endMs = completedAt ? new Date(completedAt).getTime() : Date.now();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

  const elapsedMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
  const durationFormatted = formatRoundDuration(elapsedMinutes);
  const paceHole = isCompleted ? (state.holesCount || 18) : getCurrentPaceHole();
  const targetMinutes = Math.round(paceHole * PACE_MINUTES_PER_HOLE);
  const deltaMinutes = elapsedMinutes - targetMinutes;
  const isBehind = deltaMinutes > 0;

  let pillText = "";
  let toneClass = "pace-on";
  if (isCompleted) {
    pillText = `⏱ ${durationFormatted} · FINAL`;
    toneClass = "pace-done";
  } else if (!isBehind) {
    const deltaTag = deltaMinutes === 0 ? "E" : `${deltaMinutes}m`;
    pillText = `⏱ ${durationFormatted} · ON PACE (${deltaTag})`;
    toneClass = "pace-on";
  } else {
    pillText = `⏱ ${durationFormatted} · +${deltaMinutes}m`;
    toneClass = "pace-behind";
  }

  let startTimeStr = "";
  try {
    startTimeStr = new Date(startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    startTimeStr = startedAt;
  }
  const paceSummary =
    deltaMinutes === 0
      ? "Right on 4:00 pace"
      : deltaMinutes < 0
        ? `${Math.abs(deltaMinutes)}m ahead of 4:00 pace`
        : `${deltaMinutes}m behind 4:00 pace`;
  const toastText = `Started ${startTimeStr} · Elapsed ${durationFormatted} (Hole ${paceHole}) · ${paceSummary}. Marshall-proof pace receipt!`;

  return {
    startedAt,
    completedAt,
    isCompleted,
    elapsedMinutes,
    durationFormatted,
    paceHole,
    targetMinutes,
    deltaMinutes,
    isBehind,
    pillText,
    toneClass,
    toastText
  };
}

function renderRoundClockPills() {
  const stats = getRoundClockStats();
  ["score-round-clock-pill", "board-round-clock-pill"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (!stats) {
      el.classList.add("hidden");
      return;
    }
    el.textContent = stats.pillText;
    el.className = `round-clock-pill ${stats.toneClass}`;
  });
}

function startRoundClockTicker() {
  if (roundClockInterval) clearInterval(roundClockInterval);
  roundClockInterval = setInterval(() => {
    const stats = getRoundClockStats();
    if (!stats || stats.isCompleted) {
      renderRoundClockPills();
      return;
    }
    renderRoundClockPills();
  }, 30000);
}

function bindRoundClockEvents() {
  ["score-round-clock-pill", "board-round-clock-pill"].forEach((id) => {
    document.getElementById(id)?.addEventListener("click", () => {
      const stats = getRoundClockStats();
      if (stats) showToast(stats.toastText);
    });
  });
}

// Boot with smart auto-routing:
// - ?join=SLG-XXXX -> Guest 1st-Tee Join Screen ("guest-join")
// - Cold visitors / SEO shoppers -> Clubhouse Homepage ("home")
// - Returning mid-round golfers (1+ recorded score) or legacy ?join= / ?pass= / ?event= arrivals -> Scorecard ("score")
const urlFlags = handleIncomingUrlParams();
prefillHostHandicapFromSeasonLog();
bindEvents();
bindLiveSyncEvents();
bindRoundClockEvents();
startRoundClockTicker();
const initialView = urlFlags.hadLiveRoomJoin
  ? "guest-join"
  : urlFlags.hadJoinParam || urlFlags.hadPassParam || urlFlags.hadEventParam || hasRecordedScores(state)
    ? "score"
    : "home";
switchView(initialView, { scroll: false });
if (urlFlags.hadLiveRoomJoin && pendingGuestRoomCode) {
  initGuestJoinScreen(pendingGuestRoomCode);
}
renderVoucherPreview();
updatePwaInstallUi();

// GHL Affiliate Manager am_id pass-through (persists ?am_id=... and appends to join.strokelimit.com & Season Pass links)
(function initAffiliateAmIdPassthrough() {
  try {
    const stored = getStoredAmId();
    if (!stored) return;
    document
      .querySelectorAll(
        'a[href*="join.strokelimit.com"], #btn-home-checkout-season, #btn-home-checkout-regular, #btn-board-tournament-season, #btn-voucher-buy-pass, #btn-checkout-season, #btn-upgrade-season-link'
      )
      .forEach((a) => {
        if (a && a.href && a.href !== "#" && !a.href.endsWith("#")) {
          a.href = appendAmIdToUrl(a.href);
        }
      });
  } catch (_) {}
})();
