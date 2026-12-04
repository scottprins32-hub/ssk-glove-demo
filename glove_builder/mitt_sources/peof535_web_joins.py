"""Use the photographed red-dye boundary to finish the F-Cross leather joins."""

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

CROSS_WEB = 9
NEUTRAL_HIDES = (1, 2, 10, 12)
VIEWS = ("back", "palm", "thumb")


def build(side, plate, owners, thread):
    """Pack red coverage and the offsets to clean hide on either side."""
    opaque = plate[:, :, 3] == 255
    clear = opaque & (thread[:, :, 2] == 0)
    red = (owners == CROSS_WEB) & clear
    dark = np.isin(owners, NEUTRAL_HIDES) & clear
    red_range = ndi.distance_transform_edt(red)
    dark_range = ndi.distance_transform_edt(dark)
    # The donor is two pixels inside the leather. Use its shade, rather than
    # amplifying the blended RGB at the edge as if it were a single material.
    # Use red/green separation because the photographed neutral black panels
    # can have the same luminance as red leather in deep shadow.
    rgb = plate[:, :, :3].astype(np.float32)
    chroma = rgb[:, :, 0] - rgb[:, :, 1]
    signal = ndi.gaussian_filter(chroma, .54)
    dark_core = (dark_range > 1.8) & (signal < 20)
    red_core = (red_range > 1.8) & (signal > 26)
    red_dist, red_at = ndi.distance_transform_edt(~red_core, return_indices=True)
    dark_dist, dark_at = ndi.distance_transform_edt(~dark_core, return_indices=True)
    shot_red, shot_dark = signal[tuple(red_at)], signal[tuple(dark_at)]
    separation = shot_red - shot_dark
    # The cutout, cord fibres and sewing all have their own mattes. Limit the
    # blend to opaque adjacent hide and preserve the original trace geometry.
    near_thread = ndi.maximum_filter(thread[:, :, 2] != 0, size=3)
    nearby = (red | dark) & (red_dist <= 7) & (dark_dist <= 7)
    support = (np.maximum(red_range, dark_range) < 3.2) & (separation > 34)
    joins = nearby & support & ~near_thread
    y, x = np.indices(owners.shape)
    if side == "palm":
        # The lower roll occludes the red upright. Its reflected red edge
        # belongs to the roll, whose curved boundary already has a fitted
        # trace. The reflection must not put pale rear leather in front.
        lower_roll = (x >= 242) & (x <= 321) & (np.abs(y - (325 - .51 * (x - 245))) <= 8)
        joins &= ~lower_roll
    coverage = np.clip((signal - shot_dark) / np.maximum(separation, 1), 0, 1)
    layer = np.zeros((*owners.shape, 3), np.uint8)
    layer[joins, 0] = np.rint(coverage[joins] * 255)
    for channel, indices in ((1, red_at), (2, dark_at)):
        dy, dx = indices[0][joins]-y[joins], indices[1][joins]-x[joins]
        layer[joins, channel] = ((8 + dy) << 4) + (8 + dx)
    return layer


def write(side, assets):
    stem = f"peof535-cross-{side}"
    plate = np.asarray(Image.open(assets / (stem + ".webp")))
    fields = np.asarray(Image.open(assets / (stem + "-id.png")))
    thread = np.asarray(Image.open(assets / (stem + "-thread.png")))
    layer = build(side, plate, fields[:, :, 0], thread)
    Image.fromarray(layer).save(assets / (stem + "-web-joins.webp"), lossless=True, method=6)
