"""Fujispo PEOF535 F-Cross, photo 4. All guides use unpadded source pixels."""

import cv2 as cv
import numpy as np
from peof535_crossback_web import false_crown_lace
from peof535_cross_thumb_rim import binding_mask
from peof535_pinky import curve, fill
from peof535_web_finish import guide_mask
from scipy import ndimage as ndi

# The folded black crown terminates against the wrapped inside rim. The
# red upright passes in front of its rear flap. Both red bands are Web 2.
CROWN = (
    "M 238 78 Q 235 62 250 53 L 280 34 Q 300 18 317 15 "
    "C 365 3 435 70 477 106 Q 508 132 536 157 Q 535 169 516 179 "
    "Q 476 201 450 227 C 411 182 357 140 300 102 Q 265 83 238 78 Z"
)
UPRIGHT = (
    "M 146 341 C 146 304 152 269 174 233 C 201 183 240 147 275 111 "
    "L 317 74 Q 324 67 334 80 L 387 126 Q 393 131 385 137 "
    "C 344 167 291 221 257 255 C 229 283 216 320 209 349 L 195 379 "
    "Q 192 386 183 378 Q 162 363 146 341 Z"
)
RAIL = (
    "M 165 168 Q 173 132 190 101 Q 194 93 201 98 "
    "C 261 137 339 200 402 264 Q 405 269 399 275 L 341 323 "
    "Q 338 326 331 320 C 277 277 217 217 168 175 Z"
)
# Upper and lower edges of the black leather facing of the mitt. The pocket
# is visible between its inner edge and the web strips.
FRAME = (
    "M 145 219 Q 148 201 161 209 C 165 236 183 285 193 322 "
    "Q 196 350 217 361 C 265 385 310 363 345 341 "
    "C 376 320 404 282 436 249 C 477 204 515 174 545 162 "
    "Q 586 155 603 188 Q 612 207 593 231 "
    "C 569 269 520 303 480 338 C 449 371 437 400 399 428 "
    "C 361 452 304 464 259 461 C 202 459 170 432 154 396 "
    "C 137 354 135 255 145 219 Z"
)
# The working field stops on the lower edge of the leather facing. A short
# search either side of that line distinguishes red thumb and black wrist.
ENVELOPE = (
    "M 122 0 L 585 0 L 586 157 Q 623 166 606 215 "
    "C 578 266 530 300 484 339 C 453 373 434 405 400 429 "
    "C 355 459 293 468 252 461 C 192 460 160 425 145 393 "
    "Q 136 355 138 318 L 120 284 Z"
)

# Only dye inside these photographed lace corridors can become lace. Solid
# cords are wider than an individual stitch, including at the crossings.
LACES = [
    (18, "146,309 144,260 146,217 155,176 169,134 193,100 217,78 243,57"),
    (12, "149,214 161,205 177,202"),
    (14, "151,187 165,181 178,175"),
    (13, "164,151 177,137 187,122"),
    (13, "183,116 201,93 219,87 238,96"),
    (12, "204,89 222,96 233,101"),
    (13, "221,83 231,71 240,65"),
    (
        21,
        "309,26 328,25 348,34 367,45 384,57 402,70 425,87 443,101 467,121 490,142 502,150",
    ),
    (14, "316,26 309,32"),
    (14, "335,23 326,38"),
    (14, "352,29 342,44"),
    (15, "371,38 360,56"),
    (15, "389,50 374,66"),
    (16, "409,63 390,82"),
    (16, "429,78 412,97"),
    (16, "448,92 429,114"),
    (16, "473,108 449,133"),
    (15, "499,130 482,153 477,161"),
    (10, "257,36 291,65 323,98 364,141 399,176 421,201 445,235"),
    (13, "328,86 333,101 327,120 324,132"),
    (9, "350,159 362,178"),
    (9, "379,210 381,228"),
    (9, "299,298 291,318"),
    (12, "258,158 260,175 258,196 255,221"),
    (14, "228,194 251,186 285,184"),
    (12, "172,278 170,300 178,327 188,341"),
    (12, "157,319 177,310 196,304"),
    (
        12,
        "205,367 231,372 263,373 304,366 338,354 365,331 394,302 428,262 458,229 498,194 528,175",
    ),
    (15, "241,356 231,368 227,388"),
    (15, "279,355 274,375 269,392"),
    (15, "314,348 314,364 314,386"),
    (14, "347,327 346,344 355,364"),
    (14, "369,302 379,313 386,327"),
    (15, "404,270 411,286 419,292"),
    (14, "442,231 447,243 453,256"),
    (12, "482,197 488,210 491,224"),
    (13, "530,169 531,183 530,199"),
    (14, "527,168 550,178 567,197 585,175"),
    (11, "543,170 564,172 585,181 603,197"),
    (10, "458,290 481,298 509,305"),
    (14, "469,296 470,323 475,344"),
    (14, "385,377 405,377 436,388"),
    (14, "384,377 390,394 399,427"),
]
# Belt-shaped search areas group the individual observed dashes. No sewing
# pattern is synthesised on missing pixels or on top of a passing lace.
SEAMS = {
    2: [
        (
            10,
            "277,37 291,42 311,56 337,76 365,99 395,123 424,146 453,165 482,181 484,191 470,191 447,177 411,153 382,131",
        )
    ],
    9: [
        (9, "188,148 197,153 208,159 223,170 226,174"),
        (9, "188,151 190,132 198,134 218,146 235,159"),
        (14, "344,104 319,132 289,158 262,184 229,216 202,248 181,280 177,308 177,335"),
        (13, "282,216 305,232 330,250 352,268 361,277 346,294 320,274 290,247 268,230"),
        (7, "154,321 159,333 170,343"),
    ],
    1: [(6, "209,329 229,340 257,351 298,363")],
    10: [
        (
            8,
            "144,259 144,307 144,341 151,375 167,405 189,427 216,442 246,449 273,451 310,447 349,439 382,424 411,401 435,371 462,342 494,313 533,283 560,258 582,233 593,208 598,195",
        )
    ],
}


def fitted_red(seed, rgb, present):
    r, g, b = rgb.transpose(2, 0, 1)
    red = (r - g > 25) & (r - b > 22) & (r - g > 1.24 * (g - b))
    outer = cv.dilate(seed.astype(np.uint8), np.ones((15, 15), np.uint8)).astype(bool)
    inner = cv.erode(seed.astype(np.uint8), np.ones((15, 15), np.uint8)).astype(bool)
    red = cv.morphologyEx(
        red.astype(np.uint8), cv.MORPH_CLOSE, np.ones((3, 3), np.uint8)
    ).astype(bool)
    return (inner | (outer & red)) & present


def colour_transfer(luma, midpoint):
    ratio = (luma + 10) / (midpoint + 10)
    return np.uint8(
        np.rint(
            np.clip(
                np.where(
                    ratio < 1, 128 * ratio**0.82, 128 + 74 * np.log(ratio.clip(1))
                ),
                20,
                244,
            )
        )
    )


def refit(photo, alpha, ids, tone):
    rgb = photo.astype(np.float32)
    r, g, b = rgb.transpose(2, 0, 1)
    lum = rgb @ np.float32([0.27, 0.55, 0.18])
    shape = ids.shape
    mask = lambda spec: fill(curve(spec), shape)
    present = alpha >= 8
    crown = mask(CROWN) & present
    cross = fitted_red(mask(UPRIGHT), rgb, present) | fitted_red(
        mask(RAIL), rgb, present
    )
    frame = mask(FRAME) & present
    region = (mask(ENVELOPE) | crown | cross | frame) & present
    # Snap the red/black factory seam to its observed dye transition. Do
    # this only at the outside of the facing, where it meets the thumb panel.
    border = cv.morphologyEx(
        frame.astype(np.uint8), cv.MORPH_GRADIENT, np.ones((23, 23), np.uint8)
    ).astype(bool)
    y, x = np.indices(shape)
    seam_side = (y > 355) | ((x > 433) & (y > 245)) | ((x > 550) & (y > 192))
    red_thumb = border & seam_side & (r - g > 24) & (r - b > 18) & (g - b < 25) & ~cross
    frame &= ~red_thumb
    region &= ~red_thumb
    # Only the recess inside this rim belongs to the palm. A broad work
    # rectangle must never turn the black wrist below the facing into palm.
    pocket = mask(
        "M 138 210 Q 154 112 238 61 L 293 39 L 520 156 L 540 168 "
        "Q 479 198 436 249 C 400 289 373 326 339 349 "
        "Q 263 396 198 359 Q 157 318 138 254 Z"
    )
    region &= pocket | frame | cross | crown
    owners = np.full(shape, 1, np.uint8)
    owners[frame] = 10
    owners[crown] = 2
    owners[cross] = 9
    # Behind the curved strip the lower black palm fold follows the arc of
    # the pocket. The registered alpha and the original source JPEG stay fixed.
    cord_search = np.zeros(shape, bool)
    for radius, path in LACES:
        cord_search |= guide_mask(path, radius, shape)
    warm = (r - b > 17) & (g - b > 8) & (g > 0.43 * r) & (g > 27)
    # Select whole photographed straps touched by the guides. Restricting
    # every pixel to the guide itself cuts the wide folds off diagonally.
    candidate = warm & present
    kern = cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))
    core = cv.morphologyEx(candidate.astype(np.uint8), cv.MORPH_OPEN, kern)
    count, labels = cv.connectedComponents(core)
    hits = np.bincount(labels[cord_search & (core != 0)], minlength=count)
    reached = hits[labels] >= 5
    reached &= core != 0
    dist = ndi.distance_transform_edt(~reached)
    cords = (
        (dist <= 2.45)
        & present
        & (warm | ((dist <= 1.55) & (lum > 125) & (b > r * 0.73)))
    )
    # Pale red highlights have a yellow JPEG fringe beside the turned tabs.
    # Their red/green contrast still follows the red leather, even in sunlight.
    red_face = cross & (r - g > 58) & (g - b < 0.28 * (r - b))
    cords &= ~red_face
    # Include the sunlit free lace above the right-hand knot and the left
    # rim returns, both of which leave and re-enter the web field.
    region |= cords & (
        guide_mask("585,115 593,141 600,161 610,193 622,228 620,269", 13, shape)
        | guide_mask("145,313 144,260 146,223 157,174 178,124 204,95 239,66", 17, shape)
    )
    # The tucked lace over the crown burns almost white at the apex. Trace
    # its actual light face through that gap in the colour key.
    loop = guide_mask(
        "528,169 541,168 552,169 560,170 569,173 579,179 585,185", 7, shape
    )
    free = guide_mask("586,116 593,137 599,159 607,184 614,215 622,245", 6, shape)
    lit = (loop | free) & present & (lum > 110) & (g >= b - 5) & (r >= b - 8)
    cords |= lit
    near_cord = ndi.distance_transform_edt(~cords)
    cords |= present & (alpha < 246) & (near_cord <= 3.25) & cord_search
    region |= cords & (loop | free)
    # Contact at the outside frame continues onto the red shell. Protect the
    # photographed fastening there while refitting the neighbouring hide.
    cords |= (ids == 3) & ~region
    clasp_stitches=false_crown_lace(photo,alpha,cords,crown)&(owners==2)&region
    cords &= ~clasp_stitches
    thread = np.zeros((*shape, 3), np.uint8)
    supported = np.zeros(shape, bool)
    coverage = np.zeros(shape, np.float32)
    # The thread is yellow on red and on black. Compare each fibre with the
    # leather immediately beside it, using a local morphological background.
    ker = cv.getStructuringElement(cv.MORPH_ELLIPSE, (7, 7))
    warmth = g - b
    baseline = cv.morphologyEx(warmth, cv.MORPH_OPEN, ker)
    relief = warmth - baseline
    exposure = cv.morphologyEx(g, cv.MORPH_OPEN, ker)
    for role, rows in SEAMS.items():
        area = np.zeros(shape, bool)
        for radius, path in rows:
            area |= guide_mask(path, radius, shape)
        area &= (owners == role) & region & ~cords & (alpha > 160)
        # A JPEG spreads yellow chroma well past the bright fibre. Estimate
        # coverage from its green-channel exposure above nearby clean leather.
        # This leaves the dark needle holes and the gaps between stitches intact.
        candidates = area & (relief > 2) & (g - exposure > 3)
        nearby = area & ~candidates
        if not nearby.any():
            continue
        nearest = ndi.distance_transform_edt(
            ~nearby, return_indices=True, return_distances=False
        )
        floor = cv.GaussianBlur(g[tuple(nearest)], (0, 0), 1.2)
        gain = (g - floor - 5) / np.maximum(62, 202 - floor)
        local = np.clip(gain, 0, 1) * np.clip((relief - 1) / 18, 0, 1)
        keep = candidates & (local > 0.035)
        supported |= keep
        coverage[keep] = local[keep]
    supported |= clasp_stitches
    coverage[clasp_stitches] = np.maximum(coverage[clasp_stitches],
                                         np.clip((warmth[clasp_stitches]-9)/82,.13,.91))
    # Sample actual diffuse leather. The small areas of recessed black palm
    # share the exposure of the neighbouring black hide, including on white dye.
    clean = region & ~cords & ~supported & (alpha > 230)
    mids = {
        role: max(16, float(np.percentile(lum[clean & (owners == role)], 52)))
        for role in (2, 9, 10)
    }
    mids[1] = max(mids[2], mids[10])
    binding = binding_mask(rgb, cords) & region
    # Keep the original photographic exposure for the actual laces when a
    # small, dark seam fragment changes ownership. It must not lift every tie.
    sample_lace = (cords | clasp_stitches) & ~binding & region & (alpha > 230)
    mids[3] = max(20, float(np.median(lum[sample_lace])))
    ids[region] = owners[region]
    for role in (1, 2, 9, 10):
        mid = mids[role]
        area = region & (owners == role)
        tone[area] = colour_transfer(lum, mid)[area]
        exposed = clean & (owners == role)
        nearest = ndi.distance_transform_edt(
            ~exposed, return_distances=False, return_indices=True
        )
        seat = cv.GaussianBlur(lum[tuple(nearest)], (0, 0), 1.1)
        where = supported & area
        thread[where, 0] = role
        thread[where, 1] = colour_transfer(seat, mid)[where]
    ids[cords & region] = 3
    tone[cords & region] = colour_transfer(lum, mids[3])[cords & region]
    ids[binding] = 4
    binding_mid = float(np.median(lum[binding & (alpha > 230)]))
    tone[binding] = colour_transfer(lum, binding_mid)[binding]
    thread[supported, 2] = np.rint(coverage[supported] * 255)
    tone[supported] = thread[supported, 1]
    core_thread = supported & (coverage >= 0.48)
    ids[core_thread] = 6
    thread_light = np.clip(
        128 * ((lum + 18) / (np.maximum(exposure + 85, 75))) ** 0.4, 88, 164
    )
    tone[core_thread] = np.rint(thread_light[core_thread])
    return thread,clasp_stitches
