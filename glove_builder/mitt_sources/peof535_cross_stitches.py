"""Keep each photographed F-Cross dash separately editable, including its soft edge."""

from heapq import heappop, heappush

import cv2 as cv
import numpy as np
from scipy import ndimage as ndi

NAMES = {1: "Palmplooi", 2: "Web 1", 9: "Web 2", 10: "Rug 1"}


def peaks(patch):
    # Intensities peak at the exposed thread between consecutive needle holes.
    light = ndi.gaussian_filter(patch.astype(float), 0.57, mode="constant")
    marker = np.maximum(0, light - 12)
    while True:
        grown = np.minimum(ndi.maximum_filter(marker, 3), light)
        if np.array_equal(marker, grown):
            break
        marker = grown
    maxima = (
        (light == ndi.maximum_filter(light, 3))
        & (light > 22)
        & (light - marker >= 11.99)
    )
    labels, n = ndi.label(maxima, np.ones((3, 3)))
    spots = []
    for i in range(1, n + 1):
        ys, xs = np.where(labels == i)
        mid = np.argmin((ys - ys.mean()) ** 2 + (xs - xs.mean()) ** 2)
        spots.append((light[ys[mid], xs[mid]], int(ys[mid]), int(xs[mid])))
    kept = []
    for intensity, y, x in sorted(spots, reverse=True):
        if all((px - x) ** 2 + (py - y) ** 2 >= 7 for py, px in kept):
            kept.append((y, x))
    return sorted(kept) or [np.unravel_index(patch.argmax(), patch.shape)]


def divide(patch, seeds):
    if len(seeds) == 1:
        return (patch > 0).astype(np.int32)
    # Flood along the fibre. Crossing a dim gap is costlier than following
    # a bright stitch into its antialiased edge.
    h, w = patch.shape
    cost = np.full((h, w), np.inf)
    owners = np.zeros((h, w), np.int32)
    queue = []
    for i, (y, x) in enumerate(seeds, 1):
        owners[y, x] = i
        cost[y, x] = 0
        heappush(queue, (0.0, i, y, x))
    resistance = 1 / (0.13 + patch.astype(float) / 255)
    while queue:
        travel, i, y, x = heappop(queue)
        if travel != cost[y, x]:
            continue
        for dy, dx, step in (
            (1, 0, 1),
            (-1, 0, 1),
            (0, 1, 1),
            (0, -1, 1),
            (1, 1, 1.414),
            (-1, -1, 1.414),
            (1, -1, 1.414),
            (-1, 1, 1.414),
        ):
            ny, nx = y + dy, x + dx
            if not (0 <= ny < h and 0 <= nx < w and patch[ny, nx]):
                continue
            value = travel + step * (resistance[ny, nx] + resistance[y, x])
            if value < cost[ny, nx]:
                cost[ny, nx] = value
                owners[ny, nx] = i
                heappush(queue, (value, i, ny, nx))
    return owners


def trace_thread(thread, pad, min_area=2):
    alpha = thread[:, :, 2]
    all_pieces = np.zeros(alpha.shape, np.uint16)
    shapes = []
    for role, name in NAMES.items():
        field = (thread[:, :, 0] == role) & (alpha > 0)
        count, segments, stats, _ = cv.connectedComponentsWithStats(
            field.astype(np.uint8)
        )
        number = 0
        for label in range(1, count):
            x, y, w, h, area = stats[label]
            local = segments[y : y + h, x : x + w] == label
            patch = np.where(local, alpha[y : y + h, x : x + w], 0)
            if area < min_area or patch.max() < 48:
                continue
            pieces = divide(patch, peaks(patch))
            for piece in range(1, pieces.max() + 1):
                owned = pieces == piece
                # Trace the visible face at subpixel precision. The piece map
                # also records all its softer edge pixels for a clean deletion.
                face = owned & (patch >= min(40, int(patch[owned].max())))
                large = cv.resize(
                    face.astype(np.uint8),
                    None,
                    fx=4,
                    fy=4,
                    interpolation=cv.INTER_NEAREST,
                )
                contours, _ = cv.findContours(
                    large, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE
                )
                loop = max(contours, key=cv.contourArea)
                corners = cv.approxPolyDP(loop, 1.05, True).reshape(-1, 2)
                if len(corners) < 3:
                    continue
                points = (corners + 0.5) / 4 + [x + pad, y + pad]
                number += 1
                index = len(shapes) + 1
                all_pieces[y : y + h, x : x + w][owned] = index
                shapes.append(
                    {
                        "cat": "stitching",
                        "name": f"{name} · steek {number}",
                        "pts": np.round(points, 1).tolist(),
                        "dash": index,
                    }
                )
    packed = np.zeros((*alpha.shape, 3), np.uint8)
    packed[:, :, 0] = all_pieces & 255
    packed[:, :, 1] = all_pieces >> 8
    return shapes, packed


def trace_corner(thread,recovered,pad):
    # The recovered corner touches an existing dash. Its own IDs preserve
    # every pre-existing stitch and any saved move or deletion of that stitch.
    former=thread.copy()
    former[recovered]=0
    shapes,packed=trace_thread(former,pad)
    corner,extra=trace_thread(np.where(recovered[:,:,None],thread,0),pad)
    base=len(shapes)
    for row in corner:
        row["name"]=f'Web 1 · hoeksteek {row["dash"]}'
        row["dash"]+=base
    labels=extra[:,:,0].astype(np.uint16)+256*extra[:,:,1].astype(np.uint16)
    added=labels>0
    labels[added]+=base
    packed[added,0]=labels[added]&255
    packed[added,1]=labels[added]>>8
    return shapes+corner,packed
