"""Measure the 044 catcher's leather separately from its photographed trim and laces."""

from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from zpro_leather_light import lightness, local_average

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"
VIEWS = ("back", "palm", "thumb", "pinky")
HIDE = (1, 2, 8, 10, 11, 12, 13, 14, 15, 17, 18, 19)


def read(side, suffix, assets=ASSETS):
    return np.asarray(Image.open(assets / ("catcher-" + side + suffix)))


def encode(output, mask, broad, detail, anchor):
    output[:, :, 0][mask] = np.rint(160 + (broad[mask] - anchor) * 2).clip(1, 255)
    output[:, :, 1][mask] = np.rint(128 + detail[mask] * 5).clip(1, 255)
    output[:, :, 2][mask] = anchor


def diffuse_anchor(side, assets=ASSETS):
    # Both original camera pairs have red hide, but the two store sessions
    # have different exposures. Measure a diffuse finger panel / thumb panel
    # once per pair; a separate per-view median would brighten the pocket.
    if side in ("back", "palm"):
        source, x, y = read("back", "-trace-photo.webp", assets), 100, 605
    else:
        source, x, y = read("thumb", ".webp", assets), 240, 340
    sample = source[y - 7 : y + 8, x - 7 : x + 8, :3]
    return int(np.rint(np.median(lightness(sample))))


def build(side, assets=ASSETS):
    plate = read(side, ".webp", assets)
    raw = read(side, "-lace-fields.png", assets)
    seat = read(side, "-lace-seat.png", assets)
    owner, _, fibre = raw.transpose(2, 0, 1)
    registered = side in ("back", "palm")
    rgb = read(side, "-trace-photo.webp", assets) if registered else plate[:, :, :3]
    measured, grain_source = lightness(rgb), lightness(plate[:, :, :3])
    alpha = plate[:, :, 3]
    anchor = diffuse_anchor(side, assets)
    red, green, blue = rgb.astype(np.float32).transpose(2, 0, 1)
    # Reject the donor's cream cords / white backdrop. Retain the dark stamped
    # letters, punched holes and seam shadows on the actual red leather.
    red_hide = (red > 1.24 * green) & (red > 1.21 * blue)
    dark_hide = np.maximum.reduce([red, green, blue]) < 58
    is_hide = red_hide | dark_hide
    seam = (
        read(side, "-seams.png", assets)[:, :, 0] > 0
        if side == "palm"
        else np.zeros_like(owner, bool)
    )
    if seam.any():
        grain_source = cv.inpaint(grain_source, seam.astype("uint8"), 3, cv.INPAINT_NS)
    distance = cv.distanceTransform(
        np.uint8(owner != 3), cv.DIST_L2, cv.DIST_MASK_PRECISE
    )
    face = np.zeros_like(raw)
    lifted = np.zeros_like(raw)
    for role in HIDE:
        visible = (owner == role) & (alpha > 0)
        if not visible.any():
            continue
        below = (seat[:, :, 1] == role) & (alpha > 0)
        area = visible | ((owner == 3) & below)
        donors = visible & (alpha >= 225) & (fibre == 0) & is_hide & ~seam
        if not donors.any():
            raise ValueError(f"No photographed leather for {role} on {side}")
        nearest = ndi.distance_transform_edt(
            ~donors, return_distances=False, return_indices=True
        )
        light = measured[tuple(nearest)]
        weights = donors.astype(np.float32)
        # Registration is for broad illumination. Keep the fine grain and
        # emboss exactly on the builder photograph and its editable seam paths.
        sigma = 6 if registered else 8
        broad = local_average(weights, measured, sigma)
        support = cv.GaussianBlur(weights, (0, 0), sigma)
        broad = np.where(support > 0.06, broad, light)
        if registered:
            original = visible & (alpha >= 180) & (fibre == 0)
            local = local_average(original.astype(np.float32), grain_source, sigma)
            detail = np.where(original, (grain_source - local) * 1.05, 0)
        else:
            detail = np.where(donors, measured - broad, 0)
        encode(face, area, broad, detail, anchor)
        if not below.any():
            continue
        # The cord and its own contact shadow leave together when a trace moves.
        # Infer the hidden hide only from this same component's exposed rim.
        clear = donors & (distance > 8)
        if not clear.any():
            clear = donors
        weights = clear.astype(np.float32)
        clean = local_average(weights, measured, 12)
        valid = cv.GaussianBlur(weights, (0, 0), 12) > 0.04
        nearest = ndi.distance_transform_edt(
            ~clear, return_distances=False, return_indices=True
        )
        clean = np.where(valid, clean, measured[tuple(nearest)])
        # The existing tracer seats already reconstruct the correct small-scale
        # grain beneath each crossing, including the unlettered thumb seat.
        seat_tone = seat[:, :, 2].astype(np.float32)
        seat_mean = local_average(below.astype(np.float32), seat_tone, 3)
        seat_grain = np.clip((seat_tone - seat_mean) * 0.2, -3, 3)
        encode(lifted, below, clean, seat_grain, anchor)
    return face, lifted


if __name__ == "__main__":
    for side in VIEWS:
        for name, pixels in zip(("leather-light", "uncovered-light"), build(side)):
            Image.fromarray(pixels).save(
                ASSETS / f"catcher-{side}-{name}.webp", lossless=True, method=6
            )
