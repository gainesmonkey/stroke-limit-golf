// Outing state model, Stroke Limit cap rules, side-game math, compact QR link codec,
// and 19th-Hole shareable PNG scorecard renderer.

import { getCourseById } from "./courses.js";

export const FREE_HOLE_LIMIT = 3;

export const FORMAT_LABELS = {
  scramble: "Party Scramble",
  individual: "Stroke Limit Individual",
  best_ball: "2-Man Best Ball"
};

export const CAP_RULES = {
  double_par: {
    id: "double_par",
    label: "Double Par Max",
    shortLabel: "Double Par",
    description: "Pick up at 6 on Par 3, 8 on Par 4, 10 on Par 5."
  },
  triple_bogey: {
    id: "triple_bogey",
    label: "Triple Bogey Max",
    shortLabel: "Triple Max",
    description: "Pick up at +3 over par on every hole."
  },
  max_8: {
    id: "max_8",
    label: "Max 8 Cap",
    shortLabel: "Max 8",
    description: "No carded score above 8 on any hole."
  },
  off: {
    id: "off",
    label: "Cap Off (Unlimited)",
    shortLabel: "No Cap",
    description: "Count every swing with no stroke ceiling."
  }
};

export function createDefaultOuting() {
  const course = getCourseById("downriver");
  return {
    outingName: "Saturday Morning Scramble",
    courseId: course.id,
    customCourseName: "",
    customCourse: null,
    holesCount: 18,
    format: "scramble",
    capRule: "double_par",
    startingHole: 1,
    activeHole: 1,
    sideGames: {
      skins: true,
      skinsCarryOver: true,
      ctp: true,
      longDrive: true
    },
    pars: course.holes.map((h) => h.par),
    teams: [
      { id: "t1", name: "Group A (Cart 1)", members: "Matt / Mike", handicap: 0, scores: {} },
      { id: "t2", name: "Group B (Cart 2)", members: "Dave / Chris", handicap: 0, scores: {} },
      { id: "t3", name: "Group C (Cart 3)", members: "Sam / Tyler", handicap: 0, scores: {} }
    ],
    scoringMode: "gross",
    honors: {
      ctp: {},
      longDrive: {}
    },
    passUnlocked: false,
    passTier: null,
    tournamentCode: "",
    tournamentLabel: "",
    unit: "yards"
  };
}

export function getHoleCap(par, capRule) {
  switch (capRule) {
    case "double_par":
      return par * 2;
    case "triple_bogey":
      return par + 3;
    case "max_8":
      return 8;
    case "off":
    default:
      return null;
  }
}

export function evaluateHoleScore(rawScore, par, capRule) {
  if (rawScore === null || rawScore === undefined || rawScore === "") {
    return { entered: false, raw: null, effective: null, capped: false, capMax: getHoleCap(par, capRule) };
  }
  const numeric = Math.max(1, Math.min(20, Number(rawScore)));
  const capMax = getHoleCap(par, capRule);
  if (capMax !== null && numeric > capMax) {
    return { entered: true, raw: numeric, effective: capMax, capped: true, capMax };
  }
  return {
    entered: true,
    raw: numeric,
    effective: numeric,
    capped: capMax !== null && numeric === capMax,
    atLimit: capMax !== null && numeric >= capMax,
    capMax
  };
}

export function formatToPar(diff) {
  if (diff === null || diff === undefined) return "--";
  if (diff === 0) return "E";
  return diff > 0 ? `+${diff}` : `${diff}`;
}

export function normalizeHandicap(val) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(54, n);
}

export function getHoleStrokeIndex(outing, holeNum) {
  const h = Math.max(1, Math.min(18, Number(holeNum) || 1));
  const customHole = outing?.customCourse?.holes?.[h - 1];
  if (customHole && Number(customHole.handicap) >= 1 && Number(customHole.handicap) <= 18) {
    return Number(customHole.handicap);
  }
  const course = getCourseById(outing?.courseId);
  const courseHole = course?.holes?.[h - 1];
  if (courseHole && Number(courseHole.handicap) >= 1 && Number(courseHole.handicap) <= 18) {
    return Number(courseHole.handicap);
  }
  return h;
}

export function getStrokesReceived(handicap, holeStrokeIndex) {
  const hcp = normalizeHandicap(handicap);
  if (hcp <= 0) return 0;
  const si = Math.max(1, Math.min(18, Math.floor(Number(holeStrokeIndex) || 18)));
  const base = Math.floor(hcp / 18);
  const extra = si <= (hcp % 18) ? 1 : 0;
  return base + extra;
}

export function computeSkins(outing) {
  const holeCount = outing.holesCount;
  const carryOver = Boolean(outing.sideGames.skinsCarryOver);
  const perHole = {};
  const totalsByTeam = {};
  outing.teams.forEach((t) => {
    totalsByTeam[t.id] = 0;
  });

  if (!outing.sideGames.skins || outing.teams.length < 2) {
    return { perHole, totalsByTeam, carryPool: 0 };
  }

  let pot = 1;
  for (let h = 1; h <= holeCount; h += 1) {
    const par = outing.pars[h - 1] || 4;
    const entries = outing.teams
      .map((team) => {
        const evalScore = evaluateHoleScore(team.scores[h], par, outing.capRule);
        return { teamId: team.id, teamName: team.name, ...evalScore };
      })
      .filter((e) => e.entered);

    if (entries.length < outing.teams.length) {
      perHole[h] = { status: "open", value: pot, winnerId: null };
      continue;
    }

    const lowest = Math.min(...entries.map((e) => e.effective));
    const winners = entries.filter((e) => e.effective === lowest);

    if (winners.length === 1) {
      const winner = winners[0];
      totalsByTeam[winner.teamId] = (totalsByTeam[winner.teamId] || 0) + pot;
      perHole[h] = {
        status: "won",
        value: pot,
        winnerId: winner.teamId,
        winnerName: winner.teamName,
        score: lowest
      };
      pot = 1;
    } else {
      perHole[h] = {
        status: "push",
        value: pot,
        winnerId: null,
        score: lowest
      };
      pot = carryOver ? pot + 1 : 1;
    }
  }

  return { perHole, totalsByTeam, carryPool: pot - 1 };
}

export function computeLeaderboard(outing) {
  const skins = computeSkins(outing);
  const ctpCounts = {};
  const ldCounts = {};
  outing.teams.forEach((t) => {
    ctpCounts[t.id] = 0;
    ldCounts[t.id] = 0;
  });

  Object.values(outing.honors.ctp || {}).forEach((entry) => {
    if (entry && entry.teamId && ctpCounts[entry.teamId] !== undefined) {
      ctpCounts[entry.teamId] += 1;
    }
  });
  Object.values(outing.honors.longDrive || {}).forEach((entry) => {
    if (entry && entry.teamId && ldCounts[entry.teamId] !== undefined) {
      ldCounts[entry.teamId] += 1;
    }
  });

  const isNetMode = outing.scoringMode === "net";

  const rows = outing.teams.map((team) => {
    const handicap = normalizeHandicap(team.handicap);
    let gross = 0;
    let net = 0;
    let strokesReceivedTotal = 0;
    let parPlayed = 0;
    let holesPlayed = 0;
    let cappedHoles = 0;

    for (let h = 1; h <= outing.holesCount; h += 1) {
      const par = outing.pars[h - 1] || 4;
      const evalScore = evaluateHoleScore(team.scores[h], par, outing.capRule);
      if (evalScore.entered) {
        const si = getHoleStrokeIndex(outing, h);
        const strokesRec = getStrokesReceived(handicap, si);
        gross += evalScore.effective;
        net += Math.max(1, evalScore.effective - strokesRec);
        strokesReceivedTotal += strokesRec;
        parPlayed += par;
        holesPlayed += 1;
        if (evalScore.capped) cappedHoles += 1;
      }
    }

    const toPar = holesPlayed > 0 ? gross - parPlayed : null;
    const netToPar = holesPlayed > 0 ? net - parPlayed : null;
    return {
      teamId: team.id,
      name: team.name,
      members: team.members,
      handicap,
      gross,
      net,
      strokesReceivedTotal,
      parPlayed,
      holesPlayed,
      toPar,
      netToPar,
      displayToPar: isNetMode ? netToPar : toPar,
      displayTotal: isNetMode ? net : gross,
      cappedHoles,
      skins: skins.totalsByTeam[team.id] || 0,
      ctp: ctpCounts[team.id] || 0,
      longDrive: ldCounts[team.id] || 0
    };
  });

  rows.sort((a, b) => {
    if (a.holesPlayed === 0 && b.holesPlayed === 0) return a.name.localeCompare(b.name);
    if (a.holesPlayed === 0) return 1;
    if (b.holesPlayed === 0) return -1;
    if (a.displayToPar !== b.displayToPar) return a.displayToPar - b.displayToPar;
    if (b.holesPlayed !== a.holesPlayed) return b.holesPlayed - a.holesPlayed;
    return b.skins - a.skins;
  });

  let currentRank = 1;
  rows.forEach((row, idx) => {
    if (row.holesPlayed === 0) {
      row.rank = "-";
      return;
    }
    if (idx > 0 && rows[idx - 1].holesPlayed > 0 && rows[idx - 1].displayToPar === row.displayToPar) {
      row.rank = `T${currentRank}`;
      if (!String(rows[idx - 1].rank).startsWith("T")) {
        rows[idx - 1].rank = `T${currentRank}`;
      }
    } else {
      currentRank = idx + 1;
      row.rank = String(currentRank);
    }
  });

  return { rows, skins };
}

// Compact base64url encoder for 1st-Tee QR join links (stays tight for quick outdoor camera scans)
function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64) {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function resolveOutingCourseName(outing) {
  if (outing?.customCourse?.name) {
    return outing.customCourse.name;
  }
  if (outing?.courseId === "custom" && outing?.customCourseName) {
    return outing.customCourseName;
  }
  const course = getCourseById(outing?.courseId);
  if (outing?.courseId && course.id !== outing.courseId && outing?.customCourseName) {
    return outing.customCourseName;
  }
  return course.name;
}

export function encodeOutingSharePayload(outing, includeScores = false) {
  const isWorldwide = Boolean(outing.customCourse && outing.customCourse.id === outing.courseId);
  const compact = {
    v: 1,
    n: outing.outingName.slice(0, 32),
    c: isWorldwide ? "custom" : outing.courseId,
    cn: isWorldwide
      ? outing.customCourse.name.slice(0, 36)
      : outing.courseId === "custom" && outing.customCourseName
        ? outing.customCourseName.slice(0, 36)
        : "",
    ps:
      Array.isArray(outing.pars) && outing.pars.length === 18
        ? outing.pars.map((p) => String(Math.max(3, Math.min(6, Number(p) || 4)))).join("")
        : "",
    h: outing.holesCount,
    f: outing.format,
    cap: outing.capRule,
    sh: outing.startingHole,
    sg: [
      outing.sideGames.skins ? 1 : 0,
      outing.sideGames.skinsCarryOver ? 1 : 0,
      outing.sideGames.ctp ? 1 : 0,
      outing.sideGames.longDrive ? 1 : 0
    ],
    p: outing.passUnlocked ? 1 : 0,
    pt: outing.passUnlocked && outing.passTier === "tournament" ? "t" : "",
    tc: outing.passUnlocked && outing.passTier === "tournament" && outing.tournamentCode
      ? String(outing.tournamentCode).slice(0, 24)
      : "",
    t: outing.teams.slice(0, 8).map((team) => {
      const row = [team.name.slice(0, 22), (team.members || "").slice(0, 22)];
      const hcp = normalizeHandicap(team.handicap);
      if (includeScores) {
        const scorePairs = [];
        for (let hole = 1; hole <= outing.holesCount; hole += 1) {
          const val = team.scores[hole];
          if (val !== undefined && val !== null) {
            scorePairs.push(`${hole}:${val}`);
          }
        }
        row.push(scorePairs.join(","));
      } else if (hcp > 0) {
        row.push("");
      }
      if (hcp > 0) {
        row.push(hcp);
      }
      return row;
    })
  };
  if (!compact.cn) delete compact.cn;
  if (!compact.ps) delete compact.ps;
  if (!compact.pt) delete compact.pt;
  if (!compact.tc) delete compact.tc;
  return toBase64Url(JSON.stringify(compact));
}

export function decodeOutingSharePayload(encoded) {
  const parsed = JSON.parse(fromBase64Url(encoded));
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.t)) {
    throw new Error("Invalid outing share payload.");
  }
  const base = createDefaultOuting();
  const course = getCourseById(parsed.c || "downriver");
  base.outingName = String(parsed.n || base.outingName).slice(0, 48);
  base.courseId = course.id;
  base.customCourseName = parsed.cn ? String(parsed.cn).slice(0, 48) : "";
  base.customCourse = null;
  base.holesCount = parsed.h === 9 ? 9 : 18;
  base.format = FORMAT_LABELS[parsed.f] ? parsed.f : "scramble";
  base.capRule = CAP_RULES[parsed.cap] ? parsed.cap : "double_par";
  base.startingHole = Math.max(1, Math.min(base.holesCount, Number(parsed.sh) || 1));
  base.activeHole = base.startingHole;
  if (typeof parsed.ps === "string" && parsed.ps.length === 18 && /^[3-6]{18}$/.test(parsed.ps)) {
    base.pars = parsed.ps.split("").map((ch) => Number(ch));
  } else {
    base.pars = course.holes.map((h) => h.par);
  }

  if (Array.isArray(parsed.sg)) {
    base.sideGames = {
      skins: Boolean(parsed.sg[0]),
      skinsCarryOver: Boolean(parsed.sg[1]),
      ctp: Boolean(parsed.sg[2]),
      longDrive: Boolean(parsed.sg[3])
    };
  }

  if (parsed.p === 1) {
    base.passUnlocked = true;
    if (parsed.pt === "t") {
      base.passTier = "tournament";
      base.tournamentCode = parsed.tc ? String(parsed.tc).slice(0, 24).toUpperCase() : "";
      base.tournamentLabel = base.outingName ? `${base.outingName} Guest Pass` : "Tournament Guest Pass";
    } else {
      base.passTier = "outing";
    }
  }

  base.teams = parsed.t.slice(0, 12).map((row, idx) => {
    const scores = {};
    if (row[2] && typeof row[2] === "string") {
      row[2].split(",").forEach((pair) => {
        const [hStr, sStr] = pair.split(":");
        const hNum = Number(hStr);
        const sNum = Number(sStr);
        if (hNum >= 1 && hNum <= 18 && sNum >= 1 && sNum <= 20) {
          scores[hNum] = sNum;
        }
      });
    }
    return {
      id: `t${idx + 1}`,
      name: String(row[0] || `Group ${idx + 1}`).slice(0, 32),
      members: String(row[1] || "").slice(0, 40),
      handicap: normalizeHandicap(row[3]),
      scores
    };
  });

  if (base.teams.length === 0) {
    base.teams = createDefaultOuting().teams;
  }

  return base;
}

export function buildTextSummary(outing) {
  const courseLabel = resolveOutingCourseName(outing);
  const { rows } = computeLeaderboard(outing);
  const capLabel = CAP_RULES[outing.capRule]?.shortLabel || "Double Par";
  const formatLabel = FORMAT_LABELS[outing.format] || "Party Scramble";

  const lines = [
    `STROKE LIMIT GOLF | ${outing.outingName}`,
    `${courseLabel} | ${outing.holesCount} Holes | ${formatLabel} | Cap: ${capLabel}`,
    "----------------------------------------"
  ];

  rows.forEach((r) => {
    const thru = r.holesPlayed > 0 ? `Thru ${r.holesPlayed}` : "No scores";
    const extras = [];
    if (outing.sideGames.skins && r.skins > 0) extras.push(`${r.skins} Skin${r.skins === 1 ? "" : "s"}`);
    if (outing.sideGames.ctp && r.ctp > 0) extras.push(`${r.ctp} CTP`);
    if (outing.sideGames.longDrive && r.longDrive > 0) extras.push(`${r.longDrive} LD`);
    const extraStr = extras.length ? ` | ${extras.join(", ")}` : "";
    lines.push(`${r.rank}. ${r.name}: ${formatToPar(r.toPar)} (${r.gross || "-"} gross, ${thru})${extraStr}`);
  });

  return lines.join("\n");
}

// Generates a crisp 1080px screenshot-ready 19th-Hole Final Scorecard PNG via Canvas
export function exportScorecardPng(outing) {
  const courseLabel = resolveOutingCourseName(outing);
  const { rows } = computeLeaderboard(outing);
  const capLabel = CAP_RULES[outing.capRule]?.shortLabel || "Double Par";
  const formatLabel = FORMAT_LABELS[outing.format] || "Party Scramble";

  const width = 1080;
  const rowHeight = 76;
  const height = Math.max(760, 420 + rows.length * rowHeight + 120);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Warm sand background
  ctx.fillStyle = "#F7F5EF";
  ctx.fillRect(0, 0, width, height);

  // Clubhouse emerald header banner
  ctx.fillStyle = "#0B3D2E";
  ctx.fillRect(0, 0, width, 230);

  // Championship gold accent bar
  ctx.fillStyle = "#C89B2B";
  ctx.fillRect(0, 224, width, 10);

  ctx.fillStyle = "#E8D296";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("STROKE LIMIT GOLF  |  19TH-HOLE FINAL CARD", 64, 72);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 46px system-ui, -apple-system, sans-serif";
  ctx.fillText(outing.outingName.slice(0, 34), 64, 136);

  ctx.fillStyle = "#D4E4DC";
  ctx.font = "600 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${courseLabel}  |  ${outing.holesCount} Holes  |  ${formatLabel}  |  Cap: ${capLabel}`, 64, 186);

  // Table header
  const tableTop = 286;
  ctx.fillStyle = "#141A17";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("POS", 64, tableTop);
  ctx.fillText("TEAM / PLAYER", 160, tableTop);
  ctx.fillText("THRU", 610, tableTop);
  ctx.fillText("GROSS", 720, tableTop);
  ctx.fillText("TO PAR", 845, tableTop);
  ctx.fillText("SKINS", 965, tableTop);

  ctx.strokeStyle = "#CFC9BA";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, tableTop + 18);
  ctx.lineTo(width - 64, tableTop + 18);
  ctx.stroke();

  rows.forEach((r, idx) => {
    const y = tableTop + 34 + idx * rowHeight;
    ctx.fillStyle = idx === 0 ? "#EBF4EE" : idx % 2 === 0 ? "#FFFFFF" : "#F3EFE5";
    ctx.fillRect(56, y, width - 112, rowHeight - 10);

    if (idx === 0) {
      ctx.fillStyle = "#C89B2B";
      ctx.fillRect(56, y, 8, rowHeight - 10);
    }

    ctx.fillStyle = "#0B3D2E";
    ctx.font = "800 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(r.rank), 76, y + 43);

    ctx.fillStyle = "#141A17";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(r.name.slice(0, 24), 160, y + 34);

    if (r.members) {
      ctx.fillStyle = "#4F5D55";
      ctx.font = "500 18px system-ui, -apple-system, sans-serif";
      ctx.fillText(r.members.slice(0, 34), 160, y + 57);
    }

    ctx.fillStyle = "#3A4740";
    ctx.font = "600 24px monospace";
    ctx.fillText(r.holesPlayed ? String(r.holesPlayed) : "-", 622, y + 43);
    ctx.fillText(r.holesPlayed ? String(r.gross) : "-", 732, y + 43);

    ctx.fillStyle = r.toPar !== null && r.toPar < 0 ? "#1B6B46" : r.toPar > 0 ? "#B3332A" : "#141A17";
    ctx.font = "800 28px monospace";
    ctx.fillText(formatToPar(r.toPar), 852, y + 43);

    ctx.fillStyle = "#9C7315";
    ctx.font = "700 24px monospace";
    ctx.fillText(String(r.skins), 982, y + 43);
  });

  // Footer stamp
  const footerY = height - 48;
  ctx.fillStyle = "#5B6860";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  const stamp = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
  ctx.fillText(`Played ${stamp}  |  Zero-Download Scorecard  |  Stroke Limit Golf`, 64, footerY);

  return canvas.toDataURL("image/png");
}
