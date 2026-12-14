<div align="center">

<img src="client/public/icon-512.png" alt="LayerixGIS logo" width="120" />

# LayerixGIS

**From field data to an interactive map — load shapefiles, GeoJSON, CSV or Excel, style them, measure on them, edit them and export paper-ready maps, all in the browser.**


[![Live URL](https://img.shields.io/badge/Live%20URL-layerixgis.vercel.app-success?logo=vercel)](https://layerixgis.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-115e59.svg)](LICENSE)

*One full-stack WebGIS for data → styling → analysis → editing → export. Built on React, Leaflet, Express and MongoDB.*

</div>

---

## What is LayerixGIS?

LayerixGIS is a **free & open-source, full-stack WebGIS** built around field survey data of the **Shaheed Minar, University of Chittagong** (Shaheed Minar points, area borders, monuments and sculptures). It grew out of a single-file shapefile viewer and was rebuilt as a complete application with a React front end, an Express REST API and a MongoDB database.

Open the map, drop in a dataset and LayerixGIS will:

- **Load almost anything** — shapefile `.zip` (auto-reprojected from its `.prj`), loose `.shp/.dbf/.prj/.cpg`, GeoJSON, CSV and Excel `.xlsx` with automatic lat/lon detection
- **Style visually** — solid colours or choropleths by any column, 10 colormaps, opacity, point size, labels and a clickable legend that filters categories
- **Measure on the map** — geodesic distance and area (with perimeter), live tooltips, metric ⇄ imperial
- **Draw and edit** — points, lines, polygons and rectangles; edit vertices, move or delete features, with snapping
- **Work with attributes** — sortable, searchable, editable attribute table that flies to the selected feature
- **Export results** — GeoJSON, CSV, Shapefile (.zip), PNG, and a **professional PDF map layout** with title block, north arrow, scale bar and legend
- **Save to a database** — anyone can add layers and upload files with **no sign-in**; they are stored in MongoDB. Creating an account is free and optional, and is only needed to change layers owned by an account

## Highlights

| | |
|---|---|
| **No account needed** | Viewing, measuring, adding layers, uploading files and drawing never require a sign-in. Guest layers are saved to the database as *open* layers that anyone can add to or edit. Layers created by a signed-in account are *protected*: everyone can see them, only signed-in users can change them, and only an admin can delete layers. Set `ALLOW_GUEST_WRITES=false` to require a sign-in for every write. |
| **Create an account** | Anyone can sign up from the header (**Create account**) with an email and a password of at least 8 characters. Self-registered accounts are always *editors*; admins are created with `npm run seed`. Set `ALLOW_REGISTRATION=false` to turn sign-ups off. |
| **Classic viewer layout** | Title block with live counters, layers / style / basemap sidebar, Map ⇄ Table switch, actions / legend / info sidebar and a status footer. |
| **Satellite on every visit** | The map always opens on Esri satellite imagery (Streets, Topographic and more are one click away). |
| **Real shapefile support** | Custom shapefile writer and reader: holes, mixed geometries (split per type), long field names (mapped, with a `field_name_mapping.txt`) and UTF-8 / Bengali text. |
| **Accurate measurement** | Distance and area are computed geodesically with Turf, not on flat screen pixels. |
| **8 basemaps** | Satellite (default), Satellite + labels, Streets (OpenStreetMap), Esri Streets, Topographic (OpenTopoMap), Esri Topo, Dark gray and Light gray. |
| **Light and dark UI** | One-click theme toggle; the classic navy dark theme is the default and your choice is remembered. The map area always stays light for clear cartography. |
| **Secure API** | JWT authentication with admin / editor roles, zod validation, rate limiting, Helmet and a CORS allow-list. |
| **Serverless-ready** | Deploys as **one Vercel project**: static React app plus the Express API as a serverless function, with batched uploads and cursor-paginated reads to respect payload limits. |
| **Responsive** | Both sidebars are always visible at every window size: they narrow on small windows and stack under the map on phones. Keyboard shortcuts on desktop. |

**Keyboard shortcuts:** `M` measure distance · `A` measure area · `E` edit · `T` attribute table · `Esc` cancel · `Enter` / double-click finish · `Backspace` undo last vertex.

## Installation

### Run locally

Prerequisites: **Node.js 20+** and a MongoDB (local Docker or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster).

```bash
git clone https://github.com/YOUR-USERNAME/layerixgis.git
cd layerixgis

npm run install:all          # installs the server and the client
cp .env.example .env         # then edit it (see below)
docker compose up -d         # optional: local MongoDB
npm run seed                 # creates the admin user + imports the sample layer
npm run dev                  # API on :5000, app on http://localhost:5173
```

Set at least these in `.env`:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Long random string (≥ 16 characters) used to sign tokens |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Admin account created by `npm run seed` |
| `ALLOW_REGISTRATION` | Optional. `false` disables self-service account creation (default: enabled) |


### Deploy to Vercel

1. Create a MongoDB Atlas cluster, add a database user and allow network access (`0.0.0.0/0` for Vercel).
2. Run `npm run seed` once locally with your Atlas `MONGODB_URI` to create the admin user and sample layer.
3. Push the repository to GitHub.
4. In Vercel choose **Add New → Project**, import the repository and keep the root directory as the repository root. `vercel.json` already sets the build, output and routing.
5. Add the environment variables `MONGODB_URI`, `JWT_SECRET`, and optionally `JWT_EXPIRES_IN` and `ALLOW_REGISTRATION`, then deploy.
6. Open `https://<your-project>.vercel.app/api/health` — it should return `{"status":"ok", …}`.

## Quick start

1. Open the app and drag a shapefile `.zip`, GeoJSON, CSV or Excel file onto the map — or use the bundled **Shaheed Minar Points** layer (loaded by `npm run seed`).
2. Pick a column under **Style** to colour features, and click legend entries to filter them.
3. Use the ruler and polygon tools on the map toolbar to measure distance and area.
4. Press `T` (or click **Table**) to switch to the attribute table, search, sort or edit values.
5. Use **Actions** and **Export** (right panel) to download GeoJSON, CSV, Shapefile, PNG or a PDF map layout.

### Supported data

| Format | Notes |
|---|---|
| Shapefile | `.zip`, or loose `.shp` `.dbf` `.prj` `.cpg`; reprojected to WGS 84 from the `.prj` |
| GeoJSON | Points, lines, polygons and multi-geometries |
| CSV | Latitude / longitude columns auto-detected (also WKT) |
| Excel | `.xlsx` with latitude / longitude columns |

Sample data is in [`sample-data/`](sample-data) (463 points in GeoJSON, CSV and shapefile form).

## Architecture at a glance

```
┌──────────────────────────── Browser (client/) ─────────────────────────────┐
│  React 18 + Vite + Zustand + Leaflet (+ Geoman) + Turf                     │
│  ├─ Map, toolbar, layers, style, legend, measurements                      │
│  └─ Attribute table · import / export · PDF map layout                     │
└──────────────────────────────────┬─────────────────────────────────────────┘
                                   │ HTTPS  /api/*
┌──────────────────────────────────▼─────────────────────────────────────────┐
│  Express API (server/, also wrapped by api/index.js for Vercel)            │
│  ├─ auth · layers · features routes (JWT, zod, rate limit, Helmet, CORS)   │
│  └─ services: bulk insert, bbox / column / feature-count bookkeeping       │
└──────────────────────────────────┬─────────────────────────────────────────┘
                                   │ Mongoose
┌──────────────────────────────────▼─────────────────────────────────────────┐
│  MongoDB  (users · layers · features)                                      │
└────────────────────────────────────────────────────────────────────────────┘
```

## Project structure

```
layerixgis/
├── api/index.js            # Vercel serverless entry (wraps the Express app)
├── server/
│   ├── src/                # app, config, models, routes, middleware, services, utils
│   ├── scripts/seed.js     # creates the admin user + imports the sample layer
│   └── tests/              # node:test + supertest
├── client/                 # React + Vite single-page app
│   └── src/                # api, store, hooks, lib, components, styles
├── sample-data/            # Shaheed Minar points (GeoJSON, CSV, shapefile zip)
├── .github/workflows/      # CI: tests + build
├── vercel.json             # build + routing config for Vercel
├── docker-compose.yml      # local MongoDB
└── .env.example
```

## API

| Endpoint | Auth | Description |
|---|---|---|
| `GET /api/health` | – | Liveness and database status |
| `POST /api/auth/register` | – | `{name?, email, password}` (password ≥ 8 chars) → `{token, user}`; creates an editor account |
| `POST /api/auth/login` | – | `{email, password}` → `{token, user}` |
| `GET /api/auth/me` | ✔ | Current user |
| `GET /api/layers` | – | List layers (metadata, style, columns) |
| `POST /api/layers` | guest ✔ | Create a layer (guests create *open* layers) |
| `GET /api/layers/:id` | – | One layer |
| `PATCH /api/layers/:id` | open layer: guest ✔ · protected: sign-in | Rename, restyle, add columns |
| `DELETE /api/layers/:id` | admin | Delete a layer and its features |
| `GET /api/layers/:id/features?limit=&after=` | – | Cursor-paginated GeoJSON features |
| `POST /api/layers/:id/features` | open layer: guest ✔ · protected: sign-in | Bulk add `{features: […]}` (≤ 2000, validated) |
| `PUT /api/features/:id` | open layer: guest ✔ · protected: sign-in | Update geometry and/or properties |
| `DELETE /api/features/:id` | open layer: guest ✔ · protected: sign-in | Delete a feature |

## Testing

```bash
npm test            # server (node:test) + client (Vitest)
```

The server tests cover the API and GeoJSON validation; the client tests cover the shapefile round-trip, CSV / WKT parsing and loading the bundled sample data. The MongoDB integration test runs automatically when a MongoDB binary is available.

## Extending

- **Add a basemap:** add an entry in `client/src/lib/basemaps.js`; it appears in the selector automatically.
- **Add a colormap:** add it to `client/src/lib/colormaps.js`.
- **Change the theme:** colours are CSS tokens in `client/src/styles/app.css`.

## Basemap & data attribution

Third-party basemaps (OpenStreetMap, Esri, OpenTopoMap) are used under their usage policies. For heavy public traffic, use a dedicated tile provider.

## The team

This project was developed by the three of us as a **group project for the GIS course** in the **Department of Computer Science and Engineering, University of Chittagong**:

- **Sumaiya Tabassum**
- **Debashish Chakraborty**
- **Sabrina Ibnath**

## Contributing

Contributions are welcome — code, docs, bug reports and feature ideas. Fork the repo, create a branch, make sure `npm test` passes, and open a pull request.

## Security

Do not commit `.env` or any real credentials. Set a strong `JWT_SECRET` and admin password. If you find a vulnerability, please report it privately to the maintainers instead of opening a public issue.

## License

[MIT](LICENSE) © 2026 Sumaiya Tabassum, Debashish Chakraborty, Sabrina Ibnath

---

<div align="center">

If LayerixGIS is useful to you, please consider giving the repo a ⭐ — it helps others discover the project!

[Report Bug](https://github.com/YOUR-USERNAME/layerixgis/issues) · [Request Feature](https://github.com/YOUR-USERNAME/layerixgis/issues)

</div>
