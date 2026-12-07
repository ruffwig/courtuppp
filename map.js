// This file manages the map and markers. It contains functions to display the courts on the map, fetch weather, and nearby transport.

let map, markers = [], transportMarkers = [], courtsData = [];
const iconUser = L.icon({ iconUrl: "https://cdn-icons-png.flaticon.com/512/484/484167.png", iconSize: [32, 32] });

function initMap() {
  map = L.map('map', { zoomControl: false }).setView([43.6108, 3.8767], 13);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  // Fond carto style Plans iPhone : clair, pastel, eau bleue, parcs verts
  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO'
  }).addTo(map);
}

function renderMarkers() {
  markers.forEach(m => map.removeLayer(m));
  markers = [];
  courtsData.forEach(t => {
    const popupContent = `
      <div class="court-popup">
        <div class="court-name">${t.name}</div>
        <div class="court-state">${t.etat}</div>
        <div id="weather-${t.id}"></div>
        <div id="transport-${t.id}" style="display:none;"></div>
      </div>`;

    const icon = L.divIcon({
      className: 'custom-court-marker',
      html: `<div style="position:relative;width:42px;height:42px;border-radius:50%;border:3px solid #f97316;overflow:hidden;background:#111827;"></div>`,
      iconSize: [42, 42], iconAnchor: [21, 42], popupAnchor: [0, -42]
    });

    const marker = L.marker([t.lat, t.lng], { icon }).addTo(map).bindPopup(popupContent, { maxWidth: 290 });
    marker.on('popupopen', () => fetchWeather(t.lat, t.lng, t.id));
    markers.push(marker);
  });
}

async function fetchWeather(lat, lng, id) {
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`);
    const data = await res.json();
    if (data?.current_weather) {
      const temp = Math.round(data.current_weather.temperature);
      const code = data.current_weather.weathercode;
      const cond = code >= 51 ? "Pluie 💧" : code >= 3 ? "Nuageux ☁️" : "Dégagé ☀️";
      const el = document.getElementById(`weather-${id}`);
      if (el) el.innerHTML = `<span><i class="fa-solid fa-temperature-half"></i> <b>${temp}°C</b> — ${cond}</span>`;
    }
  } catch (e) {}
}

async function fetchTransportsProches(lat, lng, id, placeOnMap = false) {
  const box = document.getElementById(`transport-${id}`);
  if (box) { box.style.display = "block"; box.innerHTML = "⏳ Recherche des arrêts..."; }
  if (placeOnMap) { transportMarkers.forEach(m => map.removeLayer(m)); transportMarkers = []; }

  const query = `[out:json];(node(around:450,${lat},${lng})["railway"="tram_stop"];node(around:450,${lat},${lng})["highway"="bus_stop"];);out body;`;
  try {
    const res = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (data?.elements?.length > 0) {
      let html = `<ul style="margin:0;padding-left:12px;">`;
      data.elements.forEach(el => {
        const name = el.tags.name || "Station";
        const line = el.tags.route_ref || el.tags.line || "Tram/Bus";
        html += `<li><b>${name}</b> (${line})</li>`;
        if (placeOnMap) {
          const transportMarker = L.marker([el.lat, el.lon]).addTo(map);
          transportMarkers.push(transportMarker);
        }
      });
      html += `</ul>`;
      if (box) box.innerHTML = html;
    } else { if (box) box.innerHTML = "❌ Aucun arrêt proche."; }
  } catch (e) { if (box) box.innerHTML = "❌ Indisponible."; }
}

db.collection("terrains").orderBy("createdAt", "desc").onSnapshot(snap => {
  courtsData = [];
  snap.forEach(doc => { let d = doc.data(); d.id = doc.id; courtsData.push(d); });
  renderMarkers();
});

initMap();