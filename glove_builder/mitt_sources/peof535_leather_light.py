"""Calibrate shell and web illumination across both photographed PEOF535 mitts."""

from pathlib import Path

import numpy as np
import peof535_pocket_rim
import peof535_pale_pocket
import peof535_pale_web
import peof535_web_joins
import peof535_crown_laces
from peof535_cross_palm_back import pocket_components
from peof535_guides import recover_pocket_light
from PIL import Image
from scipy import ndimage as ndi
from zpro_leather_light import lightness, local_average

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"
VIEWS = ("back", "palm", "thumb", "pinky")
# Lightness of an exposed diffuse patch of the photographed hide. Share the
# dye calibration across cameras so the darker side of a panel stays darker.
# Front and rear web bands, palm and each sewn back panel retain their own dye.
ANCHORS = {
    "cross": {1: 15, 2: 15, 9: 49, 10: 15, 11: 49, 12: 15, 13: 49},
    "standard": {1: 94, 2: 94, 9: 73, 10: 47, 11: 64, 12: 94, 13: 50},
}


def read(assets, stem, suffix):
    return np.asarray(Image.open(assets / (stem + suffix)))


def projected_pocket(assets, rgb, owner):
    # Existing landmark registration from the same model supplies only broad
    # shadow where the white source photograph loses detail to overexposure.
    inside = np.s_[24:-24, 24:-24]
    cross = "peof535-cross-palm"
    lum = np.float32([0.27, 0.55, 0.18])
    delta = recover_pocket_light(
        rgb[inside] @ lum,
        owner[inside],
        read(assets, cross, ".webp")[inside][:, :, :3] @ lum,
        read(assets, cross, "-id.png")[inside][:, :, 0],
    )
    return np.pad(delta, 24)


def build(kind, side, assets=ASSETS):
    stem = f"peof535-{kind}-{side}"
    plate = read(assets, stem, ".webp")
    raw = read(assets, stem, "-id.png")[:, :, 0]
    substrate = raw.copy()
    thread = np.zeros_like(raw, dtype=bool)
    if (assets / (stem + "-thread.png")).is_file():
        fibres = read(assets, stem, "-thread.png")
        thread = fibres[:, :, 2] > 0
        substrate[thread] = fibres[:, :, 0][thread]
    rgb = plate[:, :, :3]
    measured = lightness(rgb)
    projected = (
        projected_pocket(assets, rgb, raw)
        if (kind, side) == ("standard", "palm")
        else None
    )
    packed = np.zeros((*raw.shape, 3), dtype=np.uint8)
    for role, anchor in ANCHORS[kind].items():
        area = (substrate == role) & (plate[:, :, 3] > 0)
        if not area.any():
            continue
        donors = area & ~thread & (plate[:, :, 3] >= 180)
        if not donors.any():
            continue
        # The photographed thread keeps its own light and colour. Fit the
        # continuous hide immediately behind it from the surrounding material.
        light = measured.copy()
        replace = area & ~donors
        if replace.any():
            near = ndi.distance_transform_edt(
                ~donors, return_distances=False, return_indices=True
            )
            light[replace] = measured[tuple(near[:, replace])]
        broad = local_average(area.astype(np.float32), light, 8)
        detail = light - broad
        if role == 1 and projected is not None:
            broad += 0.24 * projected * np.clip((broad - 75) / 18, 0, 1)
        packed[:, :, 0][area] = np.rint(160 + (broad[area] - anchor) * 2).clip(1, 255)
        packed[:, :, 1][area] = np.rint(128 + detail[area] * 5).clip(1, 255)
        packed[:, :, 2][area] = anchor
    if (kind, side) == ("cross", "palm"):
        pieces = pocket_components(raw)
        visible = (raw == 1) & (plate[:, :, 3] == 255)
        # Diffuse interpolation across a lifted cord excludes its dark contact
        # edge. Sample local grain independently to avoid a stamped lace ghost.
        distance, nearest = ndi.distance_transform_edt(pieces == 0, return_indices=True)
        exposed = visible & (distance > 6)
        weight = exposed.astype(np.float32)
        diffuse = local_average(weight, packed[:, :, 0].astype(np.float32), 10)
        texture = local_average(weight, packed[:, :, 1].astype(np.float32), 7)
        seat = np.zeros_like(packed)
        active = pieces > 0
        # The edge of a cord casts a shadow and reflects a little light onto
        # the shell. Blend those few measured pixels back into the exposed
        # surface only if that specific cord has actually moved.
        collar = visible & (distance < 8)
        mix = np.clip((8 - distance) / 5, 0, 1)
        seat[:, :, 0] = pieces
        seat[:, :, 0][collar] = 128 + pieces[tuple(nearest[:, collar])]
        for stored, estimated, channel in [(1, diffuse, 0), (2, texture, 1)]:
            seat[:, :, stored][active] = np.rint(estimated[active]).clip(1, 255)
            source = packed[:, :, channel]
            blend = source + (estimated - source) * mix
            seat[:, :, stored][collar] = np.rint(blend[collar]).clip(1, 255)
        Image.fromarray(seat).save(
            assets / (stem + "-pocket-seat.webp"), lossless=True, method=6
        )
    if (kind, side) == ("cross", "palm"):
        peof535_crown_laces.soften_roll_light(substrate, packed)
    Image.fromarray(packed).save(
        assets / (stem + "-leather-light.webp"), lossless=True, method=6
    )
    if kind == "cross" and side in peof535_pale_web.VIEWS:
        peof535_pale_web.build(side,assets)
        peof535_web_joins.write(side,assets)
    if (kind, side) == ("cross", "palm"):
        peof535_pocket_rim.build(assets)
        peof535_pale_pocket.build(assets)
        peof535_crown_laces.write(assets)


if __name__ == "__main__":
    for kind in ANCHORS:
        for side in VIEWS:
            build(kind, side)
