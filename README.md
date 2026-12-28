# Malang 3D Explorer (Tahap 1–4 Lengkap)

Game web 3D eksplorasi santai **Kota Malang** skala **1:1** berbasis **Three.js** dan data nyata **OpenStreetMap (OSM)** — tanpa fitur balapan.

## Menjalankan Proyek
- **Zero-Build (langsung jalan):**
  ```bash
  python3 -m http.server 8000
  ```
  Lalu buka `http://localhost:8000`.
- **Mode Node.js / Vite (opsional):**
  ```bash
  npm install && npm run dev
  ```

## Deploy ke GitHub + Cloudflare Pages
1. Upload seluruh isi folder ini ke repository GitHub Anda.
2. Di **dash.cloudflare.com** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Pengaturan build: **Framework preset** = `None`, **Build command** = *(kosong)*, **Build output directory** = `/`.
4. Tambahkan custom domain di tab **Custom domains** (HTTPS otomatis aktif untuk PWA `sw.js`).

## Pipeline Data & Aset Opsional
- **Peta OSM + DEM seluruh Kota Malang:** `python3 scripts/build_malang_map.py`
- **Tekstur PBR & HDRI Poly Haven (CC0):** `python3 scripts/download_polyhaven.py --res 1k`
- **Model `.glb` Sketchfab:** letakkan file `.glb` di `assets/sketchfab/` sesuai `assets/sketchfab/manifest.json` dan cantumkan kredit di `CREDITS.md`.
