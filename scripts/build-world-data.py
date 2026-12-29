"""Rebuild the offline Marin sample. Requires numpy and Pillow. No account or location access."""
import argparse
import io
import json
from pathlib import Path
import struct
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
W, H = 144, 120
WEST, EAST, NORTH, SOUTH = -122.72, -122.48, 37.98, 37.82
BOUNDS = f"{SOUTH},{WEST},{NORTH},{EAST}"
ANIMALS = ("Odocoileus hemionus", "Canis latrans", "Phoca vitulina", "Sceloporus occidentalis",
           "Egretta thula", "Ardea herodias", "Anas platyrhynchos", "Larus occidentalis",
           "Batrachoseps attenuatus", "Apis mellifera", "Danaus plexippus", "Ariolimax columbianus",
           "Otospermophilus beecheyi", "Branta canadensis", "Calypte anna", "Cancer productus")
ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-"


def fetch(url, **params):
    if params:
        url += "?" + urlencode(params)
    req = Request(url, headers={"User-Agent": "PenguinPal/1.17 offline map compiler"})
    with urlopen(req, timeout=90) as response:
        data = response.read(64000001)
    if len(data) > 64000000:
        raise ValueError("oversized map source")
    return data


def packed(grid):
    return ["".join(ALPHABET[n] for n in row) for row in grid]


def continents():
    archive = ZipFile(io.BytesIO(fetch("https://naturalearth.s3.amazonaws.com/110m_physical/ne_110m_land.zip")))
    shp = archive.read("ne_110m_land.shp")
    mask = Image.new("L", (1440, 720))
    draw = ImageDraw.Draw(mask)
    start = 100
    while start < len(shp):
        size = struct.unpack_from(">I", shp, start + 4)[0] * 2
        offset = start + 8
        parts, count = struct.unpack_from("<2I", shp, offset + 36)
        indexes = (*struct.unpack_from(f"<{parts}I", shp, offset + 44), count)
        points = offset + 44 + 4 * parts
        for a, b in zip(indexes, indexes[1:]):
            ring = struct.iter_unpack("<dd", shp[points + a * 16:points + b * 16])
            draw.polygon([((lon+180)*4, (90-lat)*4) for lon, lat in ring], fill=252)
        start = offset + size
    return packed(np.asarray(mask.filter(ImageFilter.GaussianBlur(6)).resize((360, 180))) // 4)


def relief():
    archive = ZipFile(io.BytesIO(fetch("https://srtm.kurviger.de/SRTM3/North_America/N37W123.hgt.zip")))
    srtm = np.frombuffer(archive.read("N37W123.hgt"), dtype=">i2").reshape(1201, 1201)
    dem = Image.open(io.BytesIO(fetch("https://copernicus-dem-90m.s3.amazonaws.com/Copernicus_DSM_COG_30_N37_00_W123_00_DEM/Copernicus_DSM_COG_30_N37_00_W123_00_DEM.tif")))
    if dem.size != (1200, 1200):
        raise ValueError("unexpected Copernicus tile")
    y, x = np.mgrid[0:H, 0:W]
    rows = np.rint((38-NORTH+(y+.5)*(NORTH-SOUTH)/H)*1200).astype(int)
    cols = np.rint((WEST+123+(x+.5)*(EAST-WEST)/W)*1200).astype(int)
    a, b = srtm[rows, cols], np.asarray(dem)[rows, cols]
    meters = np.where(a < -500, b, .35*a+.65*b)
    if not np.isfinite(meters).all() or not 600 < meters.max() < 900:
        raise ValueError("invalid Marin elevations")
    levels = np.clip(np.rint(meters/13), 0, 63).astype("uint8")
    smooth = np.array(Image.fromarray(levels).filter(ImageFilter.GaussianBlur(1.25)))
    smooth[levels == 0] = 0
    return packed(smooth)


def hydrography():
    query = '[out:json][timeout:40][bbox:37.82,-122.72,37.98,-122.48];(way[natural=coastline];way[natural=water][water!~"^(swimming_pool|pond)$"];way[waterway~"^(river|stream)$"];);out geom;'
    result = json.loads(fetch("https://overpass-api.de/api/interpreter", data=query))
    if "remark" in result or not result["elements"]:
        raise ValueError("incomplete water extract")
    mask = Image.new("L", (W, H))
    draw = ImageDraw.Draw(mask)
    streams = []
    for way in result["elements"]:
        tags = way["tags"]
        if tags.get("waterway") == "stream" and ("name" not in tags or tags.get("intermittent") == "yes"):
            continue
        pairs = [(round((v["lon"]-WEST)*W/(EAST-WEST)), round((NORTH-v["lat"])*H/(NORTH-SOUTH)))
                 if v else None for v in way["geometry"]]
        kind = tags.get("natural")
        if "waterway" in tags:
            line = []
            for point in way["geometry"] + [None]:
                if point:
                    pair = [round((point["lon"]-WEST)*W*4/(EAST-WEST)), round((NORTH-point["lat"])*H*4/(NORTH-SOUTH))]
                    if not line or line[-1] != pair:
                        line.append(pair)
                else:
                    if len(line) > 1:
                        streams.append(line)
                    line = []
            continue
        if kind == "water" and len(pairs) >= 4 and None not in pairs and pairs[0] == pairs[-1]:
            draw.polygon(pairs, fill=2)
        else:
            for a, b in zip(pairs, pairs[1:]):
                if a and b:
                    draw.line([a, b], fill=3 if kind == "coastline" else 1)
    return {"mask": packed(np.asarray(mask)), "streams": streams}


def observations():
    url = "https://api.inaturalist.org/v1/observations/species_counts"
    rows = json.loads(fetch(url, swlat=SOUTH, swlng=WEST, nelat=NORTH, nelng=EAST,
                            quality_grade="research", license="cc0", per_page=300))["results"]
    taxa = {v["taxon"]["name"]: v["count"] for v in rows}
    plants = [v["taxon"]["name"] for v in rows if v["taxon"].get("iconic_taxon_name") == "Plantae"]
    gbif = "https://api.gbif.org/v1/occurrence/search"
    result = {}
    for name in ANIMALS:
        count = json.loads(fetch(gbif, scientificName=name, decimalLatitude=f"{SOUTH},{NORTH}",
                                 decimalLongitude=f"{WEST},{EAST}", license="CC0_1_0",
                                 occurrenceStatus="PRESENT", hasGeospatialIssue="false", limit=0))["count"]
        if count or name in taxa:
            result[name] = [count, taxa.get(name, 0)]
    if not result or not plants:
        raise ValueError("empty occurrence sample")
    return result, plants[:12]


def climate(archive):
    # Annual temperature and precipitation only. Never copy licensed rasters to the application.
    fields = []
    for number in (1, 12):
        raster = Image.open(io.BytesIO(archive.read(f"wc2.1_10m_bio_{number}.tif")))
        if raster.size != (2160, 1080):
            raise ValueError("expected WorldClim 2.1 at 10 arc minutes")
        fields.append(np.asarray(raster)[312:314, 343:346].astype(float))
    cells = [[round(t, 2), round(p)] if -50 < t < 55 and 0 <= p < 20000 else None
             for t, p in zip(fields[0].flat, fields[1].flat)]
    if not any(cells):
        raise ValueError("no climate observations")
    return {"source": "wc2.1_10m_bio", "cells": cells}


def save(name, data, credit):
    path = ROOT / "src/lib" / (name + ".ts")
    body = json.dumps(data, ensure_ascii=False, indent=2) if name != "earthWater" else json.dumps(data, separators=(",", ":"))
    path.write_bytes(f"// {credit} See worldCredits.ts.\nexport const {name} = {body}\n".encode("utf8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--layer", choices=["land", "water", "life", "all"], default="all")
    parser.add_argument("--climate", type=Path, help="local wc2.1_10m_bio.zip, print private JSON to stdout")
    args = parser.parse_args()
    if args.climate:
        with ZipFile(args.climate) as archive:
            print(json.dumps(climate(archive)))
    else:
        if args.layer in ("all", "land"):
            save("earthLand", {"outline": continents(), "relief": relief()}, "Natural Earth, SRTM and Copernicus GLO-90.")
        if args.layer in ("all", "water"):
            save("earthWater", hydrography(), "© OpenStreetMap contributors, ODbL 1.0.")
        if args.layer in ("all", "life"):
            records, flora = observations()
            save("earthLife", {"counts": records, "flora": flora}, "GBIF and iNaturalist, CC0 occurrence aggregates.")
