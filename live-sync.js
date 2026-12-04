// Stroke Limit Golf - Live Lobby, Guest Join, Score-Edit Lock, Pass Lifecycle & GHL Webhook Bridge
// Uses Firebase Firestore Web v10 CDN when window.SLG_FIREBASE_CONFIG is configured,
// with a seamless localStorage + BroadcastChannel fallback for instant local testing.

const DEVICE_ID_KEY = "slg_device_id_v1";
const ROOM_PREFIX = "slg_live_room_v1_";
const CHANNEL_NAME = "slg_live_lobby_v1";
const FIRESTORE_COLLECTION = "slg_outings";
const FIREBASE_APP_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
const FIREBASE_FS_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let firestoreCtxPromise = null;
let broadcastChannel = null;

function getBroadcastChannel() {
  if (broadcastChannel) return broadcastChannel;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      broadcastChannel = null;
    }
  }
  return broadcastChannel;
}

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      const rand = Math.random().toString(36).slice(2, 10);
      id = `dev_${Date.now().toString(36)}_${rand}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function generateRoomCode() {
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `SLG-${digits}`;
}

export function isRoomCode(value) {
  return /^SLG-[A-Z0-9]{4,6}$/i.test(String(value || "").trim());
}

export function normalizeRoomCode(value) {
  return String(value || "").trim().toUpperCase();
}

export function buildRoomJoinUrl(roomCode) {
  const code = normalizeRoomCode(roomCode);
  const isLocal =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.protocol === "file:";
  const base = isLocal
    ? `${window.location.origin}${window.location.pathname}`
    : "https://strokelimit.com/";
  return `${base}?join=${encodeURIComponent(code)}`;
}

export function resolvePassType(state) {
  if (!state || !state.passUnlocked) return "free_trial";
  if (state.passTier === "season") return "season";
  if (state.passTier === "tournament") return "tournament";
  return "single_round";
}

export function getPassLifecycleBadge(passType, status) {
  if (passType === "season") {
    return { label: "Year Pass Active", tone: "gold" };
  }
  if (passType === "tournament") {
    return { label: "Tournament Pass", tone: "emerald" };
  }
  if (passType === "single_round") {
    if (status === "completed") {
      return { label: "Single-Round Pass Completed", tone: "muted" };
    }
    return { label: "Single-Round Pass Active", tone: "emerald" };
  }
  return { label: "Free Trial (Holes 1-3)", tone: "muted" };
}

export function canEditTeamScore(liveRoom, team, currentDeviceId = getDeviceId()) {
  if (!liveRoom || !liveRoom.roomCode) return true;
  if (liveRoom.hostDeviceId && currentDeviceId === liveRoom.hostDeviceId) return true;
  if (team && team.ownerDeviceId && currentDeviceId === team.ownerDeviceId) return true;
  return false;
}

export function isFirebaseConfigured() {
  const cfg = typeof window !== "undefined" ? window.SLG_FIREBASE_CONFIG : null;
  return Boolean(cfg && typeof cfg === "object" && cfg.apiKey && cfg.projectId);
}

async function getFirestoreContext() {
  if (!isFirebaseConfigured()) return null;
  if (!firestoreCtxPromise) {
    firestoreCtxPromise = (async () => {
      try {
        const [appMod, fsMod] = await Promise.all([
          import(FIREBASE_APP_CDN),
          import(FIREBASE_FS_CDN)
        ]);
        const app = appMod.getApps().length
          ? appMod.getApps()[0]
          : appMod.initializeApp(window.SLG_FIREBASE_CONFIG);
        const db = fsMod.getFirestore(app);
        return { db, fs: fsMod };
      } catch (err) {
        console.warn("[SLG LiveSync] Firestore CDN load failed, falling back to local sync:", err);
        return null;
      }
    })();
  }
  return firestoreCtxPromise;
}

function readLocalRoom(roomCode) {
  try {
    const raw = localStorage.getItem(ROOM_PREFIX + normalizeRoomCode(roomCode));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLocalRoom(roomData) {
  const code = normalizeRoomCode(roomData.roomCode);
  const payload = { ...roomData, roomCode: code, updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(ROOM_PREFIX + code, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
  const ch = getBroadcastChannel();
  if (ch) {
    try {
      ch.postMessage({ type: "room_update", roomCode: code, data: payload });
    } catch {
      // Ignore closed channel
    }
  }
  return payload;
}

export async function saveRoom(roomData) {
  const saved = writeLocalRoom(roomData);
  const ctx = await getFirestoreContext();
  if (ctx) {
    try {
      const ref = ctx.fs.doc(ctx.db, FIRESTORE_COLLECTION, saved.roomCode);
      await ctx.fs.setDoc(ref, saved, { merge: true });
    } catch (err) {
      console.warn("[SLG LiveSync] Firestore write failed (local copy saved):", err);
    }
  }
  return saved;
}

export async function fetchRoom(roomCode) {
  const code = normalizeRoomCode(roomCode);
  const ctx = await getFirestoreContext();
  if (ctx) {
    try {
      const ref = ctx.fs.doc(ctx.db, FIRESTORE_COLLECTION, code);
      const snap = await ctx.fs.getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        writeLocalRoom(data);
        return data;
      }
    } catch (err) {
      console.warn("[SLG LiveSync] Firestore fetch failed, using local fallback:", err);
    }
  }
  return readLocalRoom(code);
}

export async function subscribeToRoom(roomCode, onUpdate) {
  const code = normalizeRoomCode(roomCode);
  let unsubFirestore = null;

  const ctx = await getFirestoreContext();
  if (ctx) {
    try {
      const ref = ctx.fs.doc(ctx.db, FIRESTORE_COLLECTION, code);
      unsubFirestore = ctx.fs.onSnapshot(ref, (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          try {
            localStorage.setItem(ROOM_PREFIX + code, JSON.stringify(data));
          } catch {
            // ignore
          }
          onUpdate(data);
        }
      });
    } catch (err) {
      console.warn("[SLG LiveSync] Firestore subscribe failed, using local fallback:", err);
    }
  }

  const ch = getBroadcastChannel();
  const handleChannelMsg = (evt) => {
    if (evt?.data?.type === "room_update" && normalizeRoomCode(evt.data.roomCode) === code) {
      onUpdate(evt.data.data);
    }
  };
  if (ch) {
    ch.addEventListener("message", handleChannelMsg);
  }

  const handleStorage = (evt) => {
    if (evt.key === ROOM_PREFIX + code && evt.newValue) {
      try {
        onUpdate(JSON.parse(evt.newValue));
      } catch {
        // ignore
      }
    }
  };
  window.addEventListener("storage", handleStorage);

  // Initial local emit if present
  const existing = readLocalRoom(code);
  if (existing) {
    onUpdate(existing);
  }

  return () => {
    if (typeof unsubFirestore === "function") unsubFirestore();
    if (ch) ch.removeEventListener("message", handleChannelMsg);
    window.removeEventListener("storage", handleStorage);
  };
}

export async function createHostLobby(outingState, courseName) {
  const hostDeviceId = getDeviceId();
  const roomCode = outingState.roomCode && isRoomCode(outingState.roomCode)
    ? normalizeRoomCode(outingState.roomCode)
    : generateRoomCode();

  const existing = await fetchRoom(roomCode);
  const roomData = {
    roomCode,
    hostDeviceId: existing?.hostDeviceId || hostDeviceId,
    status: existing?.status || "lobby",
    startedAt: existing?.startedAt || null,
    completedAt: existing?.completedAt || null,
    passType: resolvePassType(outingState),
    outingName: outingState.outingName || "Saturday Morning Scramble",
    courseId: outingState.courseId,
    courseName: courseName || outingState.customCourseName || "Downriver Golf Course",
    customCourseName: outingState.customCourseName || "",
    holesCount: outingState.holesCount || 18,
    startingHole: outingState.startingHole || 1,
    format: outingState.format || "scramble",
    capRule: outingState.capRule || "double_par",
    pars: Array.isArray(outingState.pars) ? outingState.pars : [],
    sideGames: outingState.sideGames || {},
    honors: outingState.honors || { ctp: {}, longDrive: {} },
    passUnlocked: Boolean(outingState.passUnlocked),
    passTier: outingState.passTier || null,
    sponsor: outingState.sponsor || existing?.sponsor || null,
    teams: Array.isArray(outingState.teams) ? outingState.teams : [],
    guests: Array.isArray(existing?.guests) ? existing.guests : [],
    createdAt: existing?.createdAt || new Date().toISOString()
  };

  return saveRoom(roomData);
}

export async function joinRoomAsGuest(roomCode, { name, email = "", handicap = 0 }) {
  const code = normalizeRoomCode(roomCode);
  const deviceId = getDeviceId();
  const cleanName = String(name || "").trim().slice(0, 32);
  const cleanEmail = String(email || "").trim().toLowerCase().slice(0, 120);
  const cleanHcp = Math.max(0, Math.min(54, Math.round(Number(handicap) || 0)));

  let room = await fetchRoom(code);
  if (!room) {
    // Allow graceful local testing even if guest opens ?join=SLG-XXXX before host syncs
    room = {
      roomCode: code,
      hostDeviceId: "host_pending",
      status: "lobby",
      startedAt: null,
      completedAt: null,
      passType: "free_trial",
      outingName: "Live 1st-Tee Outing",
      courseId: "downriver",
      courseName: "Downriver Golf Course",
      holesCount: 18,
      startingHole: 1,
      format: "individual",
      capRule: "double_par",
      pars: [],
      sideGames: { skins: true, skinsCarryOver: true, ctp: true, longDrive: true },
      honors: { ctp: {}, longDrive: {} },
      passUnlocked: false,
      passTier: null,
      teams: [],
      guests: [],
      createdAt: new Date().toISOString()
    };
  }

  const guests = Array.isArray(room.guests) ? [...room.guests] : [];
  const teams = Array.isArray(room.teams) ? [...room.teams] : [];
  const existingGuestIdx = guests.findIndex((g) => g.ownerDeviceId === deviceId);

  const guestRecord = {
    id: existingGuestIdx >= 0 ? guests[existingGuestIdx].id : `guest_${deviceId.slice(-6)}`,
    name: cleanName,
    email: cleanEmail || (existingGuestIdx >= 0 ? guests[existingGuestIdx].email : ""),
    handicap: cleanHcp,
    ownerDeviceId: deviceId,
    cartGroup: existingGuestIdx >= 0 ? guests[existingGuestIdx].cartGroup || "Cart 1" : "Cart 1",
    joinedAt: existingGuestIdx >= 0 ? guests[existingGuestIdx].joinedAt : new Date().toISOString()
  };

  if (existingGuestIdx >= 0) {
    guests[existingGuestIdx] = guestRecord;
  } else {
    guests.push(guestRecord);
  }

  // Ensure guest has a matching team/player entry on the scorecard with ownerDeviceId
  const existingTeamIdx = teams.findIndex((t) => t.ownerDeviceId === deviceId);
  if (existingTeamIdx >= 0) {
    teams[existingTeamIdx] = {
      ...teams[existingTeamIdx],
      name: cleanName,
      handicap: cleanHcp,
      email: guestRecord.email,
      cartGroup: guestRecord.cartGroup
    };
  } else {
    teams.push({
      id: `team_${deviceId.slice(-6)}_${Date.now().toString(36).slice(-3)}`,
      name: cleanName,
      members: guestRecord.cartGroup,
      handicap: cleanHcp,
      email: guestRecord.email,
      ownerDeviceId: deviceId,
      cartGroup: guestRecord.cartGroup,
      scores: {}
    });
  }

  const updated = await saveRoom({ ...room, guests, teams });

  if (cleanEmail) {
    fireGhlWebhook("slg_guest_joined", {
      name: cleanName,
      email: cleanEmail,
      handicap: cleanHcp,
      roomCode: updated.roomCode,
      courseName: updated.courseName,
      passType: updated.passType || "free_trial"
    });
  }

  return { room: updated, guest: guestRecord };
}

export async function updateGuestEmail(roomCode, email) {
  const code = normalizeRoomCode(roomCode);
  const deviceId = getDeviceId();
  const cleanEmail = String(email || "").trim().toLowerCase().slice(0, 120);
  if (!cleanEmail) return null;

  const room = await fetchRoom(code);
  if (!room) return null;

  let matchedGuest = null;
  const guests = (room.guests || []).map((g) => {
    if (g.ownerDeviceId === deviceId) {
      matchedGuest = { ...g, email: cleanEmail };
      return matchedGuest;
    }
    return g;
  });

  const teams = (room.teams || []).map((t) =>
    t.ownerDeviceId === deviceId ? { ...t, email: cleanEmail } : t
  );

  const updated = await saveRoom({ ...room, guests, teams });

  fireGhlWebhook("slg_guest_joined", {
    name: matchedGuest?.name || "Guest Golfer",
    email: cleanEmail,
    handicap: matchedGuest?.handicap ?? 0,
    roomCode: updated.roomCode,
    courseName: updated.courseName,
    passType: updated.passType || "free_trial"
  });

  return updated;
}

export async function assignGuestCart(roomCode, guestId, cartGroup) {
  const room = await fetchRoom(roomCode);
  if (!room) return null;
  let targetDeviceId = null;
  const guests = (room.guests || []).map((g) => {
    if (g.id === guestId) {
      targetDeviceId = g.ownerDeviceId;
      return { ...g, cartGroup };
    }
    return g;
  });
  const teams = (room.teams || []).map((t) =>
    targetDeviceId && t.ownerDeviceId === targetDeviceId
      ? { ...t, cartGroup, members: cartGroup }
      : t
  );
  return saveRoom({ ...room, guests, teams });
}

export async function startHostRound(roomCode, outingState, courseName) {
  const existing = (await fetchRoom(roomCode)) || (await createHostLobby(outingState, courseName));
  const passType = resolvePassType(outingState);
  return saveRoom({
    ...existing,
    status: "active",
    startedAt: existing.startedAt || outingState.roundStartedAt || new Date().toISOString(),
    completedAt: null,
    elapsedMinutes: null,
    durationFormatted: "",
    passType,
    passUnlocked: Boolean(outingState.passUnlocked),
    passTier: outingState.passTier || null,
    outingName: outingState.outingName || existing.outingName,
    courseId: outingState.courseId || existing.courseId,
    courseName: courseName || existing.courseName,
    holesCount: outingState.holesCount || existing.holesCount,
    startingHole: outingState.startingHole || existing.startingHole,
    format: outingState.format || existing.format,
    capRule: outingState.capRule || existing.capRule,
    pars: Array.isArray(outingState.pars) ? outingState.pars : existing.pars,
    sideGames: outingState.sideGames || existing.sideGames,
    teams: Array.isArray(outingState.teams) && outingState.teams.length ? outingState.teams : existing.teams
  });
}

export async function completeHostRound(roomCode, outingState, courseName) {
  const existing = await fetchRoom(roomCode);
  if (!existing) return null;
  const passType = resolvePassType(outingState);
  const completedAt = new Date().toISOString();
  const startedIso = existing.startedAt || outingState.roundStartedAt || null;
  let elapsedMinutes = null;
  let durationFormatted = "";
  if (startedIso) {
    const startMs = new Date(startedIso).getTime();
    const endMs = new Date(completedAt).getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      elapsedMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
      const hrs = Math.floor(elapsedMinutes / 60);
      const mins = elapsedMinutes % 60;
      durationFormatted = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
    }
  }
  const completed = await saveRoom({
    ...existing,
    status: "completed",
    startedAt: startedIso,
    completedAt,
    elapsedMinutes,
    durationFormatted,
    passType,
    courseName: courseName || existing.courseName,
    teams: Array.isArray(outingState.teams) ? outingState.teams : existing.teams,
    honors: outingState.honors || existing.honors
  });

  // Fire GHL webhook for every guest with an email on round completion
  const guestsWithEmail = (completed.guests || []).filter((g) => g.email);
  if (guestsWithEmail.length > 0) {
    guestsWithEmail.forEach((g) => {
      fireGhlWebhook("slg_round_completed", {
        name: g.name,
        email: g.email,
        handicap: g.handicap ?? 0,
        roomCode: completed.roomCode,
        courseName: completed.courseName,
        passType
      });
    });
  } else {
    fireGhlWebhook("slg_round_completed", {
      name: completed.outingName || "Group Leader",
      email: "",
      handicap: 0,
      roomCode: completed.roomCode,
      courseName: completed.courseName,
      passType
    });
  }

  return completed;
}

export function fireGhlWebhook(event, data = {}) {
  const url = typeof window !== "undefined" ? window.SLG_GHL_WEBHOOK_URL : "";
  if (!url || typeof url !== "string") return;

  const payload = {
    event,
    name: data.name || "",
    email: data.email || "",
    handicap: Number.isFinite(Number(data.handicap)) ? Number(data.handicap) : 0,
    roomCode: data.roomCode || "",
    courseName: data.courseName || "",
    passType: data.passType || "free_trial",
    tag: "slg-guest-player",
    timestamp: new Date().toISOString()
  };

  try {
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {
      // Non-blocking: never interrupt scoring UX
    });
  } catch {
    // Ignore network errors
  }
}
