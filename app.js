const map = L.map("map", {
  zoomControl: false,
  doubleClickZoom: false,
}).setView([23.8103, 90.4125], 15);

L.control.zoom({ position: "bottomleft" }).addTo(map);

const streetLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 22,
  maxNativeZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
});

const satelliteLayer = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    maxNativeZoom: 18,
    attribution:
      "Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    errorTileUrl:
      "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
  },
);

const satelliteLabelsLayer = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    maxNativeZoom: 18,
    attribution: "Labels &copy; Esri",
  },
);

streetLayer.addTo(map);

const state = {
  mode: "pan",
  points: [],
  markers: [],
  measureLine: null,
  measurePolygon: null,
  overlay: null,
  overlayHandlesVisible: true,
  overlayFineMode: false,
  mapLocked: false,
  selectedPointIndex: null,
  deletePointMode: false,
  searchMarker: null,
};

const els = {
  modeButtons: document.querySelectorAll(".mode-button"),
  searchForm: document.querySelector("#searchForm"),
  searchInput: document.querySelector("#searchInput"),
  activeLayer: document.querySelector("#activeLayer"),
  streetLayer: document.querySelector("#streetLayer"),
  satelliteLayer: document.querySelector("#satelliteLayer"),
  pointCount: document.querySelector("#pointCount"),
  areaPrimary: document.querySelector("#areaPrimary"),
  perimeterPrimary: document.querySelector("#perimeterPrimary"),
  unitList: document.querySelector("#unitList"),
  finishMeasure: document.querySelector("#finishMeasure"),
  deletePoint: document.querySelector("#deletePoint"),
  undoPoint: document.querySelector("#undoPoint"),
  clearMeasure: document.querySelector("#clearMeasure"),
  imageInput: document.querySelector("#imageInput"),
  opacityRange: document.querySelector("#opacityRange"),
  opacityValue: document.querySelector("#opacityValue"),
  overlayState: document.querySelector("#overlayState"),
  fitOverlay: document.querySelector("#fitOverlay"),
  toggleHandles: document.querySelector("#toggleHandles"),
  removeOverlay: document.querySelector("#removeOverlay"),
  overlayMoveUp: document.querySelector("#overlayMoveUp"),
  overlayMoveLeft: document.querySelector("#overlayMoveLeft"),
  overlayMoveRight: document.querySelector("#overlayMoveRight"),
  overlayMoveDown: document.querySelector("#overlayMoveDown"),
  overlayFine: document.querySelector("#overlayFine"),
  overlayRotateLeft: document.querySelector("#overlayRotateLeft"),
  overlayRotateRight: document.querySelector("#overlayRotateRight"),
  overlayScaleDown: document.querySelector("#overlayScaleDown"),
  overlayScaleUp: document.querySelector("#overlayScaleUp"),
  squareOverlay: document.querySelector("#squareOverlay"),
  lockMap: document.querySelector("#lockMap"),
  resetOverlay: document.querySelector("#resetOverlay"),
  statusCard: document.querySelector("#statusCard"),
};

const measureIcon = L.divIcon({
  className: "",
  html: '<span class="measure-marker"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const cornerIcon = L.divIcon({
  className: "",
  html: '<span class="corner-marker"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function refreshIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

document.querySelectorAll("[data-tooltip]").forEach((element) => {
  element.setAttribute("title", element.dataset.tooltip);
});

function setStatus(message) {
  els.statusCard.textContent = message;
}

function setBaseLayer(layerName) {
  const useSatellite = layerName === "satellite";
  if (useSatellite) {
    map.removeLayer(streetLayer);
    satelliteLayer.addTo(map);
    satelliteLabelsLayer.addTo(map);
    if (map.getZoom() > 19) {
      map.setZoom(19);
    }
  } else {
    map.removeLayer(satelliteLayer);
    map.removeLayer(satelliteLabelsLayer);
    streetLayer.addTo(map);
  }

  els.activeLayer.textContent = useSatellite ? "Satellite" : "Street";
  els.streetLayer.classList.toggle("is-active", !useSatellite);
  els.satelliteLayer.classList.toggle("is-active", useSatellite);
  setStatus(useSatellite ? "Satellite view" : "Street view");
}

function setMode(mode) {
  state.mode = mode;
  els.modeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === mode);
  });
  state.deletePointMode = false;
  els.deletePoint.classList.remove("is-active");
  map.getContainer().style.cursor = mode === "measure" ? "crosshair" : "";
  if (mode === "overlay" && state.overlay) {
    setOverlayHandles(true);
  }
  if (mode === "pan") {
    setStatus("Ready");
  }
  if (mode === "measure") {
    setStatus("Measure mode");
  }
  if (mode === "overlay") {
    setStatus(state.overlay ? "Overlay edit mode" : "Choose a map photo");
  }
}

function formatNumber(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat("en", { maximumFractionDigits }).format(value);
}

function formatArea(squareMeters) {
  if (squareMeters >= 1000000) return `${formatNumber(squareMeters / 1000000, 3)} km²`;
  if (squareMeters >= 10000) return `${formatNumber(squareMeters / 10000, 4)} ha`;
  return `${formatNumber(squareMeters, 2)} m²`;
}

function formatDistance(meters) {
  if (meters >= 1000) return `${formatNumber(meters / 1000, 3)} km`;
  return `${formatNumber(meters, 2)} m`;
}

function geodesicArea(latLngs) {
  if (latLngs.length < 3) return 0;
  const radius = 6378137;
  const d2r = Math.PI / 180;
  let area = 0;

  for (let i = 0; i < latLngs.length; i += 1) {
    const p1 = latLngs[i];
    const p2 = latLngs[(i + 1) % latLngs.length];
    area += (p2.lng - p1.lng) * d2r * (2 + Math.sin(p1.lat * d2r) + Math.sin(p2.lat * d2r));
  }

  return Math.abs((area * radius * radius) / 2);
}

function perimeter(latLngs) {
  if (latLngs.length < 2) return 0;
  let meters = 0;
  for (let i = 0; i < latLngs.length; i += 1) {
    const next = i === latLngs.length - 1 ? latLngs[0] : latLngs[i + 1];
    if (latLngs.length < 3 && i === latLngs.length - 1) break;
    meters += latLngs[i].distanceTo(next);
  }
  return meters;
}

function updateMeasureStats() {
  const area = geodesicArea(state.points);
  const edgeLength = perimeter(state.points);
  els.pointCount.textContent = `${state.points.length} pts`;
  els.areaPrimary.textContent = formatArea(area);
  els.perimeterPrimary.textContent = formatDistance(edgeLength);
  els.unitList.innerHTML = `
    <div><span>Hectare</span><strong>${formatNumber(area / 10000, 4)}</strong></div>
    <div><span>Acre</span><strong>${formatNumber(area / 4046.8564224, 4)}</strong></div>
    <div><span>Decimal</span><strong>${formatNumber(area / 40.468564224, 3)}</strong></div>
  `;
}

function setSelectedPoint(index) {
  state.selectedPointIndex = index;
  state.markers.forEach((marker, markerIndex) => {
    const point = marker.getElement()?.querySelector(".measure-marker");
    if (point) point.classList.toggle("is-selected", markerIndex === index);
  });
}

function removeMeasurePoint(index) {
  if (index < 0 || index >= state.markers.length) return;
  const marker = state.markers[index];
  marker.remove();
  state.markers.splice(index, 1);
  state.points.splice(index, 1);
  setSelectedPoint(null);
  redrawMeasure();
  setStatus(state.points.length ? `Removed point ${index + 1}` : "Boundary cleared");
}

function redrawMeasure() {
  if (state.measureLine) state.measureLine.remove();
  if (state.measurePolygon) state.measurePolygon.remove();

  if (state.points.length > 1) {
    state.measureLine = L.polyline(state.points, {
      color: "#176b54",
      weight: 3,
      dashArray: state.points.length > 2 ? null : "8, 8",
    }).addTo(map);
  }

  if (state.points.length > 2) {
    state.measurePolygon = L.polygon(state.points, {
      color: "#176b54",
      weight: 2,
      fillColor: "#176b54",
      fillOpacity: 0.18,
    }).addTo(map);
  }

  updateMeasureStats();
}

function addMeasurePoint(latlng) {
  const marker = L.marker(latlng, {
    icon: measureIcon,
    draggable: true,
    keyboard: false,
    bubblingMouseEvents: false,
  }).addTo(map);

  marker.on("drag", () => {
    const index = state.markers.indexOf(marker);
    if (index >= 0) {
      state.points[index] = marker.getLatLng();
      setSelectedPoint(index);
      redrawMeasure();
    }
  });

  state.points.push(latlng);
  state.markers.push(marker);
  marker.on("click", () => {
    const index = state.markers.indexOf(marker);
    if (index < 0) return;
    if (state.deletePointMode) {
      removeMeasurePoint(index);
      state.deletePointMode = false;
      els.deletePoint.classList.remove("is-active");
      map.getContainer().style.cursor = state.mode === "measure" ? "crosshair" : "";
      return;
    }
    setSelectedPoint(index);
    setStatus(`Point ${index + 1} selected`);
  });
  redrawMeasure();
  setStatus(`${state.points.length} boundary point${state.points.length === 1 ? "" : "s"}`);
}

function undoMeasurePoint() {
  const marker = state.markers.pop();
  if (marker) marker.remove();
  state.points.pop();
  setSelectedPoint(null);
  redrawMeasure();
  setStatus(state.points.length ? `${state.points.length} boundary points` : "Boundary cleared");
}

function clearMeasure() {
  state.markers.forEach((marker) => marker.remove());
  state.markers = [];
  state.points = [];
  if (state.measureLine) state.measureLine.remove();
  if (state.measurePolygon) state.measurePolygon.remove();
  state.measureLine = null;
  state.measurePolygon = null;
  state.selectedPointIndex = null;
  state.deletePointMode = false;
  els.deletePoint.classList.remove("is-active");
  updateMeasureStats();
  setStatus("Boundary cleared");
}

function requestPointRemoval() {
  if (!state.markers.length) {
    setStatus("No boundary points");
    return;
  }

  if (state.selectedPointIndex !== null) {
    removeMeasurePoint(state.selectedPointIndex);
    return;
  }

  state.deletePointMode = !state.deletePointMode;
  els.deletePoint.classList.toggle("is-active", state.deletePointMode);
  map.getContainer().style.cursor = state.deletePointMode ? "not-allowed" : state.mode === "measure" ? "crosshair" : "";
  setStatus(state.deletePointMode ? "Tap a point to remove" : "Remove point canceled");
}

function finishMeasure() {
  if (state.points.length < 3) {
    setStatus("Add at least 3 points");
    return;
  }
  setMode("pan");
  const bounds = L.latLngBounds(state.points);
  map.fitBounds(bounds.pad(0.24), { animate: true, maxZoom: 20 });
  setStatus(`Area ${formatArea(geodesicArea(state.points))}`);
}

class WarpedImageOverlay extends L.Layer {
  constructor(url, options = {}) {
    super(options);
    this.url = url;
    this.opacity = options.opacity ?? 0.72;
    this.corners = options.corners;
    this.handles = [];
  }

  onAdd(targetMap) {
    this.map = targetMap;
    this.pane = targetMap.getPane("overlayPane");
    this.image = L.DomUtil.create("img", "warped-overlay", this.pane);
    this.image.src = this.url;
    this.image.alt = "Uploaded map overlay";
    this.image.draggable = false;
    this.image.style.opacity = this.opacity;

    this.image.onload = () => {
      this.naturalWidth = this.image.naturalWidth || 1200;
      this.naturalHeight = this.image.naturalHeight || 800;
      this.image.style.width = `${this.naturalWidth}px`;
      this.image.style.height = `${this.naturalHeight}px`;
      this.update();
    };

    this.createHandles();
    targetMap.on("zoom viewreset move resize", this.update, this);
    this.update();
  }

  onRemove(targetMap) {
    targetMap.off("zoom viewreset move resize", this.update, this);
    this.handles.forEach((marker) => marker.remove());
    this.handles = [];
    if (this.image) this.image.remove();
  }

  createHandles() {
    this.handles = this.corners.map((corner, index) => {
      const marker = L.marker(corner, {
        icon: cornerIcon,
        draggable: true,
        keyboard: false,
        bubblingMouseEvents: false,
        zIndexOffset: 900,
      }).addTo(this.map);

      marker.on("drag dragend", () => {
        this.corners[index] = marker.getLatLng();
        this.update();
      });

      return marker;
    });
  }

  setOpacity(value) {
    this.opacity = value;
    if (this.image) this.image.style.opacity = value;
  }

  setHandlesVisible(visible) {
    this.handles.forEach((marker) => {
      const element = marker.getElement();
      if (element) element.style.display = visible ? "" : "none";
    });
  }

  fitToView() {
    this.corners = defaultOverlayCorners();
    this.handles.forEach((marker, index) => marker.setLatLng(this.corners[index]));
    this.update();
  }

  getLayerPoints() {
    return this.corners.map((corner) => this.map.latLngToLayerPoint(corner));
  }

  setCornersFromLayerPoints(points) {
    this.corners = points.map((point) => this.map.layerPointToLatLng(point));
    this.handles.forEach((marker, index) => marker.setLatLng(this.corners[index]));
    this.update();
  }

  centerPoint(points) {
    return points.reduce(
      (total, point) => L.point(total.x + point.x / points.length, total.y + point.y / points.length),
      L.point(0, 0),
    );
  }

  pan(dx, dy) {
    const points = this.getLayerPoints().map((point) => L.point(point.x + dx, point.y + dy));
    this.setCornersFromLayerPoints(points);
  }

  rotate(degrees) {
    const points = this.getLayerPoints();
    const center = this.centerPoint(points);
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const rotated = points.map((point) => {
      const dx = point.x - center.x;
      const dy = point.y - center.y;
      return L.point(center.x + dx * cos - dy * sin, center.y + dx * sin + dy * cos);
    });
    this.setCornersFromLayerPoints(rotated);
  }

  scale(factor) {
    const points = this.getLayerPoints();
    const center = this.centerPoint(points);
    this.corners = points.map((point) => {
      const scaled = L.point(center.x + (point.x - center.x) * factor, center.y + (point.y - center.y) * factor);
      return this.map.layerPointToLatLng(scaled);
    });
    this.handles.forEach((marker, index) => marker.setLatLng(this.corners[index]));
    this.update();
  }

  squareUp() {
    const points = this.getLayerPoints();
    const center = this.centerPoint(points);
    const topWidth = points[0].distanceTo(points[1]);
    const bottomWidth = points[3].distanceTo(points[2]);
    const rightHeight = points[1].distanceTo(points[2]);
    const leftHeight = points[0].distanceTo(points[3]);
    const width = (topWidth + bottomWidth) / 2;
    const height = (rightHeight + leftHeight) / 2;
    const topVector = L.point(points[1].x - points[0].x, points[1].y - points[0].y);
    const bottomVector = L.point(points[2].x - points[3].x, points[2].y - points[3].y);
    const angle = Math.atan2(topVector.y + bottomVector.y, topVector.x + bottomVector.x);
    const xAxis = L.point(Math.cos(angle), Math.sin(angle));
    const yAxis = L.point(-Math.sin(angle), Math.cos(angle));
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const squared = [
      L.point(center.x - xAxis.x * halfWidth - yAxis.x * halfHeight, center.y - xAxis.y * halfWidth - yAxis.y * halfHeight),
      L.point(center.x + xAxis.x * halfWidth - yAxis.x * halfHeight, center.y + xAxis.y * halfWidth - yAxis.y * halfHeight),
      L.point(center.x + xAxis.x * halfWidth + yAxis.x * halfHeight, center.y + xAxis.y * halfWidth + yAxis.y * halfHeight),
      L.point(center.x - xAxis.x * halfWidth + yAxis.x * halfHeight, center.y - xAxis.y * halfWidth + yAxis.y * halfHeight),
    ];
    this.setCornersFromLayerPoints(squared);
  }

  update() {
    if (!this.map || !this.image || !this.naturalWidth || !this.naturalHeight) return;
    const points = this.corners.map((corner) => this.map.latLngToLayerPoint(corner));
    const matrix = getProjectiveTransform(
      [
        [0, 0],
        [this.naturalWidth, 0],
        [this.naturalWidth, this.naturalHeight],
        [0, this.naturalHeight],
      ],
      points.map((point) => [point.x, point.y]),
    );

    if (!matrix) return;
    this.image.style.transform = matrixToCss(matrix);
  }
}

function solveLinearSystem(matrix, vector) {
  const size = vector.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }

    if (Math.abs(rows[pivot][column]) < 1e-10) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];

    const divisor = rows[column][column];
    for (let cell = column; cell <= size; cell += 1) rows[column][cell] /= divisor;

    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column];
      for (let cell = column; cell <= size; cell += 1) {
        rows[row][cell] -= factor * rows[column][cell];
      }
    }
  }

  return rows.map((row) => row[size]);
}

function getProjectiveTransform(source, destination) {
  const matrix = [];
  const vector = [];

  for (let i = 0; i < 4; i += 1) {
    const [x, y] = source[i];
    const [u, v] = destination[i];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    vector.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    vector.push(v);
  }

  const solution = solveLinearSystem(matrix, vector);
  if (!solution) return null;
  const [a, b, c, d, e, f, g, h] = solution;
  return { a, b, c, d, e, f, g, h };
}

function matrixToCss({ a, b, c, d, e, f, g, h }) {
  const values = [a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1];
  return `matrix3d(${values.map((value) => Number(value.toFixed(12))).join(",")})`;
}

function defaultOverlayCorners() {
  const bounds = map.getBounds();
  const north = bounds.getNorth();
  const south = bounds.getSouth();
  const east = bounds.getEast();
  const west = bounds.getWest();
  const latInset = (north - south) * 0.22;
  const lngInset = (east - west) * 0.22;

  return [
    L.latLng(north - latInset, west + lngInset),
    L.latLng(north - latInset, east - lngInset),
    L.latLng(south + latInset, east - lngInset),
    L.latLng(south + latInset, west + lngInset),
  ];
}

function addOverlay(file) {
  if (!file) return;
  if (state.overlay) {
    map.removeLayer(state.overlay);
  }

  const url = URL.createObjectURL(file);
  state.overlay = new WarpedImageOverlay(url, {
    corners: defaultOverlayCorners(),
    opacity: Number(els.opacityRange.value) / 100,
  }).addTo(map);
  state.overlayHandlesVisible = true;
  els.overlayState.textContent = "Loaded";
  setMode("overlay");
  setStatus(file.name);
}

function setOverlayHandles(visible) {
  state.overlayHandlesVisible = visible;
  if (state.overlay) state.overlay.setHandlesVisible(visible);
  els.toggleHandles.classList.toggle("primary", visible && Boolean(state.overlay));
}

function removeOverlay() {
  if (state.overlay) {
    map.removeLayer(state.overlay);
    state.overlay = null;
  }
  setMapLocked(false);
  els.overlayState.textContent = "None";
  setStatus("Overlay removed");
}

function requireOverlay() {
  if (state.overlay) return true;
  setStatus("No overlay loaded");
  return false;
}

function overlayMoveStep() {
  return state.overlayFineMode ? 3 : 14;
}

function overlayRotateStep() {
  return state.overlayFineMode ? 0.4 : 2;
}

function setMapLocked(locked) {
  state.mapLocked = locked;
  els.lockMap.classList.toggle("is-active", locked);
  els.lockMap.dataset.tooltip = locked ? "Unlock map" : "Lock map while aligning";
  els.lockMap.setAttribute("title", els.lockMap.dataset.tooltip);
  els.lockMap.setAttribute("aria-label", els.lockMap.dataset.tooltip);
  els.lockMap.innerHTML = `<i data-lucide="${locked ? "unlock" : "lock"}" aria-hidden="true"></i>`;
  refreshIcons();
  if (locked) {
    map.dragging.disable();
    map.touchZoom.disable();
    map.doubleClickZoom.disable();
    map.scrollWheelZoom.disable();
    setStatus("Map locked");
  } else {
    map.dragging.enable();
    map.touchZoom.enable();
    map.doubleClickZoom.disable();
    map.scrollWheelZoom.enable();
  }
}

async function searchArea(event) {
  event.preventDefault();
  const query = els.searchInput.value.trim();
  if (!query) return;

  setStatus("Searching...");
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("q", query);

    const response = await fetch(url);
    if (!response.ok) throw new Error("Search failed");
    const [result] = await response.json();

    if (!result) {
      setStatus("No place found");
      return;
    }

    if (state.searchMarker) state.searchMarker.remove();
    const latlng = L.latLng(Number(result.lat), Number(result.lon));
    state.searchMarker = L.marker(latlng, { title: result.display_name }).addTo(map);

    if (result.boundingbox) {
      const [south, north, west, east] = result.boundingbox.map(Number);
      map.fitBounds(
        [
          [south, west],
          [north, east],
        ],
        { maxZoom: 18, animate: true },
      );
    } else {
      map.setView(latlng, 17);
    }

    setStatus(result.display_name.split(",").slice(0, 3).join(","));
  } catch (error) {
    setStatus("Search unavailable");
  }
}

els.modeButtons.forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

els.searchForm.addEventListener("submit", searchArea);
els.streetLayer.addEventListener("click", () => setBaseLayer("street"));
els.satelliteLayer.addEventListener("click", () => setBaseLayer("satellite"));

map.on("click", (event) => {
  if (state.deletePointMode) {
    setStatus("Tap a point to remove");
    return;
  }
  if (state.mode === "measure") addMeasurePoint(event.latlng);
});

els.finishMeasure.addEventListener("click", finishMeasure);
els.deletePoint.addEventListener("click", requestPointRemoval);
els.undoPoint.addEventListener("click", undoMeasurePoint);
els.clearMeasure.addEventListener("click", clearMeasure);

els.imageInput.addEventListener("change", (event) => {
  addOverlay(event.target.files?.[0]);
  event.target.value = "";
});

els.opacityRange.addEventListener("input", () => {
  const value = Number(els.opacityRange.value);
  els.opacityValue.value = `${value}%`;
  if (state.overlay) state.overlay.setOpacity(value / 100);
});

els.fitOverlay.addEventListener("click", () => {
  if (!state.overlay) return setStatus("No overlay loaded");
  state.overlay.fitToView();
  setOverlayHandles(true);
  setStatus("Overlay fitted");
});

els.toggleHandles.addEventListener("click", () => {
  if (!state.overlay) return setStatus("No overlay loaded");
  setOverlayHandles(!state.overlayHandlesVisible);
});

els.removeOverlay.addEventListener("click", removeOverlay);
els.overlayMoveUp.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.pan(0, -overlayMoveStep());
  setStatus("Overlay moved up");
});
els.overlayMoveLeft.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.pan(-overlayMoveStep(), 0);
  setStatus("Overlay moved left");
});
els.overlayMoveRight.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.pan(overlayMoveStep(), 0);
  setStatus("Overlay moved right");
});
els.overlayMoveDown.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.pan(0, overlayMoveStep());
  setStatus("Overlay moved down");
});
els.overlayFine.addEventListener("click", () => {
  state.overlayFineMode = !state.overlayFineMode;
  els.overlayFine.classList.toggle("is-active", state.overlayFineMode);
  setStatus(state.overlayFineMode ? "Fine alignment" : "Coarse alignment");
});
els.overlayRotateLeft.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.rotate(-overlayRotateStep());
  setStatus("Overlay rotated left");
});
els.overlayRotateRight.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.rotate(overlayRotateStep());
  setStatus("Overlay rotated right");
});
els.overlayScaleDown.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.scale(state.overlayFineMode ? 0.985 : 0.94);
  setStatus("Overlay smaller");
});
els.overlayScaleUp.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.scale(state.overlayFineMode ? 1.015 : 1.06);
  setStatus("Overlay larger");
});
els.squareOverlay.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.squareUp();
  setOverlayHandles(true);
  setStatus("Overlay squared");
});
els.lockMap.addEventListener("click", () => {
  if (!requireOverlay()) return;
  setMapLocked(!state.mapLocked);
});
els.resetOverlay.addEventListener("click", () => {
  if (!requireOverlay()) return;
  state.overlay.fitToView();
  setOverlayHandles(true);
  setStatus("Overlay reset");
});

updateMeasureStats();
setOverlayHandles(true);
refreshIcons();
