# Atlas of Disasters

Atlas of Disasters is a small website that puts recent earthquakes and ongoing natural events on one world map. You can filter by type, click a marker to see the details, and follow a link back to the original record.

There's no backend and no build step. It's plain HTML, CSS and JavaScript, so you can open it, read it and change it without any tooling.

## Where the data comes from

- Earthquakes come from the [USGS Earthquake Hazards Program](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson), using their past-week feed.
- Everything else (wildfires, storms, volcanoes, floods and so on) comes from [NASA EONET](https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=500), which lists natural events that are currently open.

The map itself uses Leaflet with CARTO basemap tiles, built on OpenStreetMap data.

## Running it on your computer

Clone the repo, open a terminal in the folder and start a simple local server:

```bash
python -m http.server 8000
```

Then go to http://localhost:8000. Opening `index.html` directly sometimes works, but a local server is more reliable.

## Putting it online

Since it's just static files, any static host will do.

**GitHub Pages:** push the repo, then go to Settings → Pages, choose the main branch and the root folder, and save.

**Netlify:** drag the folder onto the Netlify dashboard, or connect the repo. No build command is needed. A `netlify.toml` is already included.

## A note on the map key

The basemap needs a CARTO API key, which lives in `app.js`. Because this is a browser-only app, the key is visible to anyone who views the page, and it will be visible in your repo too. That's normal for this kind of key, but you should restrict it to your own domain in the CARTO dashboard so nobody else can use up your quota. If you fork this, swap in your own key.

## What's in the folder

```text
index.html    the page
styles.css    layout and styling
app.js        map setup, loading data, filters and rendering
tour.js       the first-visit walkthrough
netlify.toml  Netlify settings
```

## Things to keep in mind

The USGS feed only covers the last seven days, and NASA EONET is a curated list rather than a complete record of every disaster. Reports can lag behind what's actually happening on the ground.

This is a visualisation, not a warning system. Please don't rely on it for emergencies or for navigation. For anything urgent, use your local authorities and official alerts.

You'll also need an internet connection, since the map tiles and both data feeds are loaded live.

## Credit and copyright

Made by Samartha S.

© 2026 Samartha S. All rights reserved.
