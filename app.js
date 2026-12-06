/*
 * Atlas of Disasters - app.js
 * Made by Samartha S
 *
 * Pulls earthquake data from USGS and natural events from NASA EONET,
 * puts both on a Leaflet map, and lets the user filter them.
 *
 * Flow: loadData() -> normalise* -> applyFilters() -> renderMap / renderEventList
 */

// Public key for the CARTO basemap tiles. It is visible in the browser, so
// it should be restricted to the site's domain in the CARTO dashboard.
const CARTO_API_KEY = 'cb1_5lvz_1_bfa6ef9db1e9b6965d873b4f';

// Both feeds are free and need no authentication.
const DATA_SOURCES = {
  earthquakes: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson',
  nasaEvents: 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=500'
};

// Label and marker colour for each EONET category id. Anything we don't
// recognise falls back to 'other'.
const CATEGORY_STYLES = {
  earthquakes: { label: 'Earthquake', color: '#7b4b94' },
  wildfires: { label: 'Wildfire', color: '#dd6a1f' },
  severeStorms: { label: 'Severe storm', color: '#2f6fb0' },
  volcanoes: { label: 'Volcano', color: '#7a2230' },
  floods: { label: 'Flood', color: '#1f9aa8' },
  landslides: { label: 'Landslide', color: '#8c6a47' },
  drought: { label: 'Drought', color: '#c9a227' },
  tempExtremes: { label: 'Temperature extreme', color: '#c2477a' },
  dustHaze: { label: 'Dust and haze', color: '#a39363' },
  snow: { label: 'Snow', color: '#7fb0d6' },
  seaLakeIce: { label: 'Sea and lake ice', color: '#6c8ea4' },
  other: { label: 'Other event', color: '#6b6558' }
};

// The sidebar list is capped so it stays quick to render. The map still
// shows every event that matches the filters.
const LIST_LIMIT = 70;

// Everything the page needs to remember. Raw data is kept apart from the
// filtered list so changing a filter doesn't mean fetching again.
const state = {
  map: null,
  earthquakeLayer: null,
  nasaLayer: null,
  nasaAreaLayer: null,
  earthquakes: [],
  nasaEvents: [],
  visibleEvents: [],
  selectedEventId: null,
  isLoading: false
};

// Look up the page elements once, up front.
const $ = (id) => document.getElementById(id);
const elements = {
  statusText: $('status-text'),
  statusDot: $('status-dot'),
  totalEvents: $('total-events'),
  earthquakeCount: $('earthquake-count'),
  otherCount: $('other-count'),
  eventType: $('event-type'),
  quakeMin: $('quake-min'),
  magnitudeValue: $('magnitude-value'),
  showEarthquakes: $('show-earthquakes'),
  showNasa: $('show-nasa'),
  eventList: $('event-list'),
  visibleCount: $('visible-count'),
  lastUpdated: $('last-updated'),
  refreshButton: $('refresh-button'),
  fitWorld: $('fit-world'),
  resetFilters: $('reset-filters'),
  legendItems: $('legend-items'),
  toast: $('toast')
};

// Short date for the list, e.g. "6 Dec 2026".
function formatDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

// Full date and time for popups. USGS times are UTC, so say so.
function formatDateTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date) + ' UTC';
}

// Titles and descriptions come from outside, so escape them before they
// go into any HTML string.
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function categoryStyle(categoryId) {
  return CATEGORY_STYLES[categoryId] || CATEGORY_STYLES.other;
}

// Earthquakes already have a place name. NASA events only have coordinates.
function describeLocation(event) {
  if (event.category === 'earthquakes') return event.description;
  const coords = `${event.latitude.toFixed(2)}°, ${event.longitude.toFixed(2)}°`;
  return event.isAreaGeometry ? `${coords} (area)` : coords;
}

// Sets up the map, the basemap tiles and the two marker cluster groups.
function initialiseMap() {
  state.map = L.map('map', {
    center: [18, 8],
    zoom: 2,
    minZoom: 2,
    maxZoom: 10,
    worldCopyJump: true,
    zoomControl: false,
    preferCanvas: true
  });

  L.tileLayer(`https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CARTO_API_KEY)}`, {
    maxZoom: 20,
    maxNativeZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a> · Data: USGS, NASA EONET'
  }).addTo(state.map);

  L.control.zoom({ position: 'bottomright' }).addTo(state.map);

  // Cluster nearby markers when zoomed out; they separate again at zoom 7.
  const clusterOptions = {
    chunkedLoading: true,
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: true,
    maxClusterRadius: 48,
    disableClusteringAtZoom: 7
  };
  state.earthquakeLayer = L.markerClusterGroup(clusterOptions).addTo(state.map);
  state.nasaLayer = L.markerClusterGroup(clusterOptions).addTo(state.map);
  // Area events (polygons) can't be clustered, so they get their own layer.
  state.nasaAreaLayer = L.layerGroup().addTo(state.map);
}

// Small wrapper so an HTTP error becomes a real error we can catch.
async function fetchJSON(url) {
  const response = await fetch(url, { headers: { Accept: 'application/geo+json, application/json' } });
  if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
  return response.json();
}

// Turn a USGS feature into the same shape we use for NASA events.
// Note GeoJSON order is [longitude, latitude, depth].
function normaliseEarthquakes(collection) {
  return (collection.features || []).map((feature) => {
    const properties = feature.properties || {};
    const coordinates = feature.geometry?.coordinates || [];
    return {
      id: `usgs-${feature.id}`,
      source: 'USGS',
      category: 'earthquakes',
      title: properties.title || 'Earthquake',
      description: properties.place || 'Location not specified',
      longitude: Number(coordinates[0]),
      latitude: Number(coordinates[1]),
      depthKm: Number(coordinates[2]),
      magnitude: Number(properties.mag),
      date: properties.time ? new Date(properties.time).toISOString() : null,
      url: properties.url || 'https://earthquake.usgs.gov/earthquakes/map/'
    };
  }).filter((event) => Number.isFinite(event.latitude) && Number.isFinite(event.longitude));
}

// Area events are drawn with their own geometry; this centre is used only for
// list display and navigation.
function geometryCentre(geometry) {
  // Simple average of every vertex. Good enough to place a list entry,
  // not a true centroid.
  if (!geometry) return null;
  if (geometry.type === 'Point') return geometry.coordinates;

  const points = [];
  (function collect(value) {
    if (!Array.isArray(value)) return;
    if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
      points.push(value);
      return;
    }
    value.forEach(collect);
  })(geometry.coordinates);
  if (!points.length) return null;

  return [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length
  ];
}

// Same idea as the earthquakes, but EONET gives a mix of points and polygons.
function normaliseNasaEvents(collection) {
  return (collection.features || []).map((feature) => {
    const properties = feature.properties || {};
    const coordinate = geometryCentre(feature.geometry);
    if (!coordinate) return null;
    return {
      id: `nasa-${properties.id || feature.id}`,
      source: 'NASA EONET',
      category: CATEGORY_STYLES[properties.categories?.[0]?.id] ? properties.categories[0].id : 'other',
      title: properties.title || 'Natural event',
      description: properties.description || '',
      longitude: Number(coordinate[0]),
      latitude: Number(coordinate[1]),
      date: properties.date || properties.geometryDates?.[0] || null,
      url: properties.link || 'https://eonet.gsfc.nasa.gov/',
      geometry: feature.geometry,
      isAreaGeometry: feature.geometry?.type !== 'Point'
    };
  }).filter((event) => event && Number.isFinite(event.latitude) && Number.isFinite(event.longitude));
}

// Updates the little status indicator in the header.
function setStatus(kind, text) {
  elements.statusDot.className = 'status-dot' + (kind ? ` ${kind}` : '');
  elements.statusText.textContent = text;
}

// Fetches both feeds at the same time. If one fails the other still shows,
// and we tell the user which one is missing.
async function loadData() {
  if (state.isLoading) return;
  state.isLoading = true;
  elements.refreshButton.classList.add('is-loading');
  setStatus('', 'Updating');

  const [earthquakeResult, nasaResult] = await Promise.allSettled([
    fetchJSON(DATA_SOURCES.earthquakes),
    fetchJSON(DATA_SOURCES.nasaEvents)
  ]);

  const errors = [];
  if (earthquakeResult.status === 'fulfilled') {
    state.earthquakes = normaliseEarthquakes(earthquakeResult.value);
  } else {
    errors.push('USGS earthquake feed');
    console.error('USGS feed could not be loaded:', earthquakeResult.reason);
  }

  if (nasaResult.status === 'fulfilled') {
    state.nasaEvents = normaliseNasaEvents(nasaResult.value);
  } else {
    errors.push('NASA EONET feed');
    console.error('NASA EONET feed could not be loaded:', nasaResult.reason);
  }

  elements.lastUpdated.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (errors.length === 0) setStatus('ok', 'Data up to date');
  else if (errors.length === 2) setStatus('error', 'Sources unavailable');
  else setStatus('error', 'Partial data');

  state.isLoading = false;
  elements.refreshButton.classList.remove('is-loading');
  applyFilters();

  if (errors.length) showToast(`Could not load the ${errors.join(' and ')}. Check your connection and refresh.`);
}

// Applies the sidebar controls to the data we already have, newest first.
function getFilteredEvents() {
  const category = elements.eventType.value;
  const minimumMagnitude = Number(elements.quakeMin.value);

  const earthquakes = elements.showEarthquakes.checked && (category === 'all' || category === 'earthquakes')
    ? state.earthquakes.filter((e) => Number.isFinite(e.magnitude) && e.magnitude >= minimumMagnitude)
    : [];

  const nasaEvents = elements.showNasa.checked && category !== 'earthquakes'
    ? state.nasaEvents.filter((e) => category === 'all' || e.category === category)
    : [];

  return [...earthquakes, ...nasaEvents].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

// The legend lists only the event types currently on the map, using the same
// colours as the markers so the two can't drift apart.
function renderLegend() {
  const present = [...new Set(state.visibleEvents.map((e) => e.category))]
    .map((id) => (CATEGORY_STYLES[id] ? id : 'other'));
  const ids = [...new Set(present)];
  elements.legendItems.innerHTML = ids.map((id) => {
    const style = categoryStyle(id);
    return `<div class="legend-item"><span class="swatch" style="background:${style.color}"></span>${escapeHTML(style.label)}</div>`;
  }).join('') || '<div class="legend-item">No events shown</div>';
}

// Re-run whenever a control changes.
function applyFilters() {
  state.visibleEvents = getFilteredEvents();
  if (state.selectedEventId && !state.visibleEvents.some((e) => e.id === state.selectedEventId)) {
    state.selectedEventId = null; // the selected event was filtered out
  }
  renderMap();
  renderEventList();
  renderLegend();
  updateMetrics();
}

// Attaches the popup and click behaviour shared by every kind of marker.
function bindEvent(layer, event) {
  layer.eventId = event.id;
  layer.bindPopup(createPopup(event));
  layer.on('click', () => selectEvent(event.id, false));
  return layer;
}

function renderEarthquakes(events) {
  state.earthquakeLayer.clearLayers();
  const color = categoryStyle('earthquakes').color;
  events.forEach((event) => {
    // Bigger quakes get bigger circles, within a sensible range.
    const radius = Math.max(4, Math.min(12, 3 + event.magnitude * 0.85));
    bindEvent(L.circleMarker([event.latitude, event.longitude], {
      radius, color: '#fffdf8', weight: 1, fillColor: color, fillOpacity: 0.85
    }), event).addTo(state.earthquakeLayer);
  });
}

// Points go in the cluster layer; polygons and lines are drawn as shapes.
function renderNasaEvents(events) {
  state.nasaLayer.clearLayers();
  state.nasaAreaLayer.clearLayers();
  events.forEach((event) => {
    const { color } = categoryStyle(event.category);
    if (event.geometry && event.geometry.type !== 'Point') {
      bindEvent(L.geoJSON(event.geometry, {
        style: { color, weight: 1.5, opacity: 0.9, fillColor: color, fillOpacity: 0.14 },
        pointToLayer: (_f, latlng) => L.circleMarker(latlng, {
          radius: 5, color: '#fffdf8', weight: 1, fillColor: color, fillOpacity: 0.9
        })
      }), event).addTo(state.nasaAreaLayer);
    } else {
      bindEvent(L.circleMarker([event.latitude, event.longitude], {
        radius: 6, color: '#fffdf8', weight: 1, fillColor: color, fillOpacity: 0.9
      }), event).addTo(state.nasaLayer);
    }
  });
}

function renderMap() {
  const events = state.visibleEvents;
  renderEarthquakes(events.filter((e) => e.category === 'earthquakes'));
  renderNasaEvents(events.filter((e) => e.category !== 'earthquakes'));
}

// Builds the popup HTML for a marker.
function createPopup(event) {
  const style = categoryStyle(event.category);
  const rows = [];
  if (event.category === 'earthquakes') {
    if (Number.isFinite(event.magnitude)) rows.push(['Magnitude', event.magnitude.toFixed(1)]);
    rows.push(['Depth', Number.isFinite(event.depthKm) ? `${event.depthKm.toFixed(1)} km` : 'Not reported']);
    rows.push(['Location', event.description]);
  } else {
    rows.push(['Coordinates', describeLocation(event)]);
    if (event.description) rows.push(['Note', event.description]);
  }
  rows.push(['Time', formatDateTime(event.date)]);
  rows.push(['Source', event.source]);

  return `<div class="popup-kicker"><span class="dot" style="background:${style.color}"></span>${escapeHTML(style.label)}</div>
    <div class="popup-title">${escapeHTML(event.title)}</div>
    ${rows.map(([k, v]) => `<div class="popup-row"><span>${escapeHTML(k)}</span><span>${escapeHTML(v)}</span></div>`).join('')}
    <a class="popup-link" href="${escapeHTML(event.url)}" target="_blank" rel="noopener noreferrer">View source record</a>`;
}

// Draws the sidebar list (clicks are handled once in attachControls).
function renderEventList() {
  const events = state.visibleEvents.slice(0, LIST_LIMIT);
  elements.visibleCount.textContent = state.visibleEvents.length.toLocaleString();

  if (!events.length) {
    elements.eventList.innerHTML = '<div class="empty">No events match these filters.</div>';
    return;
  }

  const cards = events.map((event) => {
    const style = categoryStyle(event.category);
    const magnitude = event.category === 'earthquakes' && Number.isFinite(event.magnitude)
      ? `M ${event.magnitude.toFixed(1)} · ` : '';
    return `<button class="event-card${state.selectedEventId === event.id ? ' selected' : ''}" type="button" data-event-id="${escapeHTML(event.id)}">
      <div class="event-top"><span class="event-type"><span class="dot" style="background:${style.color}"></span>${escapeHTML(style.label)}</span><span class="event-date">${escapeHTML(formatDate(event.date))}</span></div>
      <div class="event-title">${escapeHTML(event.title)}</div>
      <div class="event-meta">${escapeHTML(magnitude + describeLocation(event))}</div>
    </button>`;
  }).join('');

  const remaining = state.visibleEvents.length - events.length;
  const note = remaining > 0
    ? `<div class="more-note">Showing the ${LIST_LIMIT} most recent events. Narrow the filters to see the other ${remaining.toLocaleString()}.</div>`
    : '';
  elements.eventList.innerHTML = cards + note;
}

// Totals in the summary strip.
function updateMetrics() {
  const total = state.visibleEvents.length;
  const quakes = state.visibleEvents.filter((e) => e.category === 'earthquakes').length;
  elements.totalEvents.textContent = total.toLocaleString();
  elements.earthquakeCount.textContent = quakes.toLocaleString();
  elements.otherCount.textContent = (total - quakes).toLocaleString();
}

// Called from both the list and the map. Only the list click moves the map.
function selectEvent(eventId, panToEvent) {
  const event = state.visibleEvents.find((item) => item.id === eventId);
  if (!event) return;
  state.selectedEventId = eventId;
  renderEventList();
  if (!panToEvent) return;

  // Open the popup after the fly animation ends, otherwise the map moves
  // out from under it.
  state.map.once('moveend', () => {
    [state.earthquakeLayer, state.nasaLayer, state.nasaAreaLayer].forEach((group) => {
      group.eachLayer((layer) => { if (layer.eventId === event.id) layer.openPopup(); });
    });
  });
  state.map.flyTo([event.latitude, event.longitude], Math.max(state.map.getZoom(), 8), { duration: 0.65 });
}

let toastTimer;
function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 4200);
}

function resetFilters() {
  elements.eventType.value = 'all';
  elements.quakeMin.value = '0';
  elements.magnitudeValue.textContent = '0.0+';
  elements.showEarthquakes.checked = true;
  elements.showNasa.checked = true;
  applyFilters();
}

function attachControls() {
  // One click listener on the list covers every card, even after re-renders.
  elements.eventType.addEventListener('change', applyFilters);
  elements.quakeMin.addEventListener('input', () => {
    elements.magnitudeValue.textContent = `${Number(elements.quakeMin.value).toFixed(1)}+`;
    applyFilters();
  });
  elements.showEarthquakes.addEventListener('change', applyFilters);
  elements.showNasa.addEventListener('change', applyFilters);
  elements.refreshButton.addEventListener('click', loadData);
  elements.resetFilters.addEventListener('click', resetFilters);
  elements.fitWorld.addEventListener('click', () => state.map.setView([18, 8], 2));
  elements.eventList.addEventListener('click', (e) => {
    const card = e.target.closest('[data-event-id]');
    if (card) selectEvent(card.dataset.eventId, true);
  });
}

function start() {
  initialiseMap();
  attachControls();
  loadData().then(() => { if (window.AtlasTour) window.AtlasTour.autoStart(); });
  // Leaflet can measure the container before the layout settles, so
  // recheck its size shortly after load.
  window.setTimeout(() => state.map.invalidateSize(), 250);
}

start();
