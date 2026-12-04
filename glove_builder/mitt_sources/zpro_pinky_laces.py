"""Build the ZPro pinky-side laces, their crossings and the leather beneath them."""

import json
from itertools import pairwise
from pathlib import Path

import cv2 as cv
import numpy as np
from peof535_pinky import fit
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from zpro_cross import path_points, subcontours
from zpro_pinky_lace_guides import (
    HEEL_RUN,
    RIM_REPLACEMENTS,
    SIDE_TIES,
    TOP_TIES,
    WRIST,
)

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
ASSETS = STUDIO / "assets"
VIEW = "first-base-pinky"
LACE = 3


def nearest(mask):
    return ndi.distance_transform_edt(
        ~mask, return_distances=False, return_indices=True
    )


def blur(values, sigma):
    return cv.GaussianBlur(values.astype("float32"), (0, 0), sigma)


def pieces(image, owner):
    # These connected groups previously conflated knots, passing ends and
    # multiple wraps. Anchor them by a photographed point, independent of ID order.
    _, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(owner == LACE))
    # Stable bounding boxes of the seven hand-refitted connected regions.
    starts = {
        (339, 363),
        (380, 653),
        (220, 288),
        (47, 281),
        (26, 390),
        (454, 392),
        (54, 507),
    }
    masks = []
    for i, (x, y, w, h, area) in enumerate(stats[1:], 1):
        if (x, y) in starts or area < 4:
            continue
        if (x, y) in {(99, 633), (115, 644)}:
            # Fragments between returns are the shell rim, not independent cords.
            masks.append(("", None))
            continue
        if (x, y) in RIM_REPLACEMENTS:
            title, origin, path = RIM_REPLACEMENTS[x, y]
            masks.append(
                (
                    title,
                    fit(image[:, :, :3], image[:, :, 3], path_points(path, origin), 2),
                )
            )
        else:
            masks.append((f"Randveter {len(masks) + 1}", labels == i))
    for title, origin, path in HEEL_RUN + TOP_TIES + SIDE_TIES + WRIST:
        points = path_points(path, origin)
        region = fit(image[:, :, :3], image[:, :, 3], points, 2)
        masks.append((title, region))
    return masks


def spread(channel, samples, surface, wide, pick):
    outer = np.where(
        wide > 0.001,
        blur(channel * samples, 25) / np.maximum(0.00001, wide),
        channel[tuple(pick)],
    )
    inner = blur(channel * samples, 12) / np.maximum(0.00001, surface)
    mix = np.clip(surface / 0.14, 0, 1)
    return outer + (inner - outer) * mix


def seats(owner, affected, light, tone, photo):
    """Continue light from unoccluded leather across the photographed lace bed."""
    # The long cream laces cast a soft dark fringe, notably to the lower right.
    # Do not let that fringe, stamped ink or nearby binding light the new face.
    dist = cv.distanceTransform(np.uint8(~affected), cv.DIST_L2, 5)
    region = dist < 25
    yy, xx = np.indices(owner.shape)
    stamp = ((xx > 352) & (xx < 592) & (yy > 610) & (yy < 708)) | (
        (xx > 628) & (xx < 731) & (yy > 614) & (yy < 662)
    )
    dark_print = stamp & (photo[:, :, 0] < 135)
    clean = (dist > 12) & ~dark_print & ~np.isin(owner, [3, 6, 7])
    donor = nearest(clean)
    base = owner[tuple(donor)].copy()
    resolved = np.zeros_like(light)
    seat_tone = tone[tuple(donor)].copy()
    best = np.zeros_like(tone, dtype="float32")
    for role in np.unique(base[region]):
        samples = clean & (owner == role)
        if role in (1, 8):
            samples &= (light[:, :, 0] > 0) & (photo[:, :, 3] > 225)
        if not samples.any():
            continue
        surface = blur(samples, 12)
        use = region & (surface > best)
        best[use] = surface[use]
        base[use] = role
        # A wide contact occlusion is fitted using a second, wider surround.
        # Avoid dividing a vanishing support by a fixed epsilon: that printed
        # black polygons into the heel when the near window had no donor.
        wide = blur(samples, 25)
        pick = nearest(samples)

        if role not in (1, 8):
            val = spread(tone, samples, surface, wide, pick)
            seat_tone[use] = np.rint(val[use]).clip(0, 255)
            continue
        diffuse = spread(light[:, :, 0], samples, surface, wide, pick)
        resolved[:, :, 0][use] = np.rint(diffuse[use]).clip(1, 255)
        # Borrow the grain in two dimensions. Nearest-neighbour extrapolation
        # draws stripes perpendicular to the long, flat wrist cord.
        safe = samples & (light[:, :, 1] > 100) & (light[:, :, 1] < 158)
        ry, rx = pick
        gy, gx = nearest(safe if safe.any() else samples)
        tx = np.clip(rx + ((xx * 3 + yy) % 17) - 8, 0, owner.shape[1] - 1)
        ty = np.clip(ry + ((xx + yy * 3) % 17) - 8, 0, owner.shape[0] - 1)
        grain = light[gy[ty, tx], gx[ty, tx], 1]
        resolved[:, :, 1][use] = np.rint(
            128 + 0.51 * (grain[use].astype(float) - 128)
        ).clip(1, 255)
        resolved[:, :, 2][use] = light[ry[use], rx[use], 2]
    # Continue the observed outside edge between the exits and re-entries
    # of the free ends. Clamp it to the original photographic matte.
    matte = photo[:, :, 3]
    boundary = cv.morphologyEx(
        np.uint8(matte > 90),
        cv.MORPH_OPEN,
        cv.getStructuringElement(cv.MORPH_ELLIPSE, (39, 39)),
    )
    y_knots = [
        270,
        282,
        296,
        310,
        323,
        336,
        346,
        363,
        379,
        391,
        403,
        420,
        444,
        470,
        493,
        514,
        534,
        550,
        569,
        591,
        612,
        633,
        655,
    ]
    x_edge = [
        175,
        154,
        136,
        125,
        115,
        91,
        69,
        55,
        45,
        46,
        54,
        60,
        59,
        57,
        56,
        57,
        61,
        64,
        69,
        77,
        85,
        97,
        111,
    ]
    left = (yy >= 270) & (yy <= 655) & (xx < 186)
    boundary[left] = (xx >= np.interp(yy, y_knots, x_edge))[left]
    yr = [575, 590, 607, 622, 635, 649, 663, 676, 691, 703]
    xr = [851, 846, 843, 840, 837, 833, 825, 817, 805, 793]
    right = (yy >= 575) & (yy <= 703) & (xx > 785)
    boundary[right] = (xx <= np.interp(yy, yr, xr))[right]
    # Fit the bottom edge through the exposed shell between neighbouring
    # wraps. The photo gives both endpoints, including its gentle undulation.
    cols = np.arange(98, 816)
    last = matte.shape[0] - 1 - np.argmax(matte[::-1, cols] > 150, axis=0)
    anchors = dist[last, cols] > 6
    ax, ay = cols[anchors], last[anchors]
    knots = np.r_[0, np.flatnonzero(np.diff(ax) > 1) + 1, len(ax)]
    anchors_x = []
    anchors_y = []
    for start, end in pairwise(knots):
        if end - start < 3:
            continue
        for offset in range(start, end, 7):
            stop = min(end, offset + 7)
            anchors_x.append(float(np.mean(ax[offset:stop])))
            anchors_y.append(float(np.median(ay[offset:stop])))
    anchors_x = [97] + anchors_x + [816]
    anchors_y = [638] + anchors_y + [683]
    floor = PchipInterpolator(anchors_x, anchors_y)(np.clip(xx, 97, 816))
    heel = (xx >= 98) & (xx <= 815) & (yy > 610)
    boundary[heel] = (yy <= floor)[heel]
    continuous = blur(boundary, 0.70)
    exposed = np.uint8(np.rint(np.minimum(matte, 255 * continuous)))
    missing = (exposed > 0) & region & (base == 0)
    # A thin exposed boundary can have more surrounding air than shell.
    # Within its measured matte, use the nearest actual leather.
    occupied = (base > 0) & (resolved[:, :, 0] > 0) & region
    filled = nearest(occupied)
    base[missing] = base[tuple(filled)][missing]
    resolved[missing] = resolved[tuple(filled)][missing]
    seat_tone[missing] = seat_tone[tuple(filled)][missing]
    # Restrict restoration to the actual photographed neighbourhood, so a
    # letter, stitch or binding just beside the removed cord is retained.
    weight = np.clip((14 - dist) / 8, 0, 1)
    weight[(~affected) & (dark_print | ~np.isin(owner, [0, 1, 8]))] = 0
    rim = (matte > 0) & (exposed < matte) & (dist < 24) & np.isin(owner, [0, 1, 3, 8])
    weight[rim] = 1
    return base, seat_tone, resolved, np.uint8(np.rint(255 * weight)), exposed


def carry_seams(faces, owner, raw_tone, light, base, seat_tone, seat_light, collar):
    # Preserve photographed seams even within the contact-shadow collar. Only
    # bridge their hidden spans, tapering into the observed lighting at the exits.
    yy, xx = np.indices(owner.shape)
    missing = faces | (owner == LACE)
    distance = cv.distanceTransform(np.uint8(~missing), cv.DIST_L2, 5)
    native = ~missing & (owner != 0)

    def transfer(strip, donor_x, donor_y, strength):
        matte = np.clip(strength, 0, 1)
        keep = strip & native
        # Observed material adjoining a seam outranks the broad shadow removal.
        collar[keep] = np.rint(collar[keep] * (1 - matte[keep]))
        use = strip & (distance < 2)
        weight = matte[use] * np.clip(1 - distance[use] / 2, 0, 1)
        sx, sy = donor_x[use], donor_y[use]
        material = owner[sy, sx]
        previous = base[use]
        switch = (previous == material) | (weight >= 0.5)
        base[use] = np.where(switch, material, previous)
        # Cross-fade compatible lighting channels. Thread has its own palette.
        blend = np.where(previous == material, weight, switch.astype(float))
        seat_tone[use] = np.rint(
            seat_tone[use] * (1 - blend) + raw_tone[sy, sx] * blend
        )
        seat_light[use] = np.rint(
            seat_light[use] * (1 - blend[:, None]) + light[sy, sx] * blend[:, None]
        )

    knots = [
        (232, 335),
        (237, 328),
        (244, 324),
        (250, 322),
        (258, 319),
        (268, 316),
        (279, 314),
        (291, 312),
        (304, 309),
        (320, 306),
        (337, 303),
        (350, 300),
        (360, 298),
        (375, 294),
        (392, 290),
        (410, 288),
        (432, 286),
        (462, 286),
    ]
    x, y = np.transpose(knots)
    ridge = np.interp(xx, x, y)
    dy = yy - ridge
    # Eight complete stitch intervals from the exposed run. A longer donor
    # would cross the next lace tie and stamp its colour into the bare shell.
    sx = 351 + (xx - 234) % 48
    sy = np.rint(np.interp(sx, x, y) + dy).astype(int).clip(0, 999)
    strength = np.minimum.reduce(
        ((xx - 228) / 5, (373 - xx) / 8, (dy + 5) / 4, (24 - dy) / 7)
    )
    transfer(strength > 0, sx, sy, strength)

    # Reconnect the short vertical piping beneath the stamped end using
    # the exposed leather directly above and below at the same cross-section.
    centre = np.interp(yy, [275, 290, 309, 328], [224.5, 224, 225, 225.8])
    across = xx - centre
    strength = np.minimum.reduce(
        ((across + 15) / 5, (13 - across) / 4, (yy - 277) / 7, (335 - yy) / 9)
    )
    protected = (strength > 0) & native
    collar[protected] = np.rint(
        collar[protected] * (1 - np.clip(strength[protected], 0, 1))
    )
    use = (strength > 0) & missing
    rows, cols = np.nonzero(use)
    position = across[use]

    def pipe_sample(start, end):
        heights = np.arange(start, end)[:, None]
        centres = np.interp(heights, [275, 290, 309, 328], [224.5, 224, 225, 225.8])
        x = np.rint(centres + position).astype(int)
        return np.median(light[heights, x], axis=0), np.median(
            raw_tone[heights, x], axis=0
        )

    upper, upper_tone = pipe_sample(283, 288)
    lower, lower_tone = pipe_sample(317, 322)
    t = np.clip((rows - 285) / 34, 0, 1)
    w = np.clip(strength[use], 0, 1)
    estimate = upper + (lower - upper) * t[:, None]
    seat_light[use] = np.rint(
        seat_light[use] * (1 - w[:, None]) + estimate * w[:, None]
    )
    seat_tone[use] = np.rint(
        seat_tone[use] * (1 - w) + (upper_tone + (lower_tone - upper_tone) * t) * w
    )
    base[rows[w >= 0.5], cols[w >= 0.5]] = 1

    heel = [
        (225, 724),
        (240, 729),
        (276, 740),
        (305, 745),
        (345, 744),
        (361, 745),
        (377, 746),
        (425, 746),
        (451, 743),
        (476, 741),
        (495, 737),
        (518, 734),
        (537, 727),
        (559, 719),
        (580, 714),
        (598, 709),
        (640, 707),
        (655, 707),
        (688, 702),
        (711, 696),
        (746, 694),
        (762, 695),
        (773, 698),
        (779, 697),
        (786, 695),
        (794, 691),
        (800, 686),
        (806, 680),
        (812, 672),
        (818, 664),
        (824, 655),
        (831, 642),
    ]
    x, y = np.transpose(heel)
    dy = yy - np.interp(xx, x, y)
    # A shallow, scalloped joint bordering the two leather pieces.
    sx = 343 + (xx % 26)
    sy = np.rint(np.interp(sx, x, y) + dy).astype(int).clip(0, 999)
    strength = np.minimum.reduce(
        ((xx - 220) / 8, (835 - xx) / 6, (dy + 8) / 4, (9 - dy) / 4)
    )
    transfer(strength > 0, sx, sy, strength)


def build():
    def read(suffix):
        return np.array(Image.open(ASSETS / (VIEW + suffix)))

    image, native, light = read(".webp"), read("-id.png"), read("-leather-light.webp")
    # The old extraction removed near-white highlights together with the
    # white background. Register the original photograph at the same scale,
    # and keep the physical face of this lace opaque inside the mitt.
    product = Image.open(ASSETS / (VIEW + "-product.jpg")).convert("RGB")
    framed = product.crop((29, 252, 1252, 1029))
    framed.thumbnail((850, 925), Image.Resampling.LANCZOS)
    corrected = Image.fromarray(image)
    patch = framed.crop((210 - 25, 285 - 230, 354 - 25, 374 - 230))
    corrected.paste(patch, (210, 285))
    corrected.save(ASSETS / (VIEW + "-trace-photo.webp"), lossless=True, method=6)
    image = np.array(corrected)
    old, tone = native[:, :, 0], native[:, :, 1]
    shapes = pieces(image, old)
    h, w = old.shape
    stack = np.zeros((h, w, 3), np.uint8)
    top = np.zeros((h, w), np.uint8)
    cover = np.zeros_like(top)
    rear = np.zeros_like(stack)
    rgb = image[:, :, :3].astype("float32")
    intensity = rgb @ np.float32([0.27, 0.55, 0.18])
    rows = []
    for piece, (name, area) in enumerate(shapes, 1):
        if area is None:
            continue
        for j, pts in enumerate(subcontours(area)):
            rows.append(
                {
                    "view": VIEW,
                    "cat": "laces",
                    "name": name if j == 0 else f"{name} · {j + 1}",
                    "piece": piece,
                    "pts": pts,
                }
            )
        # The photo alpha already describes antialiased edges against air.
        # Internal edges use a subpixel transition against the nearby material.
        alpha = np.uint8(np.rint(255 * cv.GaussianBlur(np.float32(area), (3, 3), 0.52)))
        border = (image[:, :, 3] < 240) & area
        alpha[border] = 255
        visible = (alpha > 0) & (image[:, :, 3] > 0)
        lower = visible & (top > 0) & (cover >= 128)
        rear[lower] = stack[lower]
        stack[:, :, 0][lower] = top[lower]
        top[visible] = piece
        cover[visible] = alpha[visible]
    faces = top > 0
    affected = faces | (old == LACE)
    base, seat_tone, seed, collar, exposed = seats(old, affected, light, tone, image)
    # Along the outer lace edge the product alpha is authoritative, down to
    # the last antialiased pixel. Keep its ownership until that tie is lifted.
    fringe = (old == LACE) & (image[:, :, 3] > 0) & (base == 0) & (cover < 128)
    pick = nearest(cover >= 128)
    top[fringe] = top[tuple(pick)][fringe]
    cover[fringe] = 255
    faces = top > 0
    bare_native = (old != LACE) & (old > 0) & (cover < 128) & (base == 0)
    base[bare_native] = old[bare_native]
    seat_tone[bare_native] = tone[bare_native]
    seed[bare_native] = light[bare_native]
    owner = old.copy()
    owner[affected] = base[affected]
    owner[cover >= 128] = LACE
    # Common exposure for camel laces. Preserve the measured brightness at
    # each knot, including the dark marks on the small stamped lace end.
    donor_lum = np.median(intensity[(cover > 240) & (image[:, :, 3] > 245)])
    levels = np.rint(np.clip(128 * (intensity / donor_lum) ** 1.28, 13, 218)).astype(
        np.uint8
    )
    for piece in np.unique(
        np.r_[stack[:, :, 0][stack[:, :, 0] > 0], rear[:, :, 0][rear[:, :, 0] > 0]]
    ):
        visible = (top == piece) & (cover > 160)
        # Interpolate within this particular strap, excluding the front knot.
        v = blur(visible, 5)
        interp = blur(levels * visible, 5) / np.maximum(0.00001, v)
        near = nearest(visible)
        under = (
            np.rint(np.where(v > 0.045, interp, levels[tuple(near)]) * 0.96)
            .clip(12, 218)
            .astype(np.uint8)
        )
        for layers in (stack, rear):
            hit = layers[:, :, 0] == piece
            layers[:, :, 1][hit] = under[hit]
    near = nearest(top > 0)
    neighbour = top[tuple(near)]
    active = affected | (collar > 0)
    carry_seams(faces, old, tone, light, base, seat_tone, seed, collar)
    support = np.dstack((np.where(active, neighbour, 0), collar, exposed))
    backing = np.dstack(
        (top, np.where(active, base, 0), np.where(active, seat_tone, 0))
    )
    fields = np.dstack(
        (owner, np.where(faces, levels, tone), np.where(faces, cover, 0))
    )
    edge = np.dstack((np.where(faces, LACE, 0), cover, np.where(faces, levels, 0)))
    for suffix, data in [
        ("cord-fields", fields),
        ("lace-base", backing),
        ("lace-stack", stack),
        ("ribbon-edge", edge),
        ("cord-seat-light", seed),
        ("cord-deep", rear),
        ("cord-shadow", support),
    ]:
        Image.fromarray(data.astype(np.uint8)).save(
            ASSETS / f"{VIEW}-{suffix}.webp", lossless=True, method=6
        )
    return rows


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rows", type=Path, help="write editable lace contours here")
    args = parser.parse_args()
    args.rows.write_text(
        json.dumps(build(), ensure_ascii=False, separators=(",", ":")) + "\n"
    )
