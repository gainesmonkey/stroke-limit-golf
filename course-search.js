// Free Worldwide Golf Course Search, Nearby Discovery, and Green Layout Engine
// Powered by OpenStreetMap Nominatim + Overpass API (zero paid APIs) with offline PWA caching.

export const COURSE_CACHE_KEY = "slg_cached_courses_v1";

const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];

const EARTH_RADIUS_METERS = 6371000;
const METERS_TO_YARDS = 1.0936133;
const METERS_TO_MILES = 0.000621371;
const MAX_CACHED_COURSES = 15;

const DEFAULT_18_HOLES = [
  { hole: 1, par: 4, yards: 380, handicap: 7 },
  { hole: 2, par: 4, yards: 365, handicap: 11 },
  { hole: 3, par: 3, yards: 170, handicap: 15 },
  { hole: 4, par: 5, yards: 515, handicap: 3 },
  { hole: 5, par: 4, yards: 400, handicap: 5 },
  { hole: 6, par: 4, yards: 350, handicap: 17 },
  { hole: 7, par: 3, yards: 185, handicap: 13 },
  { hole: 8, par: 4, yards: 415, handicap: 1 },
  { hole: 9, par: 5, yards: 505, handicap: 9 },
  { hole: 10, par: 4, yards: 385, handicap: 8 },
  { hole: 11, par: 4, yards: 370, handicap: 12 },
  { hole: 12, par: 3, yards: 165, handicap: 16 },
  { hole: 13, par: 5, yards: 520, handicap: 4 },
  { hole: 14, par: 4, yards: 405, handicap: 2 },
  { hole: 15, par: 3, yards: 190, handicap: 14 },
  { hole: 16, par: 4, yards: 360, handicap: 18 },
  { hole: 17, par: 4, yards: 410, handicap: 6 },
  { hole: 18, par: 5, yards: 510, handicap: 10 }
];

let preferredOverpassUrl = null;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function roundCoord(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLat = lat2 - lat1;
  const dLng = toRad((b.lng ?? b.lon) - (a.lng ?? a.lon));
  const sLat = Math.sin(dLat / 2);
  const sLng = Math.sin(dLng / 2);
  const h = sLat * sLat + Math.cos(lat1) * Math.cos(lat2) * sLng * sLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

function metersPerDegLng(lat) {
  return 111320 * Math.max(0.15, Math.cos(toRad(lat)));
}

function toLocalMeters(pt, origin) {
  const mLng = metersPerDegLng(origin.lat);
  return {
    x: ((pt.lng ?? pt.lon) - (origin.lng ?? origin.lon)) * mLng,
    y: (pt.lat - origin.lat) * 111320
  };
}

function fromLocalMeters(dx, dy, origin) {
  const mLng = metersPerDegLng(origin.lat);
  return {
    lat: roundCoord(origin.lat + dy / 111320),
    lng: roundCoord((origin.lng ?? origin.lon) + dx / mLng)
  };
}

function polygonCentroid(points) {
  if (!Array.isArray(points) || points.length === 0) return null;
  let pts = points;
  if (pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-7 && Math.abs(first.lng - last.lng) < 1e-7) {
      pts = pts.slice(0, -1);
    }
  }
  let sumLat = 0;
  let sumLng = 0;
  for (const p of pts) {
    sumLat += p.lat;
    sumLng += p.lng;
  }
  return {
    lat: roundCoord(sumLat / pts.length),
    lng: roundCoord(sumLng / pts.length)
  };
}

function simplifyPolygon(points, maxPoints = 24) {
  if (!Array.isArray(points) || points.length === 0) return [];
  let clean = points.map((p) => ({
    lat: roundCoord(p.lat),
    lng: roundCoord(p.lng ?? p.lon)
  }));
  if (clean.length > 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-7 && Math.abs(first.lng - last.lng) < 1e-7) {
      clean = clean.slice(0, -1);
    }
  }
  if (clean.length <= maxPoints) return clean;
  const step = clean.length / maxPoints;
  const sampled = [];
  for (let i = 0; i < maxPoints; i += 1) {
    sampled.push(clean[Math.floor(i * step)]);
  }
  return sampled;
}

// Compute exact Front, Center, and Back GPS points on a green polygon along the approach line.
export function computeGreenEdgePoints(greenPolygon, approachFrom, greenCenter) {
  const center = greenCenter || polygonCentroid(greenPolygon);
  if (!center) return { front: null, center: null, back: null };

  if (!Array.isArray(greenPolygon) || greenPolygon.length < 3 || !approachFrom) {
    return { front: null, center, back: null };
  }

  const fromLocal = toLocalMeters(approachFrom, center);
  // Vector pointing from approach point toward green center
  const vx = -fromLocal.x;
  const vy = -fromLocal.y;
  const len = Math.hypot(vx, vy);
  if (len < 1) {
    return { front: null, center, back: null };
  }
  const ux = vx / len;
  const uy = vy / len;

  let minProj = Infinity;
  let maxProj = -Infinity;

  for (const pt of greenPolygon) {
    const local = toLocalMeters(pt, center);
    const proj = local.x * ux + local.y * uy;
    if (proj < minProj) minProj = proj;
    if (proj > maxProj) maxProj = proj;
  }

  if (!Number.isFinite(minProj) || !Number.isFinite(maxProj) || maxProj - minProj < 3) {
    return { front: null, center, back: null };
  }

  // Clamp extreme malformed OSM polygons to realistic green depth (+/- 45m from center)
  const clampedFront = Math.max(-45, Math.min(-2, minProj));
  const clampedBack = Math.min(45, Math.max(2, maxProj));

  return {
    front: fromLocalMeters(ux * clampedFront, uy * clampedFront, center),
    center: { lat: roundCoord(center.lat), lng: roundCoord(center.lng) },
    back: fromLocalMeters(ux * clampedBack, uy * clampedBack, center)
  };
}

function parseHoleNumber(rawRef) {
  if (rawRef === null || rawRef === undefined) return null;
  const match = String(rawRef).trim().match(/(\d{1,2})/);
  if (!match) return null;
  const num = Number(match[1]);
  return num >= 1 && num <= 18 ? num : null;
}

function parsePar(rawPar) {
  if (rawPar === null || rawPar === undefined) return null;
  const num = parseInt(String(rawPar).trim(), 10);
  return num >= 3 && num <= 6 ? num : null;
}

function parseOsmDistanceYards(rawDist) {
  if (!rawDist) return null;
  const str = String(rawDist).trim().toLowerCase();
  const match = str.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const val = Number(match[1]);
  if (!Number.isFinite(val) || val < 40 || val > 800) return null;
  if (str.includes("m") && !str.includes("mi")) {
    return Math.round(val * METERS_TO_YARDS);
  }
  return Math.round(val);
}

function polylineLengthMeters(geometry) {
  if (!Array.isArray(geometry) || geometry.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < geometry.length; i += 1) {
    total += distanceMeters(geometry[i - 1], geometry[i]);
  }
  return total;
}

function formatLocationLabel(city, state, country, countryCode) {
  const parts = [];
  if (city) parts.push(city);
  if (state && state !== city) parts.push(state);
  if (country && countryCode !== "US" && countryCode !== "USA") {
    parts.push(country);
  }
  return parts.join(", ") || country || "Worldwide Course";
}

function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
  });
}

async function fetchOverpassSingle(endpoint, query, timeoutMs = 14000) {
  const body = `data=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        Accept: "application/json"
      },
      body
    },
    timeoutMs
  );
  if (!res.ok) {
    throw new Error(`Overpass HTTP ${res.status}`);
  }
  const json = await res.json();
  if (!json || !Array.isArray(json.elements)) {
    throw new Error("Invalid Overpass response");
  }
  return json;
}

// Resilient multi-mirror Overpass runner:
// Tries preferred/primary mirror first, then automatically fails over to fast public mirrors if busy.
async function queryOverpass(query) {
  const ordered = preferredOverpassUrl
    ? [preferredOverpassUrl, ...OVERPASS_ENDPOINTS.filter((u) => u !== preferredOverpassUrl)]
    : [...OVERPASS_ENDPOINTS];

  const primary = ordered[0];
  const fallbacks = ordered.slice(1);

  try {
    // Give the primary mirror a quick 5.5s window before failing over to mirrors
    const data = await fetchOverpassSingle(primary, query, 5500);
    preferredOverpassUrl = primary;
    return data;
  } catch {
    // Race fallback mirrors so golfers on the 1st tee get the fastest available OSM mirror
    const attempts = fallbacks.map((ep) =>
      fetchOverpassSingle(ep, query, 13000).then((data) => {
        preferredOverpassUrl = ep;
        return data;
      })
    );
    try {
      return await Promise.any(attempts);
    } catch {
      throw new Error("OpenStreetMap course server is temporarily busy. Please try again in a moment.");
    }
  }
}

function normalizeNominatimItem(item, index) {
  const addr = item.address || {};
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.hamlet ||
    addr.municipality ||
    addr.county ||
    "";
  const state = addr.state || addr.province || addr.region || "";
  const country = addr.country || "";
  const countryCode = String(addr.country_code || "").toUpperCase();
  const displayFirst = String(item.display_name || "").split(",")[0].trim();
  const name = (item.name || displayFirst || "Golf Course").trim();
  const cat = String(item.category || item.class || "").toLowerCase();
  const type = String(item.type || "").toLowerCase();
  const isGolfCourse = cat === "leisure" && type === "golf_course";

  let bbox = null;
  if (Array.isArray(item.boundingbox) && item.boundingbox.length === 4) {
    const south = Number(item.boundingbox[0]);
    const north = Number(item.boundingbox[1]);
    const west = Number(item.boundingbox[2]);
    const east = Number(item.boundingbox[3]);
    if ([south, north, west, east].every(Number.isFinite)) {
      bbox = [south, west, north, east];
    }
  }

  let score = 0;
  if (isGolfCourse) score += 120;
  if (cat === "sport" || type === "golf" || type === "clubhouse") score += 45;
  if (/golf|links|country club|resort/i.test(name)) score += 50;
  if (/golf/i.test(item.display_name || "")) score += 20;
  if (["restaurant", "bar", "pub", "cafe", "hotel", "house", "residential", "parking"].includes(type)) {
    score -= 60;
  }

  return {
    id: `osm-${item.osm_type || "n"}-${item.osm_id || index}`,
    osmId: item.osm_id || null,
    osmType: item.osm_type || null,
    name,
    city,
    state,
    country,
    countryCode,
    locationLabel: formatLocationLabel(city, state, country, countryCode),
    lat: roundCoord(item.lat),
    lon: roundCoord(item.lon),
    bbox,
    isGolfCourse,
    _rankScore: score
  };
}

async function fetchNominatim(q) {
  const url = `${NOMINATIM_SEARCH_URL}?format=jsonv2&q=${encodeURIComponent(q)}&limit=8&addressdetails=1`;
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        Accept: "application/json"
      }
    },
    10000
  );
  if (!res.ok) {
    throw new Error(`Course search unavailable (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

function deduplicateCourses(items) {
  const sorted = [...items].sort((a, b) => (b._rankScore || 0) - (a._rankScore || 0));
  const kept = [];
  for (const item of sorted) {
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
    const dup = kept.find((existing) => {
      const dist = distanceMeters(
        { lat: existing.lat, lng: existing.lon },
        { lat: item.lat, lng: item.lon }
      );
      return dist < 450 && existing.name.toLowerCase() === item.name.toLowerCase();
    });
    if (!dup) {
      kept.push(item);
    }
  }
  return kept.slice(0, 8).map((item) => {
    const clean = { ...item };
    delete clean._rankScore;
    return clean;
  });
}

// Search any golf course worldwide via free OpenStreetMap Nominatim
export async function searchCoursesByName(query) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];

  const hasGolfCourse = /\bgolf\s+course\b/i.test(trimmed);
  const hasGolf = /\bgolf\b/i.test(trimmed);

  const primaryQuery = hasGolfCourse || hasGolf ? trimmed : `${trimmed} golf course`;
  let raw = await fetchNominatim(primaryQuery);
  let normalized = raw.map(normalizeNominatimItem);

  // If user searched "Pebble Beach Golf Links" and Nominatim returned only a restaurant/hotel,
  // automatically query "<base> golf course" so the real leisure=golf_course polygon surfaces first.
  const hasRealCourse = normalized.some((r) => r.isGolfCourse);
  if ((!hasRealCourse || normalized.length === 0) && !hasGolfCourse) {
    const fallbackQuery = hasGolf
      ? `${trimmed.replace(/\bgolf\b.*$/i, "").trim() || trimmed} golf course`
      : trimmed;
    if (fallbackQuery.toLowerCase() !== primaryQuery.toLowerCase()) {
      try {
        const extra = await fetchNominatim(fallbackQuery);
        normalized = [...normalized, ...extra.map(normalizeNominatimItem)];
      } catch {
        // Keep primary results if secondary lookup fails
      }
    }
  }

  // Filter out pure non-golf noise if we have strong golf matches
  const golfMatches = normalized.filter((item) => item.isGolfCourse || item._rankScore >= 40);
  const pool = golfMatches.length > 0 ? golfMatches : normalized;
  return deduplicateCourses(pool);
}

// Discover golf courses near live GPS coordinates via free OpenStreetMap Overpass API
export async function findNearbyCourses(lat, lon, radiusMeters = 25000) {
  const numLat = Number(lat);
  const numLon = Number(lon);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) {
    throw new Error("Valid GPS coordinates are required to find nearby courses.");
  }

  const radius = Math.max(2000, Math.min(50000, Number(radiusMeters) || 25000));
  const query = `[out:json][timeout:18];\nnwr["leisure"="golf_course"](around:${radius},${numLat.toFixed(6)},${numLon.toFixed(6)});\nout center tags 15;`;

  const data = await queryOverpass(query);
  const origin = { lat: numLat, lng: numLon };

  const mapped = [];
  for (const el of data.elements || []) {
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (!Number.isFinite(elLat) || !Number.isFinite(elLon)) continue;

    const tags = el.tags || {};
    const name = (tags.name || tags.official_name || "").trim();
    if (!name) continue;

    const city = tags["addr:city"] || tags["addr:town"] || "";
    const state = tags["addr:state"] || "";
    const country = tags["addr:country"] || "";
    const meters = distanceMeters(origin, { lat: elLat, lng: elLon });
    const distanceMiles = Math.round(meters * METERS_TO_MILES * 10) / 10;

    mapped.push({
      id: `osm-${el.type}-${el.id}`,
      osmId: el.id,
      osmType: el.type,
      name,
      city,
      state,
      country,
      countryCode: "",
      locationLabel: formatLocationLabel(city, state, country, ""),
      lat: roundCoord(elLat),
      lon: roundCoord(elLon),
      bbox: null,
      isGolfCourse: true,
      distanceMiles
    });
  }

  // Deduplicate by name + close proximity and sort closest first
  mapped.sort((a, b) => a.distanceMiles - b.distanceMiles);
  const unique = [];
  for (const c of mapped) {
    const dup = unique.find(
      (u) =>
        u.name.toLowerCase() === c.name.toLowerCase() &&
        distanceMeters({ lat: u.lat, lng: u.lon }, { lat: c.lat, lng: c.lon }) < 1000
    );
    if (!dup) unique.push(c);
  }
  return unique.slice(0, 12);
}

function buildCourseQueryBbox(course) {
  const lat = Number(course.lat);
  const lon = Number(course.lon);
  const defaultDLat = 0.0135; // ~1.5 km
  const defaultDLon = 0.0135 / Math.max(0.25, Math.cos(toRad(lat)));

  if (Array.isArray(course.bbox) && course.bbox.length === 4) {
    const [south, west, north, east] = course.bbox.map(Number);
    const spanLat = Math.abs(north - south);
    const spanLon = Math.abs(east - west);
    // Use course polygon bbox with tight padding when Nominatim returned a real course area (> 350m)
    if (spanLat > 0.003 && spanLat < 0.05 && spanLon > 0.003 && spanLon < 0.07) {
      const padLat = 0.0018;
      const padLon = 0.0022;
      return `${(south - padLat).toFixed(6)},${(west - padLon).toFixed(6)},${(north + padLat).toFixed(6)},${(east + padLon).toFixed(6)}`;
    }
  }

  return `${(lat - defaultDLat).toFixed(6)},${(lon - defaultDLon).toFixed(6)},${(lat + defaultDLat).toFixed(6)},${(lon + defaultDLon).toFixed(6)}`;
}

function parseOverpassCourseGeometry(course, elements) {
  const courseCenter = { lat: Number(course.lat), lng: Number(course.lon) };

  const holeWays = [];
  const greens = [];
  const tees = [];
  const pins = [];

  for (const el of elements || []) {
    const tags = el.tags || {};
    const golfTag = String(tags.golf || "").toLowerCase();

    if (golfTag === "hole" && el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      holeWays.push({
        id: el.id,
        ref: parseHoleNumber(tags.ref || tags.name),
        par: parsePar(tags.par),
        distYards: parseOsmDistanceYards(tags.dist || tags.length),
        geometry: el.geometry.map((g) => ({ lat: roundCoord(g.lat), lng: roundCoord(g.lon) }))
      });
    } else if (golfTag === "green") {
      if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 3) {
        const vertices = simplifyPolygon(el.geometry);
        const center = polygonCentroid(vertices);
        if (center) {
          greens.push({ id: el.id, center, vertices, ref: parseHoleNumber(tags.ref) });
        }
      } else if (el.type === "node" && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
        greens.push({
          id: el.id,
          center: { lat: roundCoord(el.lat), lng: roundCoord(el.lon) },
          vertices: [],
          ref: parseHoleNumber(tags.ref)
        });
      }
    } else if (golfTag === "tee") {
      if (el.type === "way" && Array.isArray(el.geometry) && el.geometry.length >= 2) {
        const center = polygonCentroid(
          el.geometry.map((g) => ({ lat: roundCoord(g.lat), lng: roundCoord(g.lon) }))
        );
        if (center) tees.push({ id: el.id, center, ref: parseHoleNumber(tags.ref) });
      } else if (el.type === "node" && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
        tees.push({
          id: el.id,
          center: { lat: roundCoord(el.lat), lng: roundCoord(el.lon) },
          ref: parseHoleNumber(tags.ref)
        });
      }
    } else if (golfTag === "pin" && el.type === "node" && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
      pins.push({
        id: el.id,
        center: { lat: roundCoord(el.lat), lng: roundCoord(el.lon) },
        ref: parseHoleNumber(tags.ref)
      });
    }
  }

  function findNearest(list, target, maxDistMeters) {
    let best = null;
    let bestDist = maxDistMeters;
    for (const item of list) {
      const d = distanceMeters(item.center, target);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return { item: best, dist: bestDist };
  }

  // Group hole ways by hole number (1..18), choosing closest to course center if adjacent course overlaps bbox
  const bestHoleByNum = new Map();
  for (const hw of holeWays) {
    if (!hw.ref) continue;
    const mid = hw.geometry[Math.floor(hw.geometry.length / 2)];
    const distFromCourse = distanceMeters(mid, courseCenter);
    const existing = bestHoleByNum.get(hw.ref);
    if (!existing || distFromCourse < existing.distFromCourse) {
      bestHoleByNum.set(hw.ref, { hw, distFromCourse });
    }
  }

  const holes = [];
  let osmMappedHoles = 0;

  for (let hNum = 1; hNum <= 18; hNum += 1) {
    const template = DEFAULT_18_HOLES[hNum - 1];
    const match = bestHoleByNum.get(hNum);

    if (!match) {
      // Never fabricate coordinates for unmapped holes
      holes.push({
        hole: hNum,
        par: template.par,
        yards: template.yards,
        handicap: template.handicap,
        osmMapped: false,
        tee: null,
        greenCenter: null,
        greenFront: null,
        greenBack: null,
        greenPolygon: null
      });
      continue;
    }

    const hw = match.hw;
    let pts = [...hw.geometry];
    const firstPt = pts[0];
    const lastPt = pts[pts.length - 1];

    // Verify direction: standard OSM golf=hole goes tee -> green, flip if reversed
    const endGreen = findNearest(greens, lastPt, 95);
    const startGreen = findNearest(greens, firstPt, 95);
    const endPin = findNearest(pins, lastPt, 55);
    const startPin = findNearest(pins, firstPt, 55);

    const startMatchesGreen = startGreen.dist < 50 || startPin.dist < 35;
    const endMatchesGreen = endGreen.dist < 65 || endPin.dist < 45;
    if (startMatchesGreen && !endMatchesGreen) {
      pts = pts.reverse();
    }

    const teeEnd = pts[0];
    const greenEnd = pts[pts.length - 1];

    const matchedGreen = findNearest(greens, greenEnd, 90).item;
    const matchedPin = findNearest(pins, matchedGreen ? matchedGreen.center : greenEnd, 45).item;
    const matchedTee = findNearest(tees, teeEnd, 70).item;

    const teePoint = matchedTee ? matchedTee.center : teeEnd;
    const greenCenter = matchedGreen
      ? matchedGreen.center
      : matchedPin
        ? matchedPin.center
        : greenEnd;
    const greenPolygon =
      matchedGreen && matchedGreen.vertices.length >= 3 ? matchedGreen.vertices : null;

    // Determine final approach point (dogleg bend if >= 25m away, else tee)
    let approachFrom = teePoint;
    if (pts.length >= 3) {
      const prevPt = pts[pts.length - 2];
      if (distanceMeters(prevPt, greenCenter) >= 25) {
        approachFrom = prevPt;
      }
    }

    const edges = greenPolygon
      ? computeGreenEdgePoints(greenPolygon, approachFrom, greenCenter)
      : { front: null, center: greenCenter, back: null };

    const measuredMeters = polylineLengthMeters(pts);
    const computedYards =
      hw.distYards ||
      (measuredMeters >= 55 && measuredMeters <= 720
        ? Math.round(measuredMeters * METERS_TO_YARDS)
        : template.yards);

    const par = hw.par || template.par;

    osmMappedHoles += 1;
    holes.push({
      hole: hNum,
      par,
      yards: computedYards,
      handicap: template.handicap,
      osmMapped: true,
      tee: teePoint,
      greenCenter: edges.center || greenCenter,
      greenFront: edges.front,
      greenBack: edges.back,
      greenPolygon
    });
  }

  const parTotal = holes.reduce((acc, h) => acc + h.par, 0);
  const firstMappedHole = holes.find((h) => h.osmMapped && h.greenCenter) || null;

  return {
    id: course.id || `osm-${Date.now().toString(36)}`,
    name: course.name || "Golf Course",
    city: course.locationLabel || formatLocationLabel(course.city, course.state, course.country, course.countryCode),
    address: course.locationLabel || "",
    parTotal,
    center: { lat: roundCoord(course.lat), lng: roundCoord(course.lon) },
    demoTee: firstMappedHole?.tee || { lat: roundCoord(course.lat), lng: roundCoord(course.lon) },
    demoPin: firstMappedHole?.greenCenter || null,
    osmMappedHoles,
    mapStatusLabel:
      osmMappedHoles > 0
        ? `${osmMappedHoles} of 18 greens auto-mapped via OpenStreetMap`
        : "Satellite ready: tap any green on the map to drop the pin",
    source: "osm",
    savedAt: new Date().toISOString(),
    holes
  };
}

// Auto-load a course's mapped holes, pars, tees, and exact Front/Center/Back green coordinates via Overpass
export async function loadCourseLayout(course, options = { useCacheFirst: true }) {
  if (!course || !Number.isFinite(Number(course.lat)) || !Number.isFinite(Number(course.lon))) {
    throw new Error("Invalid golf course location.");
  }

  if (options?.useCacheFirst && course.id) {
    const cached = getCachedCourseById(course.id);
    if (cached && Array.isArray(cached.holes) && cached.holes.length === 18) {
      return cached;
    }
  }

  const bbox = buildCourseQueryBbox(course);
  const query = `[out:json][timeout:20];\n(\n  way["golf"="hole"](${bbox});\n  node["golf"="green"](${bbox});\n  way["golf"="green"](${bbox});\n  way["golf"="tee"](${bbox});\n  node["golf"="pin"](${bbox});\n);\nout body geom;`;

  let elements = [];
  try {
    const data = await queryOverpass(query);
    elements = data.elements || [];
  } catch {
    // Graceful fallback: return playable satellite course centered at real course coords
    elements = [];
  }

  const built = parseOverpassCourseGeometry(course, elements);
  saveCachedCourse(built);
  return built;
}

// Offline PWA Course Cache (localStorage key: slg_cached_courses_v1)
export function getCachedCourses() {
  try {
    const raw = localStorage.getItem(COURSE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c) => c && c.id && c.name && c.center && Array.isArray(c.holes));
  } catch {
    return [];
  }
}

export function getCachedCourseById(courseId) {
  if (!courseId) return null;
  return getCachedCourses().find((c) => c.id === courseId) || null;
}

export function saveCachedCourse(course) {
  if (!course || !course.id) return;
  try {
    const existing = getCachedCourses().filter((c) => c.id !== course.id);
    const updated = [{ ...course, savedAt: new Date().toISOString() }, ...existing].slice(
      0,
      MAX_CACHED_COURSES
    );
    localStorage.setItem(COURSE_CACHE_KEY, JSON.stringify(updated));
  } catch {
    // Trim older cached courses if storage quota is tight
    try {
      const trimmed = [{ ...course, savedAt: new Date().toISOString() }, ...getCachedCourses().slice(0, 4)];
      localStorage.setItem(COURSE_CACHE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota errors in restricted private browsing modes
    }
  }
}

export function removeCachedCourse(courseId) {
  try {
    const remaining = getCachedCourses().filter((c) => c.id !== courseId);
    localStorage.setItem(COURSE_CACHE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore storage errors
  }
}
