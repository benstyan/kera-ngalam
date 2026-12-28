#!/usr/bin/env python3
"""
Pengunduh otomatis tekstur PBR & HDRI Poly Haven (CC0, resolusi 1K/2K).
Jalankan: python3 scripts/download_polyhaven.py --res 1k
"""
import argparse, json, time, urllib.request
from pathlib import Path

TEXTURES = [
    "asphalt_02", "cobblestone_embedded_asphalt", "patterned_concrete_pavers_03",
    "concrete_tiles", "grass_ground", "sandy_gravel_02",
    "roof_tiles", "roof_3", "plastered_wall", "wood_floor", "grey_cartago_02",
]
HDRIS = [
    "citrus_orchard_road_puresky", "hausdorf_clear_sky", "bambanani_sunset",
    "dam_bridge", "modern_evening_street", "rogland_clear_night",
]

API_BASE = "https://api.polyhaven.com/files/"
TEX_DIR = Path("textures")
HDRI_DIR = Path("assets/hdri")
TEX_DIR.mkdir(parents=True, exist_ok=True)
HDRI_DIR.mkdir(parents=True, exist_ok=True)

def download_file(url, dest):
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  [skip] {dest}")
        return
    req = urllib.request.Request(url, headers={"User-Agent": "Malang3DExplorer/1.0"})
    with urllib.request.urlopen(req, timeout=90) as resp:
        dest.write_bytes(resp.read())
    print(f"  [ok]   {dest}")
    time.sleep(0.6)

def fetch_json(asset_id):
    req = urllib.request.Request(API_BASE + asset_id, headers={"User-Agent": "Malang3DExplorer/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--res", default="1k", choices=["1k", "2k"])
    args = parser.parse_args()
    for aid in TEXTURES:
        try:
            meta = fetch_json(aid)
            folder = TEX_DIR / aid
            folder.mkdir(parents=True, exist_ok=True)
            for map_key in ("Diffuse", "nor_gl", "Rough", "ao"):
                slot = meta.get(map_key, {}).get(args.res, {})
                fmt = "jpg" if "jpg" in slot else ("png" if "png" in slot else None)
                if fmt:
                    download_file(slot[fmt]["url"], folder / f"{aid}_{map_key}_{args.res}.{fmt}")
        except Exception as err:
            print(f"  [fallback prosedural] {aid}: {err}")
    for hid in HDRIS:
        try:
            meta = fetch_json(hid)
            slot = meta.get("hdri", {}).get(args.res, {})
            if "hdr" in slot:
                download_file(slot["hdr"]["url"], HDRI_DIR / f"{hid}_{args.res}.hdr")
        except Exception as err:
            print(f"  [fallback langit prosedural] {hid}: {err}")

if __name__ == "__main__":
    main()
