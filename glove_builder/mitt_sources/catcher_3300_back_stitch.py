"""Refine the photographed SE-CM-3300 back stitches at their registered positions."""

import json
import re

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from build_pim_catcher_back import PAD, STITCH_RUNS_3300, STUDIO, mask
from catcher_ii_thumb_photo import contours
from zpro_leather_light import lightness, local_average

VIEW = "catcher-3300-back"
LEATHER = (2, 10, 11, 22)
PALM = 24
# Scott identified the photographed pink inboard strip as the continuation
# of the palm. The outline crosses beneath the existing lace faces.
PALM_WINDOW = ("630,174 650,176 676,195 700,218 725,243 753,274 783,305 809,341 "
               "830,377 849,412 847,441 828,461 794,482 762,478 735,463 708,444 "
               "674,420 647,397 627,374 610,339 595,300 590,268 595,235 608,205")


def palm_extension(photo, raw):
    r, g, b = photo[:, :, :3].astype(np.int16).transpose(2, 0, 1)
    window = np.pad(mask((raw.shape[0]-2*PAD, raw.shape[1]-2*PAD), PALM_WINDOW), PAD)
    pink = window & np.isin(raw, (2, 6)) & (r-g > 24) & (r-b > 9)
    components, _ = ndi.label(pink, structure=np.ones((3, 3), bool))
    sizes = np.bincount(components.ravel())
    # Several lace faces cross the strip, but all large photographed pink
    # islands in this window belong to the same component of the glove.
    face = (components > 0) & (sizes[components] >= 22)
    near = ndi.distance_transform_edt(~face) <= 3.2
    web = window & near & np.isin(raw, (2, 6)) & (photo[:, :, 3] > 240)
    # Only the occluded leather receives the extended role. The lace face,
    # low slot and cutout keep their original material and depth.
    seat = window & (ndi.distance_transform_edt(~face) <= 12)
    return web, seat

# Centres between paired rows read from the registered photograph. The two
# crossbar rows sit to the left of the old search corridors. Follow the
# exterior stitch row down into the curved leather rather than the cut edge.
PHOTO_RUNS = (
    (13, "613,248 631,265 653,287 677,313 700,339 722,363 745,387 768,415 790,449"),
    (10, "687,160 708,177 735,204 762,228 788,253 812,277 836,304 861,337 882,382"),
    (12, "554,369 572,411 592,452 620,486 650,511 684,530 717,541 751,546 "
         "784,540 811,531 840,513 860,498"),
    (10, "227,199 207,230 193,272 179,316 167,360 158,401 152,447 149,490 148,537"),
    (10, "372,101 352,123 332,154 311,195 300,231 290,267 289,307 291,343 298,382 "
         "306,427 316,475 322,534"),
    (14, "402,531 404,489 408,447 414,404 422,363 433,330 448,307 466,297 "
         "486,298 503,310 516,331 525,360 531,397 536,441 540,481 544,527"),
)


FIBRE_ROWS = (
    ((627, 426), (633, 449), (638, 480), (642, 510), (646, 540), (650, 570),
     (654, 600), (658, 630), (661, 649)),
    ((635, 426), (641, 449), (646, 480), (650, 510), (654, 540), (657, 570),
     (661, 600), (665, 630), (667, 649)),
    ((802, 380), (827, 412), (852, 445), (883, 480), (909, 510), (936, 540), (960, 567)),
)


def recover(photo, fields, thread, cord_edge):
    owner = fields[:, :, 0]
    luma = lightness(photo[:, :, :3])
    search = np.pad(np.logical_or.reduce([
        mask((owner.shape[0]-2*PAD, owner.shape[1]-2*PAD), path, width)
        for width, path in STITCH_RUNS_3300
    ]), PAD)
    confirmed = np.pad(np.logical_or.reduce([
        mask((owner.shape[0]-2*PAD, owner.shape[1]-2*PAD), path, width)
        for width, path in (*STITCH_RUNS_3300[:6], *PHOTO_RUNS)
    ]), PAD)
    known = (owner == 6) & np.isin(thread[:, :, 0], LEATHER)
    on_hide = np.isin(owner, LEATHER) & (photo[:, :, 3] >= 250)
    # Keep the existing lace coverage, dark slots, logos and other trim out
    # of the stitch dye. Stay close to a stitch already identified on the photo.
    safe = ndi.binary_erosion(on_hide | known, iterations=2) & (cord_edge[:, :, 1] == 0)
    vents = np.zeros_like(owner)
    for x, y in ((245, 282), (237, 352), (234, 425), (232, 490), (294, 481),
                 (360, 250), (356, 322), (351, 393), (350, 478)):
        centre = (round(x*(owner.shape[1]-2*PAD)/1000)+PAD,
                  round(y*(owner.shape[1]-2*PAD)/1000)+PAD)
        cv.circle(vents, centre, 12, 1, -1)
    safe &= vents == 0
    relief = local_average(on_hide.astype(np.float32), luma, 3.2) - luma
    r, g, b = photo[:, :, :3].astype(np.float32).transpose(2, 0, 1)
    blue_fibre = (b-g > 4) & (b-r > -19) & (r-g < 46)
    near = ndi.distance_transform_edt(~known)
    # The pink leather also retains dark fibres that do not pass a blue
    # chroma test after resizing. Admit those only in measured seam runs.
    paired = np.zeros_like(owner)
    for row in FIBRE_ROWS:
        cv.polylines(paired, [np.int32(row)], False, 1, 5)
    traced_fibre = (confirmed | (paired > 0)) & (relief > 3.1)
    candidate = on_hide & safe & (traced_fibre | (search & blue_fibre & (relief > 3.2) & (near <= 3.2)))
    labels, _ = ndi.label(candidate, structure=np.ones((3, 3), bool))
    accepted = np.zeros_like(candidate)
    for index, box in enumerate(ndi.find_objects(labels), 1):
        segment = labels[box] == index
        size = np.count_nonzero(segment)
        if 3 <= size <= 100 and np.max(relief[box][segment]) >= 4.4:
            accepted[box] |= segment
    return accepted, relief


def build():
    assets = STUDIO / "assets"

    def read(suffix):
        return np.array(Image.open(assets / (VIEW+suffix)))

    fields = read("-id.png")
    raw = fields[:, :, 0].copy()
    light = read("-leather-light.webp")
    thread = read("-thread.png")
    photo = read(".webp")
    added, relief = recover(photo, fields, thread, read("-ribbon-edge.png"))
    pieces = np.zeros_like(thread)
    rows = []
    for index, points in enumerate(contours(added, 1.8, .26), 1):
        footprint = np.zeros_like(raw)
        cv.fillPoly(footprint, [np.rint(points).astype(np.int32)], 1)
        here = (footprint > 0) & added
        pieces[here, 0] = index % 256
        pieces[here, 1] = index // 256
        rows.append(dict(view=VIEW, cat="stitching", name=f"Naadsteek {index}", pts=points, dash=index))
    added &= np.any(pieces[:, :, :2] > 0, axis=2)
    thread[added, 0] = raw[added]
    # The source leather shader already contains the local diffuse and grain.
    # Preserve its values so lifting a stitch still reveals the same hide.
    thread[added, 1] = light[added, 0]
    thread[added, 2] = np.rint(255*np.clip(.30 + (relief[added]-2.8)*.12, .30, .88))
    fields[added, 0] = 6
    fields[added, 1] = np.rint(138-2.7*relief[added]).clip(75, 139)
    palm, seat_palm = palm_extension(photo, raw)
    fields[palm & (fields[:, :, 0] == 2), 0] = PALM
    thread[palm & (thread[:, :, 0] == 2), 0] = PALM
    seat = read("-lace-seat.png")
    seat[seat_palm & (seat[:, :, 1] == 2), 1] = PALM
    for suffix, array in (("id", fields), ("thread", thread), ("pieces", pieces), ("seat", seat)):
        Image.fromarray(array).save(assets / (VIEW+"-stitch-refit-"+suffix+".png"), optimize=True)

    trace = STUDIO / "traces.json"
    data = json.loads(trace.read_text())
    data["shapes"] = [s for s in data["shapes"] if not
                      (s["view"] == VIEW and s["cat"] == "stitching" and s.get("dash"))]
    info = data["views"][VIEW]
    info["idmap"] = "assets/"+VIEW+"-stitch-refit-id.png"
    info["legend"] = [part for part in info["legend"] if part["index"] != PALM]
    info["legend"].append(dict(id="palm", field="palm", label="Palm · strook onder het web",
                               hex="#bd6682", index=PALM))
    data["shapes"] = [s for s in data["shapes"] if not (s["view"] == VIEW and s["cat"] == "palm")]
    # Trace the dye boundary from the registered image including its
    # continuation under crossing laces for an editable single piece.
    strip = palm | (seat_palm & (seat[:, :, 1] == PALM))
    boundaries = contours(ndi.binary_fill_holes(strip), 30, .65)
    for index, boundary in enumerate(boundaries, 1):
        rows.append(dict(view=VIEW, cat="palm", name=f"Doorlopende palmstrook {index}", pts=boundary))
    data["shapes"].extend(rows)
    payload = json.dumps(data, separators=(",", ":"))
    trace.write_text(payload+"\n")
    tracer = STUDIO / "tracer.html"
    tracer.write_text(re.sub(r"^const DATA = .+;$", lambda _: f"const DATA = {payload};",
                             tracer.read_text(), count=1, flags=re.M))


if __name__ == "__main__":
    build()
