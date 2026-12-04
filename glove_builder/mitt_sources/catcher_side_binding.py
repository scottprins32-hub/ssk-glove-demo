"""Trace the visible Catcher 044 binding in its two side photographs."""

import json
import re

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator

from catcher_binding import BINDING, LUMA, STUDIO
from catcher_leather_light import build as build_leather


# Each station records the two edges of the folded rim in the corresponding
# PNSM04426F photo. The lace masks and original alpha still cover this strip.
HEEL = {
    "thumb": (
        (53,527,541), (61,542,559), (73,552,579), (90,569,603),
        (110,602,632), (132,631,650), (151,644,673), (177,663,693),
        (195,680,709), (211,685,722), (250,706,737), (293,721,749),
        (319,728,751), (355,729,752), (388,726,748), (421,719,744),
        (442,712,738), (459,705,722),
    ),
    "pinky": (
        (58,471,494), (80,511,543), (101,554,576), (121,586,619),
        (141,620,649), (160,644,665), (179,662,685), (196,686,713),
        (213,700,724), (240,709,741), (273,725,752), (303,735,759),
        (336,741,763), (370,745,765), (408,745,764), (453,742,762),
        (478,739,754), (505,733,751), (530,728,745), (557,719,734),
        (578,708,722), (603,699,711), (623,686,705), (647,679,698),
        (667,670,685), (684,657,674), (708,644,660), (731,628,646),
        (752,612,628), (772,594,610), (795,574,592), (815,550,570),
        (832,526,545), (847,507,517),
    ),
}
WRIST_LOWER = (
    (220,276,288), (236,281,292), (253,287,298), (270,289,300),
    (288,289,300), (307,287,298), (322,285,295), (329,283,291),
)
WRIST_UPPER = (
    (209,245,258), (219,240,251), (232,237,247), (250,239,250),
    (265,243,253), (280,248,258), (295,255,266), (309,264,274),
    (320,275,285), (327,284,292),
)
WRIST_TURN = (
    (244,208,222), (253,204,217), (263,205,215), (273,209,221),
    (280,218,229), (287,229,244),
)
PINKY_TURN = (
    (422,19,37), (438,19,47), (451,27,54), (467,36,64), (488,50,73),
    (507,60,84), (522,65,86),
)
RIM_ROLES = (1, 4, 8, 10, 11, 12, 13, 14, 17)
LACE = 3


def band(primary, transverse, edges):
    axis, low, high = np.asarray(edges).T
    # Interpolate just the measured segment; no extrapolation past the last
    # visible portion into the web or a loop.
    pos = np.clip(primary, axis[0], axis[-1])
    return ((primary >= axis[0]) & (primary <= axis[-1])
            & (transverse >= PchipInterpolator(axis, low)(pos))
            & (transverse <= PchipInterpolator(axis, high)(pos)))


def refit(side, plate, catalogue, field, seat):
    owner, _, fibre = field.transpose(2, 0, 1)
    y, x = np.indices(owner.shape)
    area = band(x, y, HEEL[side])
    if side == "thumb":
        area |= band(x, y, WRIST_LOWER) | band(x, y, WRIST_UPPER) | band(y, x, WRIST_TURN)
    else:
        area |= band(y, x, PINKY_TURN)

    # The photographed rim is continuous beneath the cord. Keep the cord's
    # mask and lighting on top. Borrow the underlying tone where the source
    # pixel shows cord instead of hide.
    alpha = plate[:, :, 3]
    face = area & np.isin(owner, RIM_ROLES) & (alpha > 0)
    light = plate[:, :, :3].astype(np.float32) @ LUMA
    tone = np.uint8(np.rint(np.clip(128 * light / 88, 10, 255)))
    updated = field.copy()
    updated[face, 0] = BINDING
    updated[face, 1] = tone[face]

    exposed = face & (fibre == 0) & (alpha >= 225)
    support = cv.GaussianBlur(exposed.astype(np.float32), (0, 0), 5)
    filtered = cv.GaussianBlur(tone.astype(np.float32) * exposed, (0, 0), 5)
    nearby = ndi.distance_transform_edt(~exposed, return_distances=False, return_indices=True)
    under = np.where(support > .05, filtered / np.maximum(support, .05), tone[tuple(nearby)])
    protected = (seat[:, :, 0] > 0) & np.isin(seat[:, :, 1], RIM_ROLES) & (alpha > 0)
    behind = area & protected & ((owner == LACE) | face)
    backing = seat.copy()
    backing[behind, 1] = BINDING
    backing[behind, 2] = np.uint8(np.rint(under[behind]))
    # The material cleanup had also kept one tip-edge pixel outside the
    # original catalogue map, at the end of the upper longitudinal welt.
    old_welts = (catalogue[:, :, 0] == BINDING) | ((x == 217) & (y == 551))
    welting = (side == "pinky") & old_welts & np.isin(owner, (BINDING, 16)) & ~area
    # The tips of the longitudinal welts were still assigned to the bies.
    # Their photographic edge continues into the existing welting mask.
    updated[welting, 0] = 16
    updated[welting, 1] = 0
    return updated, backing, welting


def editable_contours(mask, view, category):
    # Trace the pixel edges instead of the pixel centres. A removed contour
    # must clear its last rim pixels too, including a one-pixel welt tip.
    enlarged = cv.resize(np.uint8(mask), None, fx=4, fy=4, interpolation=cv.INTER_NEAREST)
    outlines, _ = cv.findContours(enlarged, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)
    rows = []
    for outline in sorted(outlines, key=cv.contourArea, reverse=True):
        points = cv.approxPolyDP(outline, .4 if category == "binding" else 1.05, True).reshape(-1, 2)
        if len(points) >= 3:
            if category == "binding":
                zone = "polsrand" if view == "catcher-thumb" and points[:, 1].max() < 4 * 320 else "hielrand"
                label = f"Bies · {zone}"
            else:
                label = "Welting · uiteinde"
            points = (points + .5) / 4
            if category != "binding":
                points = np.round(points, 1)
            rows.append(dict(view=view, cat=category, name=f"{label} {len(rows) + 1}", pts=points.tolist()))
    return rows


def write(studio=STUDIO):
    assets = studio / "assets"
    path = studio / "traces.json"
    data = json.loads(path.read_text())
    for side in HEEL:
        view = f"catcher-{side}"

        def read(suffix):
            return np.asarray(Image.open(assets / f"{view}{suffix}"))

        fields, seat, welting = refit(
            side, read(".webp"), read("-catalogue-id.png"), read("-lace-fields.png"), read("-lace-seat.png")
        )
        for tag, array in (("lace-fields", fields), ("lace-seat", seat)):
            Image.fromarray(array).save(assets / f"{view}-{tag}.png", optimize=True)
        for tag, array in zip(("leather-light", "uncovered-light"), build_leather(side, assets)):
            Image.fromarray(array).save(assets / f"{view}-{tag}.webp", lossless=True, method=6)
        is_binding = lambda shape: shape["view"] == view and shape["cat"] == "binding"
        data["shapes"] = [shape for shape in data["shapes"] if not is_binding(shape)]
        data["shapes"].extend(editable_contours(fields[:, :, 0] == BINDING, view, "binding"))
        if side == "pinky":
            is_tip = lambda shape: shape["view"] == view and shape["name"].startswith("Welting · uiteinde ")
            data["shapes"] = [shape for shape in data["shapes"] if not is_tip(shape)]
            data["shapes"].extend(editable_contours(welting, view, "welting"))
        legend = data["views"][view]["legend"]
        if not any(zone["id"] == "binding" for zone in legend):
            legend.append(dict(id="binding", field="binding", label="Bies", hex="#277b5d", index=4))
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
