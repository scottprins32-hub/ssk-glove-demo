"""Fujispo SMS and Sasaki web material separation in original photograph pixels."""

import cv2 as cv
import numpy as np
from scipy import ndimage as ndi

# Midlines only delimit the search for the pale or red dye. The original dye,
# exposure and local edge contrast determine the final edge of each strap.
CORDS = {
    ("sms", "exterior"): [],  # Crown and outside ties belong to the native body.
    ("sms", "palm"): [
        (9, [(116, 219), (131, 223), (144, 237), (151, 257)]),
        (9, [(158, 291), (170, 305), (183, 328)]),
        (10, [(186, 302), (196, 314), (207, 335)]),
        (8, [(188, 337), (201, 351), (214, 380)]),
        (8, [(213, 388), (230, 407)]),
        (8, [(224, 379), (238, 404)]),
    ],
    ("sasaki-1", "exterior"): [
        (10, [(300, 71), (310, 67)]),
        (11, [(339, 87), (345, 99), (344, 115)]),
        (9, [(339, 141), (335, 157)]),
        (10, [(326, 177), (315, 188), (294, 201)]),
        (10, [(454, 227), (471, 221), (486, 213), (499, 212), (514, 214)]),
        (10, [(412, 291), (417, 273), (427, 251), (440, 237)]),
        (10, [(161, 272), (192, 241), (203, 238), (218, 238)]),
        (
            10,
            [
                (211, 216),
                (240, 249),
                (265, 283),
                (293, 316),
                (328, 346),
                (360, 373),
                (403, 408),
            ],
        ),
        (10, [(257, 232), (273, 266), (282, 285)]),
        (9, [(286, 249), (309, 245), (341, 242)]),
        (10, [(247, 276), (277, 279), (307, 277)]),
        (10, [(355, 259), (362, 289), (370, 315)]),
        (
            12,
            [
                (291, 316),
                (305, 310),
                (318, 316),
                (329, 323),
                (338, 316),
                (343, 321),
                (354, 336),
                (368, 350),
            ],
        ),
        (11, [(329, 318), (353, 323), (378, 325), (401, 336)]),
        (10, [(340, 296), (346, 312), (355, 320)]),
        (
            8,
            [
                (168, 357),
                (196, 373),
                (225, 398),
                (245, 405),
                (259, 401),
                (280, 414),
                (325, 436),
                (365, 453),
            ],
        ),
        (7, [(204, 353), (216, 366), (233, 376)]),
        (7, [(235, 383), (236, 396), (244, 405), (258, 404), (269, 397)]),
    ],
}
# Sasaki II: three short ties disappear into real punched holes on the palm.
PALM_TIES = [
    [
        (151, 213),
        (155, 207),
        (165, 200),
        (178, 189),
        (181, 187),
        (184, 191),
        (181, 196),
        (169, 207),
        (158, 217),
        (154, 219),
        (151, 217),
    ],
    [
        (206, 167),
        (210, 164),
        (224, 155),
        (240, 146),
        (244, 147),
        (242, 153),
        (238, 157),
        (218, 169),
        (212, 172),
        (208, 172),
    ],
    [
        (230, 320),
        (236, 316),
        (247, 308),
        (255, 302),
        (258, 301),
        (260, 304),
        (256, 310),
        (244, 321),
        (234, 328),
        (231, 328),
    ],
]

# Paired rows sewn into the green Sasaki palm. Keep the whitening on the
# edge of a keeper or punched tie hole out of the Sewing Thread selection.
SASAKI_PALM_SEAMS = [
    (
        6,
        [
            (116, 188),
            (123, 168),
            (137, 149),
            (156, 130),
            (181, 110),
            (206, 94),
            (237, 80),
            (257, 73),
        ],
    ),
    (6, [(125, 188), (134, 166), (151, 148), (168, 132), (185, 119), (201, 109)]),
    (
        6,
        [
            (135, 189),
            (141, 176),
            (150, 161),
            (157, 154),
            (173, 141),
            (184, 134),
            (194, 125),
            (203, 118),
        ],
    ),
    (5, [(204, 106), (205, 132), (209, 165), (212, 196), (217, 225), (218, 238)]),
    (5, [(239, 203), (238, 175), (237, 145), (241, 126), (251, 120), (265, 118)]),
    (5, [(214, 212), (225, 208), (239, 200)]),
    (
        5,
        [
            (178, 297),
            (183, 284),
            (200, 262),
            (223, 239),
            (249, 214),
            (267, 200),
            (280, 189),
        ],
    ),
    (4, [(190, 297), (210, 267), (233, 243), (255, 220), (277, 204), (284, 200)]),
    (4, [(170, 296), (164, 276), (159, 261)]),
    (5, [(202, 348), (216, 332), (238, 312), (259, 295), (285, 279), (298, 274)]),
    (5, [(240, 367), (238, 348), (238, 331), (244, 316), (254, 315), (260, 327)]),
    (5, [(271, 300), (278, 308), (282, 321)]),
]


def clamp(x):
    return np.clip(x, 0, 1)


def stroke_field(shape, routes):
    mask = np.zeros(shape, np.uint8)
    for radius, points in routes:
        cv.polylines(mask, [np.int32(points)], False, 255, radius * 2 + 1, cv.LINE_AA)
    return mask.astype(np.float32) / 255


def polygon_field(shape, polygons):
    mask = np.zeros(shape, np.uint8)
    for polygon in polygons:
        cv.fillPoly(mask, [np.int32(polygon)], 255, lineType=cv.LINE_AA)
    return mask.astype(np.float32) / 255


def substance(web, face, trace, im, valid):
    r, g, b = im.transpose(2, 0, 1)
    if web == "sms":
        # Red in this blue specimen denotes both straps and sewing; the broad
        # red folds are red all the way through, whilst sewing is a thin fibre.
        red = clamp((r - g + 13) / 55) * clamp((r - 0.7 * b + 30) / 62)
        scope = stroke_field(g.shape, CORDS[web, face])
        thick = cv.morphologyEx(
            red, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))
        )
        lace = red * scope * clamp(cv.dilate(thick, np.ones((3, 3), np.uint8)) * 2.5)
        thread = red * (1 - clamp(lace * 2))
        if face == "palm":
            # The blue pocket shades the red thread dark violet. Measure the
            # local change in hue; leave actual dark needle holes in the hide.
            ker = cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
            hue = r - g
            affinity = hue - cv.morphologyEx(hue, cv.MORPH_OPEN, ker)
            depth = cv.morphologyEx(g, cv.MORPH_CLOSE, ker) - g
            interior = clamp(
                (cv.distanceTransform(valid.astype(np.uint8), cv.DIST_L2, 5) - 1) / 4
            )
            textile = (
                clamp((affinity - 6) / 28)
                * clamp((r - 5) / 26)
                * clamp((depth + 2) / 20)
            )
            thread = np.maximum(thread, textile * interior) * (1 - clamp(lace * 2))
        value = 0.54 * g + 0.34 * b + 0.12 * r
    elif web == "sasaki-1":
        # The mint leather stays green under highlights. The grey lace is much
        # less chromatic, even on its dark cut edge. The fine thread sits along
        # the hide rather than being part of those wide straps.
        neutral = clamp((r / (g + 1) - 0.71) / 0.19) * clamp(
            (b / (g + 1) - 0.89) / 0.11
        )
        if face == "exterior":
            guide = stroke_field(g.shape, CORDS[web, face])
            core = cv.morphologyEx(
                neutral,
                cv.MORPH_OPEN,
                cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5)),
            )
            lace = neutral * guide * clamp(cv.GaussianBlur(core, (0, 0), 1.25) * 2.5)
        else:
            guide = polygon_field(g.shape, trace["laces"])
            inner = cv.erode(guide, np.ones((3, 3), np.uint8))
            lace = np.maximum(
                inner, cv.dilate(guide, np.ones((5, 5), np.uint8)) * neutral
            )
        light = (r + g + b) / 3
        background = cv.morphologyEx(
            light, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
        )
        thread = (
            clamp((light - background - 3) / 43)
            * clamp((r / (g + 1) - 0.64) / 0.15)
            * (1 - clamp(lace * 2))
        )
        if face == "palm":
            thread *= stroke_field(g.shape, SASAKI_PALM_SEAMS)
        value = g
    else:
        # Blue thread has a measurable excess of blue relative to the ivory
        # leather immediately alongside it, even in a dim pocket.
        value = 0.7 * r + 0.3 * g
        blue = b - (0.48 * r + 0.52 * g)
        background = cv.morphologyEx(
            blue, cv.MORPH_OPEN, cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
        )
        thread = clamp((blue - background - 2) / 24) * clamp((blue + 14) / 26)
        outlines = trace["laces"] if face == "exterior" else PALM_TIES
        guide = polygon_field(g.shape, outlines)
        if face == "exterior":
            # Broad pale fastenings have their own linear edge and bevel.
            lace = cv.GaussianBlur(guide, (0, 0), 0.55) * clamp((value - 102) / 103)
        else:
            # The face is paler/less yellow than the stamped catching leather.
            inner = cv.erode(guide, np.ones((3, 3), np.uint8))
            zone = cv.dilate(guide, np.ones((5, 5), np.uint8))
            pale = clamp((b / (r + 1) - 0.78) / 0.12) * clamp((value - 95) / 73)
            lace = np.maximum(inner * clamp((value - 72) / 85), zone * pale)
        # A blue-blue colour contrast belongs to the stitched border. Neutral
        # shadows on the exposed free lace and its cut edge are still leather.
        if face == "exterior":
            protected = cv.erode(guide, np.ones((3, 3), np.uint8))
            thread *= 1 - protected
        lace *= 1 - thread
    return value, clamp(lace) * valid, np.minimum(1 - lace, clamp(thread)) * valid


def image_layers(web, face, trace, im, valid):
    value, lace, thread = substance(web, face, trace, im, valid)
    clean = valid & (lace < 0.15) & (thread < 0.15)
    center = np.median(value[clean])
    # Hide has a cut edge and relief of its own. Loops and seams should not
    # leave their donor brightness baked into the replacement colour beneath.
    ix = ndi.distance_transform_edt(~clean, return_distances=False, return_indices=True)
    hide = np.where(clean, value, value[tuple(ix)])
    den = cv.GaussianBlur(clean.astype("float32"), (0, 0), 23)
    illum = cv.GaussianBlur(value * clean, (0, 0), 23) / np.maximum(0.001, den)
    illum = np.where(den > 0.035, illum, center)
    micro = (hide + 12) / (illum + 12) - 1
    broad = (illum + 12) / (center + 12) - 1
    relief = np.clip(0.93 * micro + 0.62 * broad, -0.70, 0.31)
    light = np.mean(im, axis=2)
    if np.any((lace > 0.65) & valid):
        lc = np.median(light[(lace > 0.65) & valid])
    else:
        lc = center
    lace_light = np.clip(197 + 1.12 * (light - lc), 62, 246)
    # Dark thread in the source is blue or red dye. Its luminance must be
    # normalized separately before changing that dye to white.
    if np.any((thread > 0.6) & valid):
        tc = np.median(light[(thread > 0.6) & valid])
    else:
        tc = center
    thread_light = np.clip(185 + 0.66 * (light - tc), 116, 229)
    return (
        np.float32(1 + relief),
        np.float32(lace),
        np.float32(thread),
        np.float32(lace_light),
        np.float32(thread_light),
    )
