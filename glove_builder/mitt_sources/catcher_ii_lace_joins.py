"""Resolve the mixed pixels at a Web II lace crossing on solid leather."""

import json

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

WEB, LACE = 2, 3
VIEWS = ("back", "thumb")


def traced_coverage(outlines, shape):
    scale = 4
    h, w = shape
    high = np.zeros((h * scale, w * scale), np.uint8)
    for outline in outlines:
        points = np.rint(scale * np.float32(outline) - .5).astype(np.int32)
        cv.fillPoly(high, [points], 255)
    return cv.resize(high, (w, h), interpolation=cv.INTER_AREA).astype(np.float32) / 255


def build(plate, fields, native_laces, outlines):
    mounted = (fields[:, :, 2] >= 128) & (plate[:, :, 3] == 255)
    owner = fields[:, :, 0]
    web = mounted & (owner == WEB)
    cord = mounted & (owner == LACE)
    web_depth = ndi.distance_transform_edt(web)
    cord_depth = ndi.distance_transform_edt(cord)
    # The registered plate uses warm cord on a red web. Its green-to-blue
    # difference still shows the partial coverage at each fitted edge,
    # independent of the dye a customer chooses in the customiser.
    rgb = plate[:, :, :3].astype(np.float32)
    warm = rgb[:, :, 1] - rgb[:, :, 2]
    web_range, web_at = ndi.distance_transform_edt(
        ~((web_depth >= 2.2) & (warm < 8)), return_indices=True
    )
    cord_range, cord_at = ndi.distance_transform_edt(
        ~((cord_depth >= 2) & (warm > 22)), return_indices=True
    )
    hide, fibre = warm[tuple(web_at)], warm[tuple(cord_at)]
    seen = np.clip((warm - hide) / np.maximum(1, fibre - hide), 0, 1)
    # Follow the existing tracer at fractional pixels. Limit it to the
    # measured neighbourhood of the native seam so the sole authority for
    # openings and silhouettes remains the photographed matte.
    outline = traced_coverage(outlines, owner.shape)
    profile = ndi.gaussian_filter(np.float32(cord), .68)
    matches = np.abs(outline - profile) <= .63
    smoother = np.where(matches, .70 * outline + .30 * profile, profile)
    coverage = .24 * seen + .76 * smoother
    interiors = np.maximum(cord_depth, web_depth) > 2.2
    no_matte_edge = ndi.minimum_filter(plate[:, :, 3], 3) == 255
    stationary = (native_laces[:, :, 0] != LACE) & (native_laces[:, :, 2] == 0)
    touches = (web_range <= 7) & (cord_range <= 7) & (fibre - hide >= 24)
    selected = (cord | web) & touches & ~interiors & no_matte_edge & stationary
    y, x = np.where(selected)
    field = np.zeros_like(fields)
    field[y, x, 0] = np.rint(coverage[y, x] * 255)
    for channel, indices in ((1, cord_at), (2, web_at)):
        dy, dx = indices[0][y, x] - y, indices[1][y, x] - x
        field[y, x, channel] = ((8 + dy) << 4) + (8 + dx)
    return field


def write(side, assets):
    stem = f"catcher-ii-{side}"

    def read(name):
        return np.asarray(Image.open(assets / name))

    shapes = json.loads((assets.parent / "traces.json").read_text())["shapes"]
    outlines = [
        shape["pts"] for shape in shapes if shape["view"] == stem and shape["cat"] == "laces"
    ]
    packed = build(
        read(stem + ".webp"), read(stem + "-id.png"),
        read(f"catcher-{side}-lace-fields.png"), outlines
    )
    Image.fromarray(packed).save(
        assets / (stem + "-lace-joins.webp"), lossless=True, method=6
    )
