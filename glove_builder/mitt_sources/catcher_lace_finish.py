"""Photo-fitted lacing for the native Catcher 044. Coordinates are native plate pixels."""

import json
from pathlib import Path

import cv2 as cv
import numpy as np
from catcher_lace_guides import DORSAL_UNDER, DORSAL_X, GROUPS, PINKY_KNOT, UNDER
from catcher_lighting import photo_light
from PIL import Image
from scipy import ndimage as nd
from zpro_cross import path_points, subcontours

STUDIO = Path(__file__).resolve().parents[1] / "customiser/mitt-studio"
ASSETS = STUDIO / "assets"
SIDES = ("back", "palm", "thumb", "pinky")
LACE, BADGE, CUT_EDGE = 3, 7, 21


def polygon(points):
    out = np.zeros((1000, 900), np.uint8)
    vertices = np.int32([p.split(",") for p in points.split()])
    cv.fillPoly(out, [vertices], 1)
    return out.astype(bool)


# These are the visible margins of the actual badge, the lace over it and the
# pale cross sections of the leather wrist loops. No customer colour is assigned
# to the undyed cross section by the SBN parts diagram.
BADGES = {
    "back": "224,821 230,815 240,815 284,820 279,809 278,795 285,787 293,782 318,783 366,785 376,789 376,799 370,805 365,810 364,816 370,822 380,828 380,838 373,845 330,844 333,858 330,873 321,883 312,885 255,873 242,869 238,861 245,852 249,846 245,839 229,832 225,829",
    "pinky": "689,251 729,250 775,267 808,287 836,316 851,351 851,375 840,376 826,365 817,361 808,361 799,366 790,361 779,340 770,322 749,316 722,307 706,288 691,266",
}
PINKY_TIP = "811,330 813,326 817,324 822,326 824,333 824,350 826,370 827,385 827,396 820,399 813,396 810,388 809,376 809,354 810,339"
WRIST_RIMS = [
    "167,638 167,622 173,612 181,605 189,604 197,608 201,615 219,618 225,624 220,629 196,623 185,620 182,626 179,634 186,638 189,642 179,644",
    "190,639 205,643 228,642 233,647 224,652 200,648 205,660 220,683 218,685 208,678 200,661 195,654",
    "52,731 65,724 97,712 108,710 114,714 107,719 96,723 99,729 105,730 111,731 112,736 103,740 93,735 87,726 64,733 58,739",
    "106,697 113,696 117,709 122,724 132,734 134,740 126,743 115,736 109,724 106,713",
]


def nearest(mask):
    return nd.distance_transform_edt(~mask, return_indices=True)


def read(side):
    prefix = ASSETS / f"catcher-{side}"

    def image(suffix, mode):
        return np.asarray(Image.open(str(prefix) + suffix).convert(mode))

    return (
        image(".webp", "RGBA"),
        image("-id.png", "RGB"),
        image("-catalogue-id.png", "RGB"),
    )


def corrected_materials(side, image, old):
    owner = old.copy()
    rgb = image[:, :, :3].astype(float)
    r, g, b = rgb.transpose(2, 0, 1)
    lum = rgb @ [0.27, 0.55, 0.18]
    alpha = image[:, :, 3]
    warm = (r - b > 8) & (g - b > 3) & (g > r * 0.64) & (r > 43)
    badge = np.zeros_like(owner, bool)
    if side in BADGES:
        area = polygon(BADGES[side])
        # Bright embroidery and its dark edging are achromatic. Keep the notch
        # of red or navy shell between the two lobes in the appropriate panel.
        if side == "back":
            core = (b < r + 13) & (g < r + 12) & (r - b < 17) & (lum > 53)
        else:
            core = (r - g < 19) & (g - b < 15) & (b - r < 25) & (lum > 47)
        distance, _ = nearest(core & area & (alpha > 60))
        badge = (
            area & (alpha > 0) & ((distance < 1.9) | ((distance < 3.7) & (lum < 65)))
        )
        if side == "pinky":
            tip_area = polygon(PINKY_TIP)
            tip = tip_area & warm
            badge[tip] = False
        else:
            tip = (owner == BADGE) & warm & ~area & (alpha > 0)
        if side == "back":
            # Its native silver art is already correct. Only the two cream
            # lace ends clipped by its former rectangular mask need restoring.
            badge = (owner == BADGE) & ~tip
        free = (owner == BADGE) & ~badge & ~tip
        shell = ~np.isin(owner, [0, LACE, 6, BADGE]) & ~area
        _, pick = nearest(shell)
        owner[free] = owner[tuple(pick)][free]
        owner[badge] = BADGE
        owner[tip] = LACE
    if side == "back":
        rim_area = np.logical_or.reduce([polygon(s) for s in WRIST_RIMS])
        fine = (abs(r - b) < np.maximum(18, r * 0.16)) & (lum > 58)
        owner[rim_area & fine & (alpha > 0)] = CUT_EDGE
    if side in ("thumb", "pinky"):
        # The side plates include thin cream-coloured reflections in the red
        # shell and white cut welts. Keep only lace-sized runs there.
        lace = owner == LACE
        _, cc, stats, _ = cv.connectedComponentsWithStats(np.uint8(lace), 8)
        tiny = stats[:, cv.CC_STAT_AREA][cc] < 22
        true_core = lace & warm
        near_core, _ = nearest(true_core & ~tiny)
        rejected = lace & tiny & (near_core > 4)
        if side == "pinky":
            false_welt = polygon(
                "200,536 208,523 317,419 432,342 503,313 514,326 446,356 324,432 219,540"
            ) | polygon(
                "322,637 335,610 435,529 592,421 617,424 609,446 443,553 350,637"
            )
            rejected |= lace & false_welt
        shell = ~np.isin(owner, [0, LACE, BADGE]) & (alpha > 80)
        _, pick = nearest(shell)
        owner[rejected] = owner[tuple(pick)][rejected]
    if side == "pinky":
        # The old segmentation treats the dark fold in the free end as shell
        # and a pale sliver of the cuff as lace. Anchor the interior, allowing
        # a narrow search along the outline for the photographic edge.
        outline = guide(PINKY_KNOT).astype(np.uint8)
        x, y, X, Y = 778, 308, 859, 515
        crop = np.s_[y:Y, x:X]
        key = cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
        expanded = cv.dilate(outline[crop], key).astype(bool)
        trim = np.full(expanded.shape, cv.GC_BGD, np.uint8)
        trim[expanded] = cv.GC_PR_BGD
        trim[outline[crop] > 0] = cv.GC_PR_FGD
        trim[cv.erode(outline[crop], key) > 0] = cv.GC_FGD
        cv.setRNGSeed(44)
        cv.grabCut(
            image[crop][:, :, :3].copy(),
            trim,
            None,
            None,
            None,
            4,
            cv.GC_INIT_WITH_MASK,
        )
        fitted = (trim & 1) > 0
        region = owner[crop]
        reject = (region == LACE) & ~fitted
        shell = (region != LACE) & ~expanded
        _, donor = nearest(shell)
        region[reject] = region[tuple(donor)][reject]
        region[fitted] = LACE
    return owner


def lace_tone(side, image, owner, raw):
    rgb = image[:, :, :3].astype(np.float32)
    y = rgb @ [0.27, 0.55, 0.18]
    mask = owner == LACE
    aligned = None
    if side in ("back", "palm"):
        photo = np.asarray(
            Image.open(ASSETS / f"catcher-{side}-product.jpg").convert("RGB")
        )
        _, aligned, _, _ = photo_light(photo, image, raw[:, :, 0])
        r, g, b = aligned.astype(np.float32).transpose(2, 0, 1)
        # Registration locates the measured illumination. Reject red shell,
        # background and shadow edges that land on the wrong side of a lace.
        valid = (
            mask
            & (r > 80)
            & (g > r * 0.76)
            & (r - b > 8)
            & (g > b + 3)
            & (image[:, :, 3] > 240)
        )
        photo_y = aligned @ [0.27, 0.55, 0.18]
        scale = np.median(y[valid]) / np.median(photo_y[valid])
        delta = np.clip(photo_y * scale - y, -36, 36)
        w = cv.GaussianBlur(valid.astype("float32"), (0, 0), 2.5)
        correction = cv.GaussianBlur((delta * valid).astype("float32"), (0, 0), 2.5)
        y = y + 0.65 * correction / np.maximum(w, 0.08)
    # Set diffuse exposure from the actual lace on each view. Dark cut faces,
    # rounded crests and the small highlights retain their measured order.
    interior = (
        mask
        & (image[:, :, 3] > 240)
        & (cv.distanceTransform(np.uint8(mask), cv.DIST_L2, 5) > 2)
    )
    median, p90 = np.percentile(y[interior], [50, 90])
    intensity = np.where(
        y <= median,
        128 * (np.maximum(y, 0) / median) ** 1.17,
        128 + 43 * (y - median) / max(18, p90 - median),
    )
    return np.uint8(np.rint(np.clip(intensity, 12, 227))), aligned


def guide(spec):
    frame = np.zeros((1000, 900), np.uint8)
    vertices = np.int32(np.rint(path_points(spec, (0, 0)) * 2))
    cv.fillPoly(frame, [vertices], 1)
    return frame.astype(bool)


def pieces(side, owner):
    mask = owner == LACE
    _, labels, stats, _ = cv.connectedComponentsWithStats(mask.astype("uint8"), 8)
    targets = {}
    for anchor, parts in GROUPS.get(side, []):
        x, y = anchor
        component = labels[y, x]
        if not component:
            raise ValueError((side, anchor))
        targets[component] = parts
    ids = np.zeros_like(owner)
    rows = []
    named = {}
    count = 0

    def add(part, title):
        nonlocal count
        paths = subcontours(part)
        if not paths:
            return
        count += 1
        ids[part] = count
        if title:
            named[title] = count
        for segment, points in enumerate(paths, 1):
            name = title or f"Veter {count}"
            if len(paths) > 1:
                name += f" · deel {segment}"
            rows.append(
                {
                    "view": "catcher-" + side,
                    "cat": "laces",
                    "name": name,
                    "pts": points,
                    "piece": count,
                }
            )

    for component in np.argsort(stats[1:, cv.CC_STAT_AREA])[::-1] + 1:
        remainder = labels == component
        for title, spec in targets.get(component, []):
            part = remainder & guide(spec) if spec else remainder.copy()
            if title == DORSAL_X[0][0]:
                # Between the two junctions every bit outside the lower strap
                # is the front one, including isolated antialiased edge pixels.
                back_strip = guide(DORSAL_UNDER)
                part[825:854] |= remainder[825:854] & ~back_strip[825:854]
            add(part, title)
            remainder &= ~part
        add(remainder, None)
    return ids, rows, named


def crossing_layers(side, ids, named, light):
    layers = np.zeros((*ids.shape, 3), np.uint8)
    for front, rear, spec in UNDER.get(side, []):
        overlap = (ids == named[front]) & guide(spec)
        rear_mask = ids == named[rear]
        weight = cv.GaussianBlur(rear_mask.astype("float32"), (0, 0), 6)
        mean = cv.GaussianBlur(np.float32(light * rear_mask), (0, 0), 6) / np.maximum(
            weight, 0.0001
        )
        _, pick = nearest(weight > 0.07)
        hidden = np.clip(
            np.where(weight > 0.07, mean, mean[tuple(pick)]) * 0.94, 29, 203
        )
        layers[:, :, 0][overlap] = named[rear]
        layers[:, :, 1][overlap] = np.uint8(np.rint(hidden[overlap]))
    return layers


def inferred_surface(side, owner, removed, native_tone, image):
    # A nearest-pixel fill extrudes the bright edges of the removed cord into
    # polygons. Extend each nearby leather surface independently, using many
    # clean samples beyond the edge and ignoring the cord's cast shadow.
    distance = cv.distanceTransform((~removed).astype(np.uint8), cv.DIST_L2, 5)
    air = owner == 0
    sample = (
        (distance > 4) & ~np.isin(owner, [6, BADGE, CUT_EDGE]) & (image[:, :, 3] > 225)
    )
    valid = sample | (air & (distance > 4))
    _, coords = nearest(valid)
    substrate = owner[tuple(coords)].copy()
    tone = np.full(owner.shape, 128, np.uint8)
    best = np.zeros(owner.shape, np.float32)
    region = cv.dilate(removed.astype("uint8"), np.ones((19, 19), np.uint8)) > 0
    med = cv.medianBlur(native_tone, 5)
    light = np.where(
        np.abs(native_tone.astype(float) - med) > 28, med, native_tone
    ).astype(np.float32)
    broad = cv.GaussianBlur(light, (0, 0), 2.6)
    detail = np.clip(light - broad, -24, 24)
    yy, xx = np.indices(owner.shape)
    tones = {}
    for role in np.unique(owner[valid]):
        exposed = valid & (owner == role)
        if not exposed.any():
            continue
        support = cv.GaussianBlur(exposed.astype("float32"), (0, 0), 8)
        numer = cv.GaussianBlur(exposed.astype("float32") * light, (0, 0), 8)
        # Borrow the small-scale grain of the same exposed leather near this
        # crossing. Long-range shading comes from both sides of the ribbon.
        donors = exposed & (distance > 5)
        if not np.any(donors):
            donors = exposed
        _, donor = nearest(donors)
        dy, dx = donor
        sy = np.clip(yy + 7, 0, owner.shape[0] - 1)
        sx = np.clip(xx - 24, 0, owner.shape[1] - 1)
        local_grain = detail[dy[sy, sx], dx[sy, sx]]
        if side == "thumb" and role == 11:
            # The nearby leather is stamped PROEDGE. Only borrow grain from
            # this unmarked 18 × 18 patch of the very same thumb panel.
            grain = detail[405:423, 321:339]
            tile = np.pad(grain, ((0, 16), (0, 16)), mode="reflect")
            local_grain = np.clip(tile[yy % tile.shape[0], xx % tile.shape[1]], -7, 7)
        average = numer / np.maximum(support, 0.00001)
        tones[role] = np.uint8(np.rint(np.clip(average + 0.72 * local_grain, 0, 255)))
        use = region & (support > best)
        substrate[use] = role
        tone[use] = tones[role][use]
        best[use] = support[use]
    return substrate, tone, tones


def cut_edges(owner, rows, ids):
    _, cc, stats, _ = cv.connectedComponentsWithStats(
        (owner == CUT_EDGE).astype("uint8"), 8
    )
    num = 0
    for component in np.argsort(stats[1:, cv.CC_STAT_AREA])[::-1] + 1:
        region = cc == component
        paths = subcontours(region)
        if not paths:
            continue
        num += 1
        piece = 200 + num
        ids[region] = piece
        for pts in paths:
            rows.append(
                {
                    "view": "catcher-back",
                    "cat": "cut_edge",
                    "name": f"Snijrand polslus {num}",
                    "pts": pts,
                    "piece": piece,
                }
            )


def generate(side):
    image, raw, catalogue = read(side)
    owner = corrected_materials(side, image, catalogue[:, :, 0])
    light, aligned = lace_tone(side, image, owner, raw)
    ids, rows, named = pieces(side, owner)
    lace = owner == LACE
    # The existing photographed silhouette supplies external antialiasing.
    # Feather only the material boundary on opaque leather, within one pixel.
    smoother = cv.GaussianBlur(lace.astype("float32"), (3, 3), 0.52)
    opaque = cv.erode(np.uint8(image[:, :, 3] > 246), np.ones((3, 3), np.uint8)) > 0
    cover = np.uint8(np.rint(255 * np.where(opaque, smoother, lace)))
    fields = np.dstack((owner, np.where(cover > 0, light, 0).astype("uint8"), cover))
    # Resolve exposed panel illumination in the same units as the renderer.
    pix_y = image[:, :, :3] @ [0.27, 0.55, 0.18]
    native_tone = raw[:, :, 1].copy()
    if side in ("back", "palm"):
        levels = (
            [75, 78, 82, 217, 88, 44, 171]
            if side == "back"
            else [75, 73, 71, 216, 88, 63, 171]
        )
        levels = np.take(levels, np.minimum(raw[:, :, 0], 6))
        native_tone = np.uint8(
            np.rint(
                np.clip(
                    128 * pix_y / levels + catalogue[:, :, 1].astype(float) - 128,
                    10,
                    255,
                )
            )
        )
    fixed = np.isin(owner, [BADGE, CUT_EDGE])
    native_tone[fixed] = np.uint8(np.rint(pix_y[fixed]))
    seat, seat_tone, surface_tones = inferred_surface(
        side, owner, lace | (owner == CUT_EDGE), native_tone, image
    )
    yy, xx = np.indices(owner.shape)
    if side == "back":
        # The photographed rolled binding runs between two different dorsal
        # panels. Its two visible boundaries continue through the X.
        ykeys = [791, 801, 809, 820, 830, 841, 850, 860, 870, 880]
        left = np.interp(yy, ykeys, [421, 419, 418, 417, 417, 418, 421, 425, 431, 438])
        right = np.interp(yy, ykeys, [439, 437, 436, 436, 437, 439, 441, 445, 452, 461])
        area = (xx >= 393) & (xx < 476) & (yy > 795) & (yy < 875) & (owner != 5)
        for role, segment in [
            (1, xx < left),
            (4, (xx >= left) & (xx < right)),
            (11, xx >= right),
        ]:
            use = area & segment
            seat[use] = role
            seat_tone[use] = surface_tones[role][use]
    if side == "pinky":
        # Carry the actual silver thread, dark piping and white edge around
        # the notch. Map neighbouring exposed columns into the covered gap,
        # following the changing width and height of this photographed lobe.
        samples = np.array(
            [797, 802, 805, 807, 810, 814, 818, 820, 825, 829, 831, 833, 837]
        )
        tops = np.array(
            [296, 300, 303, 304, 306, 312, 318, 322, 331, 338, 342, 346, 354]
        )
        rims = np.array(
            [354, 353, 352, 351, 351, 352, 354, 355, 360, 364, 366, 368, 370]
        )
        top = np.interp(xx, samples, tops)
        rim = np.interp(xx, samples, rims)
        f = (yy - top) / np.maximum(1, rim - top)
        values = []
        for start, end in [(799, 807), (829, 833)]:
            dx = np.rint(
                np.clip(xx - 11 if start == 799 else xx + 11, start, end)
            ).astype(int)
            dt = np.interp(dx, samples, tops)
            dr = np.interp(dx, samples, rims)
            sy = np.where(yy <= rim, dt + f * (dr - dt), dr + yy - rim)
            y0 = np.clip(sy.astype(int), 0, 998)
            mix = np.clip(sy - y0, 0, 1)
            values.append(pix_y[y0, dx] * (1 - mix) + pix_y[y0 + 1, dx] * mix)
        mix = np.clip((xx - 809) / 18, 0, 1)
        buried = (xx >= 808) & (xx <= 829) & (yy >= top - 1) & (yy <= rim + 4)
        seat[buried] = BADGE
        seat_tone[buried] = np.uint8(
            np.rint((values[0] * (1 - mix) + values[1] * mix)[buried])
        )
    near_lace, nearest_lace = nearest(lace)
    piece = ids[tuple(nearest_lace)].copy()
    piece[(near_lace > 1.45) | (cover == 0)] = 0
    # When a cord is lifted, its small cast shadow lifts with it. Protect
    # other ribbons and actual eyelets. No change to this collar while intact.
    stack = crossing_layers(side, ids, named, light)
    if side in UNDER:
        near_id = ids[tuple(nearest_lace)]
        collar = (
            (near_lace > 0)
            & (near_lace < 8)
            & np.isin(near_id, list(named.values()))
            & ~np.isin(owner, [0, 3, 5, 6, 7, 21])
        )
        piece[collar] = near_id[collar]
        stack[:, :, 2][collar] = np.uint8(
            np.rint(255 * np.clip((8 - near_lace[collar]) / 5, 0.01, 1))
        )
    if side == "back":
        cut_edges(owner, rows, piece)
    active = (cover > 0) | (piece > 0)
    backing = np.dstack(
        (piece, np.where(active, seat, 0), np.where(active, seat_tone, 0))
    ).astype("uint8")
    changed = (
        (owner != catalogue[:, :, 0]) & ~np.isin(owner, [0, 3, 7, 21]) & (cover == 0)
    )
    for role in np.unique(owner[changed]):
        samples = (owner == role) & (catalogue[:, :, 0] == role)
        if samples.any():
            _, src = nearest(samples)
            region = changed & (owner == role)
            fields[:, :, 1][region] = native_tone[tuple(src)][region]
    return fields, backing, stack, rows, aligned


def write():
    rows = []
    for side in SIDES:
        fields, seat, stack, paths, aligned = generate(side)
        if aligned is not None:
            Image.fromarray(aligned).save(
                ASSETS / f"catcher-{side}-trace-photo.webp", quality=95, method=6
            )
        for tag, pixels in [
            ("lace-fields", fields),
            ("lace-seat", seat),
            ("lace-stack", stack),
        ]:
            if tag == "lace-stack" and side not in UNDER:
                continue
            Image.fromarray(pixels).save(
                ASSETS / f"catcher-{side}-{tag}.png", optimize=True
            )
        rows.extend(paths)
    return rows


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("contours", type=Path)
    parser.parse_args().contours.write_text(json.dumps(write(), ensure_ascii=False))
