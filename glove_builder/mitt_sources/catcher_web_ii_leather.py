"""Transfer the two photographed faces of Catcher Web II into its existing mounts."""

import json

import cv2 as cv
import numpy as np
from catcher_ii_seams import FRONT_RUNS, PALM_RUNS
from catcher_leather_light import ASSETS
import catcher_ii_lace_joins
from finish_catcher_ii import FRONT, MOUNTS, PALM, registration
from PIL import Image
from scipy import ndimage as ndi
from zpro_leather_light import lightness, local_average


def photo_material(palm):
    orientation = "palm" if palm else "oblique"
    rgb = np.asarray(Image.open(ASSETS / f"catcher-ii-reference-{orientation}.jpg"))
    source = np.float32(PALM if palm else FRONT) * rgb.shape[1] / 475
    runs = PALM_RUNS if palm else FRONT_RUNS
    window = np.zeros(rgb.shape[:2], np.uint8)
    boundary = np.vstack(
        (source[0], source[1:, -1], source[-1, -2::-1], source[1:0:-1, 0])
    )
    cv.fillPoly(window, [np.rint(boundary).astype("int32")], 1)
    red, green, blue = rgb.astype(np.float32).transpose(2, 0, 1)
    warm = (red - blue > 32) & (red > 1.43 * (blue + 1)) & (green > 1.15 * (blue + 1))
    # The upper crown is one brushed piece, including the leather between
    # the rim laces and the first row of thread. Both polylines are in the
    # 600px oblique product photograph. Sample below the orange lace ends.
    crown = np.zeros_like(window)
    brushed = np.zeros_like(window)
    if not palm:
        edge = [
            (191, 115),
            (202, 97),
            (225, 86),
            (241, 62),
            (247, 45),
            (258, 32),
            (276, 23),
            (300, 20),
            (324, 21),
            (350, 25),
            (381, 33),
            (415, 45),
            (446, 56),
            (475, 70),
            (481, 77),
            (476, 83),
            (466, 91),
            (461, 97),
            (443, 96),
            (426, 98),
            (409, 103),
            (393, 115),
            (381, 131),
            (375, 147),
            (349, 142),
            (322, 136),
            (294, 129),
            (261, 123),
            (231, 116),
            (207, 111),
        ]
        below_wraps = [
            (244, 56),
            (257, 46),
            (277, 43),
            (300, 40),
            (322, 41),
            (341, 45),
            (362, 49),
            (382, 54),
            (403, 60),
            (424, 65),
            (445, 71),
            (462, 77),
            (474, 76),
            (458, 94),
            (440, 96),
            (421, 97),
            (403, 104),
            (389, 115),
            (378, 123),
            (365, 125),
            (345, 119),
            (314, 113),
            (283, 106),
            (258, 101),
            (236, 96),
        ]
        cv.fillPoly(crown, [np.int32(edge)], 1)
        cv.fillPoly(brushed, [np.int32(below_wraps)], 1)
    area = cv.dilate(window, np.ones((7, 7), np.uint8)) > 0
    hide = area & (np.max(rgb, axis=2) < 198) & (~warm | (brushed > 0))
    grooves = np.zeros_like(window)
    for run in runs:
        cv.polylines(grooves, [np.int32(run)], False, 1, 6)
    blue_fibre = (blue > 1.04 * red + 2) & (blue > green + 5)
    grooves |= cv.dilate(np.uint8(blue_fibre & area), np.ones((3, 3), np.uint8))
    donors = hide & (grooves == 0)
    # Do not project the edge of a former lace or the white table onto the
    # lower band when the wrap sits at another angle in the target camera.
    contaminated = (warm & (brushed == 0)) | (np.min(rgb, axis=2) > 214)
    halo = cv.dilate(np.uint8(contaminated), np.ones((3, 3), np.uint8)) > 0
    donors &= ~halo
    ref = lightness(rgb)
    clean = ref.copy()
    for part in np.unique(crown):
        same = crown == part
        sample = same & donors
        weights = sample.astype(np.float32)
        near = ndi.distance_transform_edt(
            ~sample, return_distances=False, return_indices=True
        )
        surface = local_average(weights, ref, 4)
        weight = cv.GaussianBlur(weights, (0, 0), 4)
        missing = same & ~sample
        clean[missing] = np.where(weight > 0.06, surface, ref[tuple(near)])[missing]
    broad = cv.GaussianBlur(clean, (0, 0), 3)
    detail = np.where(donors, clean - broad, 0)
    # The upper brushed crown and separate dark lower rail have different
    # finishes. Keep one diffuse reference across both sides of each seam.
    ordinary = (
        (window > 0) & donors & (cv.dilate(crown, np.ones((7, 7), np.uint8)) == 0)
    )
    plain_anchor = int(np.rint(np.median(ref[ordinary])))
    anchors = np.full(ref.shape, plain_anchor, np.float32)
    if not palm:
        core = cv.erode(brushed, np.ones((9, 9), np.uint8)) > 0
        brushed_anchor = int(np.rint(np.median(ref[core & donors]))) - 3
        transition = cv.GaussianBlur(crown.astype(np.float32), (0, 0), 1)
        anchors += transition * (brushed_anchor - plain_anchor)
    return source, broad, detail, anchors


def repair_crown(side):
    """The native seam left tiny lining specks and pinholes inside the replacement."""
    stem = "catcher-ii-" + side
    fields_path, plate_path = ASSETS / (stem + "-id.png"), ASSETS / (stem + ".webp")
    fields, plate = np.array(Image.open(fields_path)), np.array(Image.open(plate_path))
    shapes = json.loads((ASSETS.parent / "traces.json").read_text())["shapes"]
    web = np.zeros(fields.shape[:2], np.uint8)
    for category, value in (("web", 1), ("opening", 0), ("laces", 0)):
        for shape in shapes:
            if shape["view"] == stem and shape["cat"] == category:
                cv.fillPoly(web, [np.rint(shape["pts"]).astype("int32")], value)
    palm = side == "palm"
    source = np.float32(PALM if palm else FRONT) * 600 / 475
    xy, _ = registration(
        web.shape, source, np.float32(MOUNTS[side]) * web.shape[1] / 540
    )
    runs = PALM_RUNS if palm else FRONT_RUNS
    inset = np.zeros((600, 600), np.uint8)
    cv.fillPoly(inset, [np.int32(runs[1] + runs[2][::-1])], 1)
    # Stitch holes in the donor thread are backed by the same solid leather.
    for run in runs:
        cv.polylines(inset, [np.int32(run)], False, 1, 9)
    inside = (web > 0) & (cv.remap(inset, xy, None, cv.INTER_NEAREST) > 0)
    fibres = np.asarray(Image.open(ASSETS / f"catcher-{side}-lace-fields.png"))[:, :, 2]
    # The existing photographed lace ends and true cutouts stay in front.
    # Old thread left both clear centres and antialiased edges. Find the
    # whole enclosed low-alpha island; the exterior / large openings belong
    # to larger connected components, and traced apertures are masked above.
    _, patches, size, _ = cv.connectedComponentsWithStats(
        np.uint8(plate[:, :, 3] < 253)
    )
    small = (patches > 0) & (size[patches, cv.CC_STAT_AREA] <= 180)
    _, voids, void_sizes, _ = cv.connectedComponentsWithStats(
        np.uint8(plate[:, :, 3] == 0)
    )
    real_gap = (voids > 0) & (void_sizes[voids, cv.CC_STAT_AREA] > 12)
    protected = np.isin(patches, np.unique(patches[real_gap]))
    small &= ~protected
    enclosed = small & inside & np.isin(fields[:, :, 0], [0, 2, 5]) & (fibres == 0)
    # Complete the one-pixel antialias fringe while keeping the silhouette.
    fringe = cv.dilate(enclosed.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    enclosed |= (
        fringe
        & inside
        & (fields[:, :, 0] == 2)
        & (plate[:, :, 3] >= 253)
        & (plate[:, :, 3] < 255)
        & (fibres == 0)
    )
    inherited_lining = (
        inside & (fields[:, :, 0] == 5) & (fields[:, :, 2] == 0) & (fibres == 0)
    )
    repair = (enclosed | inherited_lining) & ~protected
    if not repair.any():
        return
    face = (fields[:, :, 0] == 2) & (fields[:, :, 2] == 255) & (plate[:, :, 3] == 255)
    nearest = ndi.distance_transform_edt(
        ~face, return_distances=False, return_indices=True
    )
    material = repair & ((fields[:, :, 0] != 2) | (fields[:, :, 2] != 255))
    sample = tuple(nearest[:, material])
    fields[material] = fields[sample]
    plate[material, :3] = plate[sample][:, :3]
    plate[enclosed, 3] = 255
    Image.fromarray(fields).save(fields_path, optimize=True)
    Image.fromarray(plate).save(plate_path, lossless=True, exact=True, method=4)


def build(side):
    stem = "catcher-ii-" + side
    fields = np.asarray(Image.open(ASSETS / (stem + "-id.png")))
    plate = np.asarray(Image.open(ASSETS / (stem + ".webp")))
    face = (fields[:, :, 0] == 2) & (fields[:, :, 2] >= 128) & (plate[:, :, 3] > 0)
    source, broad, detail, anchor = photo_material(side == "palm")
    target = np.float32(MOUNTS[side]) * face.shape[1] / 540
    xy, depth = registration(face.shape, source, target)
    # Part of the rolled perimeter falls just outside the original control
    # triangles. Extend the nearest registered leather on this web there.
    measured = face & (depth[:, :, 0] >= 0)
    near = ndi.distance_transform_edt(
        ~measured, return_distances=False, return_indices=True
    )

    def project(light):
        return cv.remap(light, xy, None, cv.INTER_LINEAR)[tuple(near)]

    projected_broad, projected_grain = project(broad), project(detail)
    # Project grain only where the corresponding photo pixel actually exists.
    # The last few pixels of a perimeter use the existing mounted rim relief.
    missing = face & ~measured
    if missing.any():
        distance = cv.distanceTransform(np.uint8(~measured), cv.DIST_L2, 5)
        blend = np.minimum(distance / 6, 1)
        rim = fields[:, :, 1].astype(np.float32)
        filtered = local_average(face.astype(np.float32), rim, 3)
        projected_grain[missing] = (1 - blend[missing]) * projected_grain[
            missing
        ] + blend[missing] * (rim - filtered)[missing] * 0.1
    packed = np.zeros_like(fields)
    anchors = np.rint(project(anchor)).astype(np.uint8)
    packed[:, :, 0][face] = np.rint(
        160 + (projected_broad[face] - anchors[face]) * 2
    ).clip(1, 255)
    packed[:, :, 1][face] = np.rint(128 + projected_grain[face] * 5).clip(1, 255)
    packed[:, :, 2][face] = anchors[face]
    return packed


if __name__ == "__main__":
    for side in MOUNTS:
        repair_crown(side)
        Image.fromarray(build(side)).save(
            ASSETS / f"catcher-ii-{side}-leather-light.webp", lossless=True, method=6
        )
        if side in catcher_ii_lace_joins.VIEWS:
            catcher_ii_lace_joins.write(side, ASSETS)
