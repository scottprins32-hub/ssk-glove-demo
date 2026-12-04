"""Refit the photographed Catcher 044 binding from the matching colour plate."""

import json
from pathlib import Path
import re

from catcher_leather_light import build as build_leather
import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
SIDES = ("back", "palm")
BINDING = 4
HIDE = (1, 2, 4, 8, 10, 11, 12, 13, 17)
LUMA = np.array([0.27, 0.55, 0.18], np.float32)


def thumb_return(shape):
    # The first palmlace crosses two adjacent pieces here. Follow the visible
    # crease between the navy edge and the teal roll, ignoring JPEG mottling.
    y, x = np.indices(shape)
    rows = (480, 484, 489, 494, 499, 504, 509, 514)
    outer = np.interp(y, rows, (67, 67, 68, 69, 71, 73, 75, 79))
    inner = np.interp(y, rows, (79, 81, 83, 85, 88, 90, 94, 98))
    region = (y >= rows[0]) & (y <= rows[-1]) & (x >= 55) & (x <= 101)
    return region, (x >= outer) & (x <= inner)


def refit(side, plate, catalogue, fields, seat):
    """Recover the width of the rolled strip without repainting narrow welts."""
    owner, _, fibre = fields.transpose(2, 0, 1)
    leather = np.isin(owner, HIDE) & (plate[:, :, 3] > 32)
    # Use the original plate's IDs as seeds so a rebuild cannot grow the rim.
    original = (catalogue[:, :, 0] == BINDING) & leather
    rgb = plate[:, :, :3].astype(np.float32)
    red, green, blue = rgb.transpose(2, 0, 1)
    # The existing navy/teal compositing plate preserves the physical seam
    # visible in the red product photo. Measure its dye gap independently of
    # the exposure. A fixed blue-minus-green cutoff was cutting holes in it.
    teal = (green - red >= 5) & (blue - green <= .78 * (green - red) + 4)
    near = ndi.distance_transform_edt(~original) <= 19
    candidates = original | (teal & (green >= 19) & leather & near)
    count, islands = cv.connectedComponents(np.uint8(candidates))
    joined = np.bincount(islands[original], minlength=count) >= 3
    joined[0] = False
    connected = joined[islands]
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))
    filled = cv.morphologyEx(np.uint8(connected), cv.MORPH_CLOSE, kernel) > 0
    width = cv.distanceTransform(np.uint8(connected | filled), cv.DIST_L2, 5)
    roll = ndi.distance_transform_edt(width < 3.6) <= 12
    restored = (connected | filled) & leather & roll
    if side == "palm":
        region, strip = thumb_return(owner.shape)
        final = np.where(region, strip & leather, restored | original)
    else:
        final = restored | original
    added = final & ~original
    rejected = (owner == BINDING) & ~final

    # Use the same light scale as the original trim. A recovered teal pixel
    # previously used the shell exposure, which made it next to white.
    tone = np.rint(128 * (rgb @ LUMA) / 88 + catalogue[:, :, 1] - 128)
    tone = np.uint8(np.clip(tone, 10, 255))
    updated = fields.copy()
    updated[added, 0] = BINDING
    updated[added, 1] = tone[added]
    updated[rejected, 0] = 1
    updated[rejected, 1] = 0
    base = seat.copy()
    # On a fractional cord edge, this exposed substrate is the same leather.
    # Preserve the measured foreground opacity and every lace piece ID.
    collar = added & (fibre > 0) & (fibre < 255)
    base[collar, 1] = BINDING
    base[collar, 2] = tone[collar]
    under_shell = rejected & (fibre > 0) & (fibre < 255)
    base[under_shell, 1] = 1
    return updated, base


def contours(field, side):
    mask = np.uint8(field[:, :, 0] == BINDING)
    outlines, _ = cv.findContours(mask, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)
    rows = []
    for outline in sorted(outlines, key=cv.contourArea, reverse=True):
        if cv.contourArea(outline) < 13:
            continue
        coords = cv.approxPolyDP(outline, .60, True).reshape(-1, 2)
        if len(coords) >= 3:
            rows.append({
                "view": f"catcher-{side}",
                "cat": "binding",
                "name": f"Bies {len(rows) + 1}",
                "pts": coords.tolist(),
            })
    return rows


def write(studio=STUDIO):
    assets = studio / "assets"
    path = studio / "traces.json"
    data = json.loads(path.read_text())
    for side in SIDES:
        stem = f"catcher-{side}"

        def read(suffix):
            return np.asarray(Image.open(assets / f"{stem}{suffix}"))

        fields, seat = refit(
            side,
            read(".webp"),
            read("-catalogue-id.png"),
            read("-lace-fields.png"),
            read("-lace-seat.png"),
        )
        for tag, array in (("lace-fields", fields), ("lace-seat", seat)):
            Image.fromarray(array).save(assets / f"{stem}-{tag}.png", optimize=True)
        for tag, array in zip(("leather-light", "uncovered-light"), build_leather(side, assets)):
            Image.fromarray(array).save(assets / f"{stem}-{tag}.webp", lossless=True, method=6)
        shapes = data["shapes"]
        old = [
            i for i, shape in enumerate(shapes)
            if shape["view"] == stem and shape["cat"] == "binding"
        ]
        old_set = set(old)
        shapes = [shape for i, shape in enumerate(shapes) if i not in old_set]
        shapes[old[0]:old[0]] = contours(fields, side)
        data["shapes"] = shapes
    encoded = json.dumps(data, separators=(",", ":"))
    path.write_text(encoded + "\n")
    tracer = studio / "tracer.html"
    tracer.write_text(re.sub(
        r"^const DATA = .+;$",
        lambda _: f"const DATA = {encoded};",
        tracer.read_text(),
        count=1,
        flags=re.M,
    ))


if __name__ == "__main__":
    write()
