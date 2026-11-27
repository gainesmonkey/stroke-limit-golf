// Free HTML5 Geolocation + Leaflet + OpenStreetMap / Esri World Imagery GPS Rangefinder.
// Zero paid map APIs. Exact Haversine distance math in Yards or Meters.

import { getCourseById } from "./courses.js";

const EARTH_RADIUS_METERS = 6371000;
const METERS_TO_YARDS = 1.0936133;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a, b) {
  if (!a || !b) return null;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters, unit = "yards") {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return "--";
  if (unit === "meters") {
    return `${Math.round(meters)}`;
  }
  return `${Math.round(meters * METERS_TO_YARDS)}`;
}

export function unitShortLabel(unit) {
  return unit === "meters" ? "m" : "yds";
}

export class GolfRangefinder {
  constructor(config) {
    this.mapElId = config.mapElId;
    this.onUpdate = config.onUpdate;
    this.onDriveMeasured = config.onDriveMeasured;
    this.unit = config.unit || "yards";

    this.map = null;
    this.tileLayers = {};
    this.activeLayerKey = "satellite";

    this.watchId = null;
    this.golferPos = null; // { lat, lng, accuracy, source: 'live' | 'demo' }
    this.pinPos = null;    // { lat, lng }
    this.layupPos = null;  // { lat, lng } | null
    this.driveTeePos = null;
    this.driveDistanceMeters = null;

    this.tapMode = "pin"; // "pin" | "layup" | "driveBall"

    this.golferMarker = null;
    this.accuracyCircle = null;
    this.pinMarker = null;
    this.layupMarker = null;
    this.driveTeeMarker = null;
    this.sightLine = null;
    this.driveLine = null;

    this.statusMessage = "Tap Locate Me for live GPS, or tap Demo Tee to test from your desk.";
  }

  init(courseId) {
    if (this.map) return true;
    const container = document.getElementById(this.mapElId);
    if (!container) return false;
    if (typeof window.L === "undefined") {
      this.statusMessage = "Map tiles unavailable offline. Scorecard and stroke limits still work normally.";
      container.innerHTML = `<div class="map-offline-fallback"><strong>Map tiles could not load.</strong><p>Check your connection to load OpenStreetMap / Satellite tiles. Your scorecard and stroke cap tracking still work offline.</p></div>`;
      this.emitState();
      return false;
    }

    const L = window.L;
    const course = getCourseById(courseId);

    this.map = L.map(this.mapElId, {
      zoomControl: true,
      attributionControl: true
    }).setView([course.center.lat, course.center.lng], 16);

    // 100% free satellite tiles (Esri World Imagery) and OpenStreetMap street/topo tiles
    this.tileLayers.satellite = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: "Tiles &copy; Esri"
      }
    );

    this.tileLayers.street = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
      }
    );

    this.tileLayers.satellite.addTo(this.map);

    // Initialize course demo pin & tee so user sees an immediate interactive hole sightline
    this.loadCourse(courseId, true);

    this.map.on("click", (e) => {
      const point = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (this.tapMode === "layup") {
        this.setLayup(point);
        this.tapMode = "pin";
      } else if (this.tapMode === "driveBall") {
        this.finishDriveAtPoint(point);
        this.tapMode = "pin";
      } else {
        this.setPin(point);
      }
      this.emitState();
    });

    return true;
  }

  invalidateSize(refit = false) {
    if (this.map) {
      setTimeout(() => {
        this.map.invalidateSize();
        if (refit) {
          this.fitHoleBounds();
        }
      }, 80);
    }
  }

  fitHoleBounds() {
    if (!this.map || typeof window.L === "undefined") return;
    if (this.golferPos && this.pinPos) {
      const L = window.L;
      const bounds = L.latLngBounds([
        [this.golferPos.lat, this.golferPos.lng],
        [this.pinPos.lat, this.pinPos.lng]
      ]);
      this.map.fitBounds(bounds, {
        paddingTopLeft: [48, 78],
        paddingBottomRight: [48, 48],
        maxZoom: 17
      });
    }
  }

  setUnit(unit) {
    this.unit = unit === "meters" ? "meters" : "yards";
    this.emitState();
  }

  setTileLayer(layerKey) {
    if (!this.map || !this.tileLayers[layerKey]) return;
    if (this.tileLayers[this.activeLayerKey]) {
      this.map.removeLayer(this.tileLayers[this.activeLayerKey]);
    }
    this.tileLayers[layerKey].addTo(this.map);
    this.activeLayerKey = layerKey;
    this.emitState();
  }

  setTapMode(mode) {
    this.tapMode = mode;
    if (mode === "layup") {
      this.statusMessage = "Tap anywhere on the fairway to drop a Layup / Hazard point.";
    } else if (mode === "driveBall") {
      this.statusMessage = "Tap where your tee shot landed to measure the drive.";
    } else {
      this.statusMessage = "Tap anywhere on the green to move the Pin flag.";
    }
    this.emitState();
  }

  loadCourse(courseId, recenter = true) {
    const course = getCourseById(courseId);
    if (!this.map) return;

    this.stopLiveGps();
    this.clearLayup(false);
    this.clearDrive(false);

    // Place a clearly labeled Demo Tee position and Pin so desk testing works immediately
    this.golferPos = {
      lat: course.demoTee.lat,
      lng: course.demoTee.lng,
      accuracy: null,
      source: "demo"
    };
    this.pinPos = {
      lat: course.demoPin.lat,
      lng: course.demoPin.lng
    };

    this.renderMarkers();
    if (recenter) {
      this.fitHoleBounds();
    } else {
      this.map.setView([course.center.lat, course.center.lng], 16);
      this.fitHoleBounds();
    }

    this.statusMessage = `Demo Tee loaded at ${course.name}. Drag markers or tap Locate Me for live GPS.`;
    this.emitState();
  }

  startLiveGps() {
    if (!navigator.geolocation) {
      this.statusMessage = "Browser geolocation is not supported on this device.";
      this.emitState();
      return;
    }

    this.stopLiveGps();
    this.statusMessage = "Requesting live GPS lock from your phone...";
    this.emitState();

    this.watchId = navigator.geolocation.watchPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = position.coords.accuracy;
        const firstLiveLock = !this.golferPos || this.golferPos.source !== "live";

        this.golferPos = { lat, lng, accuracy, source: "live" };

        // On first live lock, if pin is far away (> 2000m), drop a fresh pin 150 yards north so it stays in view
        if (firstLiveLock) {
          const distToPin = this.pinPos ? haversineMeters(this.golferPos, this.pinPos) : Infinity;
          if (!this.pinPos || distToPin > 2000) {
            this.pinPos = { lat: lat + 0.00125, lng };
          }
          if (this.map) {
            this.fitHoleBounds();
          }
        }

        // Update active drive tracker if tee is marked
        if (this.driveTeePos) {
          this.driveDistanceMeters = haversineMeters(this.driveTeePos, this.golferPos);
        }

        this.statusMessage = `Live GPS locked (+/- ${formatDistance(accuracy, this.unit)} ${unitShortLabel(this.unit)}). Tap green to move pin.`;
        this.renderMarkers();
        this.emitState();
      },
      (err) => {
        if (err.code === 1) {
          this.statusMessage = "Location permission denied. Allow location in Safari/Chrome or use Demo Tee mode.";
        } else if (err.code === 2) {
          this.statusMessage = "GPS signal unavailable indoors. Step outside or use Demo Tee mode.";
        } else {
          this.statusMessage = "GPS lookup timed out. Tap Locate Me again or use Demo Tee mode.";
        }
        this.emitState();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 12000
      }
    );
  }

  stopLiveGps() {
    if (this.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  setPin(point) {
    this.pinPos = point;
    this.statusMessage = "Pin updated. Drag pin or tap fairway for layup yardage.";
    this.renderMarkers();
  }

  setLayup(point) {
    this.layupPos = point;
    this.statusMessage = "Layup point placed. Shows yardage to layup and remaining approach to pin.";
    this.renderMarkers();
  }

  clearLayup(emit = true) {
    this.layupPos = null;
    if (this.layupMarker && this.map) {
      this.map.removeLayer(this.layupMarker);
      this.layupMarker = null;
    }
    this.renderMarkers();
    if (emit) {
      this.statusMessage = "Layup point cleared.";
      this.emitState();
    }
  }

  markDriveTee() {
    if (!this.golferPos) {
      this.statusMessage = "Activate Locate Me or Demo Tee before marking your tee shot.";
      this.emitState();
      return;
    }
    this.driveTeePos = { lat: this.golferPos.lat, lng: this.golferPos.lng };
    this.driveDistanceMeters = 0;

    if (this.golferPos.source === "demo") {
      this.tapMode = "driveBall";
      this.statusMessage = "Tee marked (Demo). Tap on the fairway where your drive landed.";
    } else {
      this.statusMessage = "Tee marked with Live GPS. Walk or drive to your ball, then read your drive distance.";
    }
    this.renderMarkers();
    this.emitState();
  }

  finishDriveAtPoint(point) {
    if (!this.driveTeePos) return;
    this.driveDistanceMeters = haversineMeters(this.driveTeePos, point);
    this.golferPos = {
      ...this.golferPos,
      lat: point.lat,
      lng: point.lng
    };
    this.statusMessage = `Drive measured: ${formatDistance(this.driveDistanceMeters, this.unit)} ${unitShortLabel(this.unit)}.`;
    this.renderMarkers();
    if (this.onDriveMeasured) {
      this.onDriveMeasured(this.driveDistanceMeters);
    }
  }

  measureCurrentDrive() {
    if (!this.driveTeePos || !this.golferPos) return null;
    this.driveDistanceMeters = haversineMeters(this.driveTeePos, this.golferPos);
    this.statusMessage = `Drive measured: ${formatDistance(this.driveDistanceMeters, this.unit)} ${unitShortLabel(this.unit)}.`;
    this.renderMarkers();
    this.emitState();
    if (this.onDriveMeasured) {
      this.onDriveMeasured(this.driveDistanceMeters);
    }
    return this.driveDistanceMeters;
  }

  clearDrive(emit = true) {
    this.driveTeePos = null;
    this.driveDistanceMeters = null;
    if (this.driveTeeMarker && this.map) {
      this.map.removeLayer(this.driveTeeMarker);
      this.driveTeeMarker = null;
    }
    if (this.driveLine && this.map) {
      this.map.removeLayer(this.driveLine);
      this.driveLine = null;
    }
    if (emit) {
      this.statusMessage = "Drive tracker reset.";
      this.emitState();
    }
  }

  renderMarkers() {
    if (!this.map || typeof window.L === "undefined") return;
    const L = window.L;

    // Golfer / Demo Tee dot
    if (this.golferPos) {
      const golferIcon = L.divIcon({
        className: "gps-marker-wrap",
        html: `<div class="gps-golfer-dot ${this.golferPos.source === "live" ? "is-live" : "is-demo"}" title="Your position"></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      if (!this.golferMarker) {
        this.golferMarker = L.marker([this.golferPos.lat, this.golferPos.lng], {
          icon: golferIcon,
          draggable: this.golferPos.source === "demo"
        }).addTo(this.map);
        this.golferMarker.on("dragend", (ev) => {
          const ll = ev.target.getLatLng();
          this.golferPos = { lat: ll.lat, lng: ll.lng, accuracy: null, source: "demo" };
          if (this.driveTeePos) {
            this.driveDistanceMeters = haversineMeters(this.driveTeePos, this.golferPos);
          }
          this.renderMarkers();
          this.emitState();
        });
      } else {
        this.golferMarker.setLatLng([this.golferPos.lat, this.golferPos.lng]);
        this.golferMarker.setIcon(golferIcon);
        if (this.golferPos.source === "live") {
          this.golferMarker.dragging.disable();
        } else {
          this.golferMarker.dragging.enable();
        }
      }

      if (this.golferPos.accuracy && this.golferPos.source === "live") {
        if (!this.accuracyCircle) {
          this.accuracyCircle = L.circle([this.golferPos.lat, this.golferPos.lng], {
            radius: Math.min(this.golferPos.accuracy, 100),
            color: "#2563EB",
            fillColor: "#3B82F6",
            fillOpacity: 0.16,
            weight: 1.5
          }).addTo(this.map);
        } else {
          this.accuracyCircle.setLatLng([this.golferPos.lat, this.golferPos.lng]);
          this.accuracyCircle.setRadius(Math.min(this.golferPos.accuracy, 100));
        }
      } else if (this.accuracyCircle) {
        this.map.removeLayer(this.accuracyCircle);
        this.accuracyCircle = null;
      }
    }

    // Pin flag marker (draggable)
    if (this.pinPos) {
      const pinIcon = L.divIcon({
        className: "gps-marker-wrap",
        html: `<div class="gps-pin-flag" title="Pin target"><span>PIN</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 30]
      });
      if (!this.pinMarker) {
        this.pinMarker = L.marker([this.pinPos.lat, this.pinPos.lng], {
          icon: pinIcon,
          draggable: true
        }).addTo(this.map);
        this.pinMarker.on("dragend", (ev) => {
          const ll = ev.target.getLatLng();
          this.pinPos = { lat: ll.lat, lng: ll.lng };
          this.renderMarkers();
          this.emitState();
        });
      } else {
        this.pinMarker.setLatLng([this.pinPos.lat, this.pinPos.lng]);
      }
    }

    // Optional Layup marker (draggable)
    if (this.layupPos) {
      const layupIcon = L.divIcon({
        className: "gps-marker-wrap",
        html: `<div class="gps-layup-dot" title="Layup target"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });
      if (!this.layupMarker) {
        this.layupMarker = L.marker([this.layupPos.lat, this.layupPos.lng], {
          icon: layupIcon,
          draggable: true
        }).addTo(this.map);
        this.layupMarker.on("dragend", (ev) => {
          const ll = ev.target.getLatLng();
          this.layupPos = { lat: ll.lat, lng: ll.lng };
          this.renderMarkers();
          this.emitState();
        });
      } else {
        this.layupMarker.setLatLng([this.layupPos.lat, this.layupPos.lng]);
      }
    }

    // Sightline polyline (golfer -> [layup] -> pin)
    if (this.sightLine) {
      this.map.removeLayer(this.sightLine);
      this.sightLine = null;
    }
    if (this.golferPos && this.pinPos) {
      const pts = [[this.golferPos.lat, this.golferPos.lng]];
      if (this.layupPos) pts.push([this.layupPos.lat, this.layupPos.lng]);
      pts.push([this.pinPos.lat, this.pinPos.lng]);
      this.sightLine = L.polyline(pts, {
        color: "#F8FAFC",
        weight: 3,
        dashArray: "7 6",
        opacity: 0.95
      }).addTo(this.map);
    }

    // Drive measurement tee marker + gold line
    if (this.driveTeePos) {
      const teeIcon = L.divIcon({
        className: "gps-marker-wrap",
        html: `<div class="gps-tee-badge">TEE</div>`,
        iconSize: [36, 22],
        iconAnchor: [18, 11]
      });
      if (!this.driveTeeMarker) {
        this.driveTeeMarker = L.marker([this.driveTeePos.lat, this.driveTeePos.lng], {
          icon: teeIcon
        }).addTo(this.map);
      } else {
        this.driveTeeMarker.setLatLng([this.driveTeePos.lat, this.driveTeePos.lng]);
      }

      if (this.driveLine) {
        this.map.removeLayer(this.driveLine);
      }
      if (this.golferPos) {
        this.driveLine = L.polyline(
          [
            [this.driveTeePos.lat, this.driveTeePos.lng],
            [this.golferPos.lat, this.golferPos.lng]
          ],
          {
            color: "#C89B2B",
            weight: 4,
            opacity: 0.95
          }
        ).addTo(this.map);
      }
    }
  }

  getMetrics() {
    const centerMeters = this.golferPos && this.pinPos ? haversineMeters(this.golferPos, this.pinPos) : null;
    const frontMeters = centerMeters !== null ? Math.max(0, centerMeters - 11) : null;
    const backMeters = centerMeters !== null ? centerMeters + 11 : null;

    const toLayupMeters = this.golferPos && this.layupPos ? haversineMeters(this.golferPos, this.layupPos) : null;
    const layupToPinMeters = this.layupPos && this.pinPos ? haversineMeters(this.layupPos, this.pinPos) : null;

    return {
      unit: this.unit,
      unitLabel: unitShortLabel(this.unit),
      layer: this.activeLayerKey,
      tapMode: this.tapMode,
      source: this.golferPos ? this.golferPos.source : "none",
      accuracyMeters: this.golferPos ? this.golferPos.accuracy : null,
      center: formatDistance(centerMeters, this.unit),
      front: formatDistance(frontMeters, this.unit),
      back: formatDistance(backMeters, this.unit),
      toLayup: formatDistance(toLayupMeters, this.unit),
      layupToPin: formatDistance(layupToPinMeters, this.unit),
      hasLayup: Boolean(this.layupPos),
      driveActive: Boolean(this.driveTeePos),
      driveDistance: formatDistance(this.driveDistanceMeters, this.unit),
      driveDistanceMeters: this.driveDistanceMeters,
      statusMessage: this.statusMessage
    };
  }

  emitState() {
    if (this.onUpdate) {
      this.onUpdate(this.getMetrics());
    }
  }
}
