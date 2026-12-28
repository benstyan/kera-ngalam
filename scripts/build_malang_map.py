#!/usr/bin/env python3
"""
Pipeline offline OSM + DEM seluruh Kota Malang -> spatial chunks (300m) + index.json.
Jalankan: python3 scripts/build_malang_map.py
"""
import json, math, time, urllib.parse, urllib.request
from pathlib import Path

ORIGIN_LAT, ORIGIN_LON = -7.977151, 112.634001
CHUNK_SIZE = 300
METERS_PER_DEG_LAT = 110574.0
METERS_PER_DEG_LON = 111320.0 * math.cos(math.radians(ORIGIN_LAT))
BBOX = (-8.052, 112.568, -7.910, 112.695)

CACHE_DIR = Path("scripts/.cache")
OUT_DIR = Path("data/chunks")
CACHE_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OPEN_ELEV_URL = "https://api.open-elevation.com/api/v1/lookup"

def lat_lon_to_xz(lat, lon):
    return (
        round((lon - ORIGIN_LON) * METERS_PER_DEG_LON, 2),
        round(-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT, 2),
    )

def fetch_with_retry(url, data=None, cache_file=None, retries=4, delay=2.5):
    if cache_file and cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                url, data=data, headers={"User-Agent": "Malang3DExplorer/1.0"}
            )
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
            if cache_file:
                cache_file.write_text(raw, encoding="utf-8")
            time.sleep(1.5)
            return parsed
        except Exception as err:
            wait = delay * (2 ** (attempt - 1))
            print(f"[retry {attempt}/{retries}] {err} — tunggu {wait:.1f}s")
            time.sleep(wait)
    raise RuntimeError(f"Gagal mengunduh setelah {retries} percobaan: {url}")

def fetch_osm():
    s, w, n, e = BBOX
    query = f"""
    [out:json][timeout:120];
    (
      way["highway"]({s},{w},{n},{e});
      way["building"]({s},{w},{n},{e});
      way["waterway"="river"]({s},{w},{n},{e});
      way["railway"="rail"]({s},{w},{n},{e});
      relation["boundary"="administrative"]["admin_level"="6"]["name"~"Malang"]({s},{w},{n},{e});
    );
    out body;
    >;
    out skel qt;
    """
    payload = urllib.parse.urlencode({"data": query}).encode("utf-8")
    return fetch_with_retry(OVERPASS_URL, data=payload, cache_file=CACHE_DIR / "malang_osm.json")

def fetch_dem_grid(step=0.012):
    cache_file = CACHE_DIR / "malang_dem.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))
    s, w, n, e = BBOX
    points = []
    lat = s
    while lat <= n:
        lon = w
        while lon <= e:
            points.append({"latitude": round(lat, 5), "longitude": round(lon, 5)})
            lon += step
        lat += step
    results = []
    for i in range(0, len(points), 80):
        batch = points[i:i + 80]
        body = json.dumps({"locations": batch}).encode("utf-8")
        req = urllib.request.Request(
            OPEN_ELEV_URL, data=body,
            headers={"Content-Type": "application/json", "User-Agent": "Malang3DExplorer/1.0"},
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                results.extend(json.loads(resp.read().decode("utf-8")).get("results", []))
        except Exception:
            results.extend([{**p, "elevation": 444} for p in batch])
        time.sleep(1.2)
    cache_file.write_text(json.dumps(results), encoding="utf-8")
    return results

def main():
    print("1/3 Mengunduh data OSM Kota Malang...")
    osm = fetch_osm()
    nodes = {el["id"]: (el["lat"], el["lon"]) for el in osm["elements"] if el["type"] == "node"}
    print("2/3 Mengunduh sampel DEM elevasi tanah...")
    dem = fetch_dem_grid()
    print("3/3 Memotong ke spatial chunks 300m...")
    chunks = {}
    for el in osm["elements"]:
        if el["type"] != "way" or "nodes" not in el:
            continue
        tags = el.get("tags", {})
        pts = [lat_lon_to_xz(*nodes[nid]) for nid in el["nodes"] if nid in nodes]
        if len(pts) < 2:
            continue
        cx, cz = round(pts[0][0] / CHUNK_SIZE), round(pts[0][1] / CHUNK_SIZE)
        key = f"{cx}_{cz}"
        bucket = chunks.setdefault(key, {"cx": cx, "cz": cz, "roads": [], "buildings": [], "rivers": [], "railways": []})
        entry = {"id": el["id"], "name": tags.get("name", ""), "pts": pts}
        if "highway" in tags:
            entry["highway"] = tags["highway"]
            bucket["roads"].append(entry)
        elif "building" in tags:
            entry["type"] = tags["building"]
            entry["levels"] = tags.get("building:levels", "1")
            bucket["buildings"].append(entry)
        elif tags.get("waterway") == "river":
            bucket["rivers"].append(entry)
        elif tags.get("railway") == "rail":
            bucket["railways"].append(entry)

    index_list = []
    for key, data in chunks.items():
        (OUT_DIR / f"{key}.json").write_text(json.dumps(data), encoding="utf-8")
        index_list.append({"key": key, "cx": data["cx"], "cz": data["cz"], "roads": len(data["roads"]), "buildings": len(data["buildings"])})
    manifest = {"origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON, "elev": 444}, "chunkSize": CHUNK_SIZE, "bbox": BBOX, "demSamples": dem, "chunks": sorted(index_list, key=lambda c: c["key"])}
    (OUT_DIR / "index.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Selesai! {len(index_list)} chunk ditulis ke {OUT_DIR}/index.json")

if __name__ == "__main__":
    main()
