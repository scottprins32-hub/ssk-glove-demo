"""Fit the visible ZPro cross-web layers in the three product views."""

import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from zpro_cross_guides import (
    BACK,
    PALM,
    THUMB,
    back,
    back_under,
    bays,
    inner_laces,
    palm,
    palm_buried_post,
    thumb,
    thumb_under,
    upper,
)

A = Path(__file__).resolve().parents[1] / "customiser/mitt-studio/assets"


def path_points(spec, origin):
    seq = re.findall(r"[MLCZ]|-?\d+(?:\.\d+)?", spec)
    p = []
    i = 0
    while i < len(seq):
        op = seq[i]
        i += 1
        if op == "Z":
            break
        n = 6 if op == "C" else 2
        v = np.asarray(seq[i : i + n], float).reshape(-1, 2)
        i += n
        if op == "C":
            a = p[-1]
            b, c, e = v
            for t in np.linspace(0.035, 1, 29):
                p.append(
                    (1 - t) ** 3 * a
                    + 3 * (1 - t) ** 2 * t * b
                    + 3 * (1 - t) * t * t * c
                    + t**3 * e
                )
        else:
            p.append(v[0])
    return np.asarray(p) * 0.5 + origin


def mask(paths, offset):
    # Supersampling stabilizes edge coverage at contact with another piece of leather.
    m = np.zeros((4000, 3600), "uint8")
    for path in paths:
        cv.fillPoly(
            m, [np.rint(path_points(path, offset) * 4 + 1.5).astype("int32")], 255
        )
    return cv.resize(m, (900, 1000), interpolation=cv.INTER_AREA)


def data(side):
    im = np.array(Image.open(A / f"first-base-{side}.webp").convert("RGBA"))
    old = np.array(Image.open(A / f"first-base-{side}-id.png").convert("RGB"))
    return im, old


def register(side):
    p = np.array(Image.open(A / f"first-base-{side}.webp").convert("RGBA"))
    rgb = p[:, :, :3].copy()
    rgb[p[:, :, 3] < 128] = 255
    src = np.array(Image.open(A / f"first-base-{side}-product.jpg").convert("RGB"))
    cv.setRNGSeed(44)

    def features(a):
        return cv.createCLAHE(clipLimit=2.5).apply(cv.cvtColor(a, cv.COLOR_RGB2GRAY))

    detector = cv.SIFT_create(nfeatures=8500, contrastThreshold=0.015)
    a, da = detector.detectAndCompute(features(src), None)
    b, db = detector.detectAndCompute(features(rgb), None)
    pairs = [
        u
        for u, v in cv.BFMatcher().knnMatch(da, db, k=2)
        if u.distance < 0.79 * v.distance
    ]
    pts = lambda ks, ind: np.float32([ks[i].pt for i in ind])
    h, keep = cv.findHomography(
        pts(a, [v.queryIdx for v in pairs]),
        pts(b, [v.trainIdx for v in pairs]),
        cv.USAC_MAGSAC,
        4,
    )
    if h is None or keep.sum() < 60:
        raise ValueError(f"Product photo alignment failed for {side}")
    warped = cv.warpPerspective(src, h, (900, 1000), borderValue=(255, 255, 255))
    dis = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    dis.setFinestScale(1)
    shift = dis.calc(features(rgb), features(warped), None)
    y, x = np.indices((1000, 900), dtype=np.float32)
    aligned = cv.remap(
        warped,
        x + shift[:, :, 0],
        y + shift[:, :, 1],
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_CONSTANT,
        borderValue=(255, 255, 255),
    )
    return aligned


def shade(im, role, source):
    lum = source[:, :, :3] @ np.array([0.27, 0.55, 0.18])
    valid = (role > 0) & (source[:, :, :3].max(axis=2) < 125) & (im[:, :, 3] > 244)
    dy = im[:, :, :3] @ np.array([0.27, 0.55, 0.18])
    dst = np.zeros(role.shape, "uint8")
    # The two pieces share a black dye in the sample. Their measured relief differs
    # on the surface and beneath the crossing, so use one exposure for both.
    median = max(float(np.median(lum[valid])), 15)
    for part in (1, 2):
        face = role == part
        known = valid & face
        weight = cv.GaussianBlur(np.float32(known), (0, 0), 3.7)
        blur = lambda a: cv.GaussianBlur(a.astype("float32"), (0, 0), 3.7)
        light = blur(np.where(known, lum, 0)) / np.maximum(weight, 0.001)
        _, nearest = nd.distance_transform_edt(
            ~(known & (weight > 0.45)), return_indices=True
        )
        light = np.where(weight > 0.40, light, light[tuple(nearest)])
        native = blur(np.where(face, dy, 0)) / np.maximum(blur(face), 0.001)
        fine = np.clip((dy + 13) / (native + 13), 0.50, 1.48)
        dest = np.clip(
            128 * ((light + 10) / (median + 10)) ** 0.68 * fine**0.72, 31, 219
        )
        dst[face] = np.rint(dest[face])
    return dst


def subcontours(binary):
    # Thread any enclosed eye back to the outside edge so one editable polygon
    # represents the face including its lace holes, using ordinary canvas winding.
    lines, hierarchy = cv.findContours(
        binary.astype("uint8"), cv.RETR_CCOMP, cv.CHAIN_APPROX_NONE
    )
    if hierarchy is None:
        return []
    result = []
    for i, main in enumerate(lines):
        if hierarchy[0, i, 3] != -1 or cv.contourArea(main) < 3:
            continue
        path = cv.approxPolyDP(main, 0.46, True).reshape(-1, 2)
        if len(path) < 3:
            continue
        parent = path.copy()
        splices = {}
        for k, h in enumerate(lines):
            if hierarchy[0, k, 3] != i or cv.contourArea(h) < 2:
                continue
            hole = cv.approxPolyDP(h, 0.42, True).reshape(-1, 2)
            if len(hole) < 3:
                continue
            dist, idx = cKDTree(parent).query(hole)
            h0 = int(dist.argmin())
            p0 = int(idx[h0])
            loop = np.roll(hole, -h0, axis=0).tolist()
            splices.setdefault(p0, []).extend(loop + [loop[0], parent[p0].tolist()])
        pts = []
        for j, pt in enumerate(parent.tolist()):
            pts.append(pt)
            pts.extend(splices.get(j, []))
        result.append((cv.contourArea(main), pts))
    return [v for _, v in sorted(result, key=lambda r: -r[0])]


def component_names(coverage, owner, key):
    hard = (coverage >= 128) & (owner == 20)
    n, segments, stats, centres = cv.connectedComponentsWithStats(
        hard.astype("uint8"), 8
    )
    keys = [k for k in range(1, n) if stats[k, 4] >= 6]
    keys.sort(key=lambda i: centres[i, 1])
    pieces = np.zeros_like(owner)
    rows = []
    for j, k in enumerate(keys, 1):
        pcs = subcontours(segments == k)
        if not pcs:
            continue
        pieces[segments == k] = j
        for v in pcs:
            rows.append(
                {
                    "view": key,
                    "cat": "cross_post",
                    "name": "Middenband · zichtbaar deel " + str(j),
                    "crossPiece": j,
                    "pts": v,
                }
            )
    _, near = nd.distance_transform_edt(pieces == 0, return_indices=True)
    return np.where(coverage > 0, pieces[tuple(near)], 0).astype("uint8"), rows


def local_assets(side, aligned=None):
    im, raw = data(side)
    old = raw[:, :, 0]
    owner = old.copy()
    key = "first-base-" + side
    paths, origin = {
        "back": (back, BACK),
        "palm": (palm, PALM),
        "thumb": (thumb, THUMB),
    }[side]
    coverage = mask(paths, origin)
    y, x = np.indices(owner.shape)
    domain = {
        "back": (x > 372) & (y > 115) & (y < 596),
        "palm": (x < 489) & (y > 133) & (y < 546),
        "thumb": (x > 360) & (y > 236) & (x < 812) & (y < 538),
    }[side]
    if side in ("back", "palm"):
        stray = (old == 2) & ~domain
        context = (old > 0) & (old != 2) & (old != 7)
        _, nearest = nd.distance_transform_edt(~context, return_indices=True)
        owner[stray] = old[tuple(nearest)][stray]
        # Dark needle holes in the generated plates were labelled as tiny
        # islands of lining or body. Recover those enclosed by the web so
        # removing the strip also removes the complete photographed seam.
        web = np.uint8(owner == 2)
        kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (9, 9))
        enclosed = cv.morphologyEx(web, cv.MORPH_CLOSE, kernel) > 0
        local_web = cv.blur(web.astype(np.float32), (9, 9)) > 0.36
        for field in (1, 5, 8):
            _, islands, stats, _ = cv.connectedComponentsWithStats(
                np.uint8(owner == field), 8
            )
            small = stats[:, cv.CC_STAT_AREA][islands] < 180
            translucent_edge = (
                (field == 5)
                & (im[:, :, 3] < 250)
                & (cv.dilate(web, np.ones((3, 3), np.uint8)) > 0)
            )
            on_face = (
                (owner == field)
                & small
                & (enclosed | translucent_edge)
                & local_web
                & domain
            )
            owner[on_face] = 2
    if side == "back":
        wrist = (y > 685) & (y < 860) & (x > 225) & (x < 519) & np.isin(old, [2, 5])
        owner[wrist] = 5
    if side == "thumb":
        recess = mask(bays, origin) > 120
        # The almost black material deeper in the gaps is the pocket. The rails show a
        # clear folded lip. Refit their boundaries to the jump in the native photo.
        lum = im[:, :, :3].mean(axis=2)
        nearEdge = cv.dilate(recess.astype("uint8"), np.ones((7, 7), np.uint8)) > 0
        shadeGap = nearEdge & (lum < 18)
        recess = (recess | shadeGap) & np.isin(old, [1, 2])
        owner[recess] = 1
        plus = (mask(inner_laces, origin) > 64) | (mask(upper, origin) > 32)
        R, G, B = im[:, :, :3].astype(float).transpose(2, 0, 1)
        warm = (R > B + 7) & (G > B + 3) & (R > 40)
        cord = plus & warm & (im[:, :, 3] > 150) & np.isin(old, [1, 2, 3])
        owner[cord] = 3
        # White pinhole remains visible. Its antialiased edge inherits the warm loop.
        pin = (
            (x >= 643)
            & (x <= 659)
            & (y >= 293)
            & (y <= 315)
            & (im[:, :, 3] < 175)
            & (old != 0)
        )
        owner[pin] = 3
        # Punched ends on the face are leather in shade, not the tan palm behind it.
        owner[(coverage > 225) & (old == 1) & ~cord & (im[:, :, 3] > 220)] = 2
        owner[recess & ~cord] = 1
        # Reject warm fringe from the cream laces and the rear shell that the
        # black-web plate inherited. Assign it to the nearest lit original part.
        seeds = np.isin(owner, [1, 3, 4, 8]) & warm & (lum > 86) & (im[:, :, 3] > 150)
        distance, neighbours = nd.distance_transform_edt(~seeds, return_indices=True)
        fringe = (owner == 2) & warm & (lum > 62) & (distance < 27)
        owner[fringe] = owner[tuple(neighbours)][fringe]
        cord |= fringe & (owner == 3)
    coverage = np.where((owner == 2) & domain, coverage, 0).astype("uint8")
    owner[coverage >= 128] = 20
    roles = np.select([(owner == 2) & domain, owner == 20], [1, 2], default=0)
    tone = shade(im, roles, im if aligned is None else aligned)
    if side == "thumb":
        tone[recess] = np.clip(np.rint(lum[recess] * 2 + 9), 17, 72).astype("uint8")
        tone[cord] = np.clip(np.rint(lum[cord] * 0.71), 27, 174).astype("uint8")
        tone[pin] = 132
    under = np.zeros((*owner.shape, 3), "uint8")
    if side == "thumb":
        under[:, :, 0] = 1
        under[:, :, 1] = 29
    if side != "palm":
        rails = mask(back_under if side == "back" else thumb_under, origin) > 127
        under[:, :, 0][rails] = 2
        weights = cv.GaussianBlur(np.float32(roles == 1), (0, 0), 17)
        mid = cv.GaussianBlur(np.float32(tone * (roles == 1)), (0, 0), 17) / np.maximum(
            0.001, weights
        )
        _, idx = nd.distance_transform_edt(weights < 0.25, return_indices=True)
        under[:, :, 1][rails] = np.clip(np.rint(mid[tuple(idx)][rails] * 0.87), 55, 182)
    under[:, :, :2][coverage == 0] = 0
    pieces, postrows = component_names(coverage, owner, key)
    # Editable bay stops at the shell and foreground cords. On the reverse face,
    # only the openings expose the post; the rails always remain in front.
    support = (roles > 0) if side != "palm" else (owner == 20)
    if side == "thumb":
        support |= recess
    else:
        objectMask = im[:, :, 3] > 90
        holes = nd.binary_fill_holes(objectMask) & ~objectMask
        hull = np.zeros_like(owner)
        points = cv.findNonZero(np.uint8(roles > 0))
        cv.fillConvexPoly(hull, cv.convexHull(points), 1)
        support |= holes & domain & (hull > 0)
    under[:, :, 2] = pieces + np.uint8(support) * 128
    return im, old, owner, tone, coverage, under, postrows


def transverse_layer(side, owner, tone, under, rows):
    """Both faces can be moved. Store the order of the visible and buried pieces."""
    rails = owner == 2
    _, labels, _, _ = cv.connectedComponentsWithStats(rails.astype("uint8"), 8)
    clean = np.zeros_like(owner)
    for i, shape in enumerate(rows, 1):
        x, y = shape["pts"][0]
        component = labels[y, x]
        if component:
            clean[labels == component] = i
            shape["railPiece"] = i
    _, near = nd.distance_transform_edt(clean == 0, return_indices=True)
    under_rail = (under[:, :, 0] == 2) & (under[:, :, 2] & 127 != 0)
    rail_ids = clean.copy()
    rail_ids[under_rail] = clean[tuple(near)][under_rail]
    if side == "palm":
        behind = (mask(palm_buried_post, PALM) >= 128) & rails
        post_id = under[:, :, 2] & 127
        _, nearest = nd.distance_transform_edt(post_id == 0, return_indices=True)
        under[:, :, 2][behind] |= post_id[tuple(nearest)][behind]
        exposed = (owner == 20).astype(np.float32)
        weight = cv.GaussianBlur(exposed, (0, 0), 25)
        light = cv.GaussianBlur(exposed * tone, (0, 0), 25) / np.maximum(weight, 1e-8)
        hidden_light = np.clip(light * 0.96, 46, 194)
    # The rail edit may enter an existing aperture, but never a foreground cord.
    rail_support = rails | ((under[:, :, 2] & 128) > 0)
    if side != "palm":
        # At this crossing the post physically stays in front of the rails.
        rail_support &= owner != 20
    rail = np.zeros_like(under)
    if side == "thumb":
        yy, xx = np.indices(owner.shape)
        top = (
            THUMB[1]
            + np.interp(
                2 * (xx - THUMB[0]),
                [0, 130, 234, 326, 421, 582, 690, 800, 900, 1000],
                [250, 115, 83, 66, 54, 80, 100, 155, 250, 275],
            )
            / 2
        )
        pocket = (yy >= top) & (rail_support | (owner == 20))
        rail[:, :, 0][pocket] = 1
        rail[:, :, 1][pocket] = 29
    if side == "palm":
        rail[:, :, 1][behind] = hidden_light[behind]
    rail[:, :, 2] = rail_ids + np.uint8(rail_support) * 128
    # Native thread remains independently dyeable. When its host is removed,
    # use the same underlying surface as the immediately adjacent leather.
    distance, neighbour = nd.distance_transform_edt(owner == 6, return_indices=True)
    host = owner[tuple(neighbour)]
    attached = (owner == 6) & (distance <= 6) & np.isin(host, [2, 20])
    under[attached] = under[tuple(neighbour)][attached]
    rail[attached] = rail[tuple(neighbour)][attached]
    rail[:, :, 0][attached] |= np.where(host[attached] == 2, 64, 128).astype("uint8")
    return rail


def contours(key, category, mask, prefix):
    return [
        {"view": key, "cat": category, "name": f"{prefix} {i}", "pts": p}
        for i, p in enumerate(subcontours(mask), 1)
    ]


def generate():
    rows = {}
    for side in ("back", "palm", "thumb"):
        key = "first-base-" + side
        photo = register(side) if side != "thumb" else None
        if photo is not None:
            Image.fromarray(photo).save(
                A / (key + "-trace-photo.webp"), quality=95, method=6
            )
        _, old, owner, tone, coverage, under, postrows = local_assets(side, photo)
        Image.fromarray(np.dstack((owner, tone, coverage))).save(
            A / (key + "-cross-fields.png"), optimize=True
        )
        rows[key + "|cross_post"] = postrows

        rows[key + "|web"] = contours(key, "web", owner == 2, "Dwarsstrook")
        rail = transverse_layer(side, owner, tone, under, rows[key + "|web"])
        Image.fromarray(rail).save(A / (key + "-rail-backing.png"), optimize=True)
        Image.fromarray(under).save(A / (key + "-cross-backing.png"), optimize=True)
        if side == "back":
            rows[key + "|lining"] = contours(key, "lining", owner == 5, "Voering")
        if side == "thumb":
            rows[key + "|laces_extra"] = contours(
                key, "laces", (owner == 3) & (old != 3), "Veter achter het web"
            )
            rows[key + "|body_extra"] = contours(
                key, "body", (owner == 1) & (old == 2), "Palm achter het web"
            )
    return rows


if __name__ == "__main__":
    import argparse
    import json

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "contours", type=Path, help="Output JSON for the fitted tracer groups"
    )
    args = parser.parse_args()
    args.contours.write_text(json.dumps(generate(), ensure_ascii=False))
