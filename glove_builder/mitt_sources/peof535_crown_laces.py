"""Reconstruct photographed edge coverage where F-Cross palm laces wrap the crown."""

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from zpro_leather_light import lightness

STEM = "peof535-cross-palm"
WEB, LACES = 2, 3
# The inside of the photographed roll. Stop before its sewn rows, and before
# the wrap meets the separate binding at the left. Tracer canvas coordinates.
CONTACT = (
    (113, 194), (132, 196), (150, 203), (160, 212), (168, 205),
    (181, 185), (201, 165), (224, 139), (246, 119), (269, 104),
    (293, 93), (318, 87), (340, 84), (357, 91),
)
# Dark leather exposed between the first gold wrap and the pale turn below it.
# The pale fold and the aperture on the right do not belong to this face.
CAP = (
    (120, 194), (127, 188), (134, 181), (142, 176), (149, 177),
    (153, 180), (157, 186), (165, 190), (174, 192), (174, 206),
    (171, 210), (165, 205), (160, 200), (150, 196), (140, 194),
    (131, 193), (124, 195),
)


def soften_roll_light(owner, packed):
    """Keep leather relief but lower the sharp reflected peaks on this roll."""
    roll = owner == WEB
    diffuse = packed[:, :, 0][roll].astype(float) - 160
    detail = packed[:, :, 1][roll].astype(float) - 128
    packed[:, :, 0][roll] = np.rint(160 + diffuse * np.where(diffuse > 0, .56, .92))
    packed[:, :, 1][roll] = np.rint(128 + detail * np.where(detail > 0, .37, .73))


def build(plate, owner, thread):
    photo = plate[:, :, :3].astype(np.float32)
    y, x = np.indices(owner.shape)
    last_row = np.interp(x, *np.asarray(CONTACT).T)
    collar = (x >= CONTACT[0][0]) & (x <= CONTACT[-1][0]) & (y <= last_row)
    # Keep the aperture/outline matte and the thread masks. The plate's solid
    # cord face is also authoritative, even under a strong leather highlight.
    safe = collar & (plate[:, :, 3] == 255) & (thread[:, :, 2] == 0)
    web = safe & (owner == WEB)
    lace = safe & (owner == LACES)
    web_depth = ndi.distance_transform_edt(owner == WEB)
    lace_depth = ndi.distance_transform_edt(owner == LACES)

    gold = photo[:, :, 0] - photo[:, :, 2]
    neutral = web & (web_depth >= 2.2) & (gold < 22)
    amber = lace & (lace_depth >= 2) & (gold > 31)
    web_distance, web_pixel = ndi.distance_transform_edt(~neutral, return_indices=True)
    lace_distance, lace_pixel = ndi.distance_transform_edt(~amber, return_indices=True)
    gold_on_lace = gold[tuple(lace_pixel)]
    gold_on_web = gold[tuple(web_pixel)]
    gold_range = gold_on_lace - gold_on_web

    # Chroma separates the gold cord from the black crown even where a bright
    # reflection makes the two equally light. Lightness on its own does not.
    coverage = np.clip((gold - gold_on_web) / np.maximum(gold_range, 1), 0, 1)
    # Keep the dark bevel within the lace. Match the fractional outer pixels
    # instead of turning every shadow on its face into exposed web.
    coverage[lace] = np.maximum(coverage[lace], .40 + .23 * lace_depth[lace])
    near = (web_distance <= 7) & (lace_distance <= 7) & (gold_range > 24)
    edge = near & ((web & (web_depth < 3.2)) | (lace & (lace_depth < 2)))
    cap = np.zeros_like(owner)
    cv.fillPoly(cap, [np.int32(CAP)], 1)
    # Near-neutral pixels from the cap were scattered between Web 1 and
    # Veters by the old dye threshold. Use the same hide under both labels.
    # Preserve the lighter bevel of the adjoining gold turn.
    cap_distance, cap_pixel = ndi.distance_transform_edt(~web, return_indices=True)
    exposed_cap = (cap > 0) & (web | lace) & (gold < 32) & (photo[:, :, 1] < 153) & (cap_distance <= 7)
    edge &= ~exposed_cap
    layer = np.zeros((*owner.shape, 3), np.uint8)
    layer[edge, 0] = np.rint(coverage[edge] * 255).clip(0, 255)
    for channel, indices in ((1, lace_pixel), (2, web_pixel)):
        dy, dx = indices[0][edge] - y[edge], indices[1][edge] - x[edge]
        layer[edge, channel] = ((8 + dy) << 4) + (8 + dx)
    # 255 is outside the seven-pixel sample circle. Mark the exposed cap and
    # store its own measured diffuse tone instead of stamping a nearby patch.
    measured = lightness(plate[:, :, :3])
    layer[exposed_cap, 0] = np.rint(155 + (measured[exposed_cap] - 33) * 1.15).clip(1, 255)
    layer[exposed_cap, 1] = 255
    dy = cap_pixel[0][exposed_cap] - y[exposed_cap]
    dx = cap_pixel[1][exposed_cap] - x[exposed_cap]
    layer[exposed_cap, 2] = ((8 + dy) << 4) + (8 + dx)
    return layer


def write(assets):
    def read(suffix):
        return np.asarray(Image.open(assets / (STEM + suffix)))

    layer = build(read(".webp"), read("-id.png")[:, :, 0], read("-thread.png"))
    Image.fromarray(layer).save(assets / (STEM + "-crown-laces.webp"), lossless=True, method=6)
