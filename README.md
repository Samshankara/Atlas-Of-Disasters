# Atlas of Disasters

A static web application that maps recent earthquakes and active natural events on an interactive world map.

## Data sources

- **USGS Earthquake Hazards Program**: past-week earthquake feed
  https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson
- **NASA Earth Observatory Natural Event Tracker (EONET) v3**: open natural events
  https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=500

Atlas of Disasters does not generate, predict or verify emergency conditions. Availability, reporting delays and geographic precision depend on the source providers. Area events are drawn using the geometry supplied by NASA; the coordinate shown in the list is a representative centre for navigation.

## Run locally

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

## Deploy to Netlify

Choose **Add new site → Deploy manually** and upload the contents of this folder. No build command or environment variables are required.

The CARTO key is public in the browser. Restrict its allowed referrers to your Netlify domain in the CARTO dashboard.

## Structure

```text
atlas-of-disasters/
├── index.html    Page markup
├── styles.css    Visual design and responsive layout
├── app.js        Map setup, data loading, filtering and rendering
├── tour.js       First-visit guided tour
├── netlify.toml  Netlify configuration
└── README.md
```

## Limitations

- The USGS feed covers the past seven days.
- NASA EONET is a curated catalogue, not a complete inventory of every disaster.
- The basemap is for general reference, not navigation or emergency response.
- An internet connection is required for map tiles and data feeds.
