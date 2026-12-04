"""Photo-fitted heel lacing and folded pinky loops of both PEOF535 first mitts."""

import re

import cv2 as cv
import numpy as np
from peof535_pinky_guides import BINDING, HEEL_LACES, OPENING, RIBBONS, WELT
from scipy import ndimage as ndi
from zpro_cross import subcontours

LACE, BINDING_ID, LINING, PANEL, RED_PANEL, LOOP, WELT_ID = 3, 4, 5, 12, 13, 15, 16
ROUTES = {
    "cross": (
        [
            (135, 352),
            (193, 486),
            (266, 583),
            (290, 609),
            (313, 620),
            (347, 601),
            (370, 560),
        ],
        [
            (284, 617),
            (313, 646),
            (343, 663),
            (376, 675),
            (411, 677),
            (453, 677),
            (484, 673),
            (508, 663),
            (516, 648),
        ],
    ),
    "standard": (
        [
            (160, 374),
            (214, 476),
            (286, 561),
            (316, 599),
            (344, 635),
            (354, 645),
            (371, 642),
            (391, 633),
            (411, 617),
            (430, 595),
            (441, 561),
        ],
        [
            (316, 604),
            (345, 640),
            (372, 659),
            (397, 674),
            (420, 682),
            (446, 682),
            (469, 676),
            (499, 664),
            (527, 651),
            (549, 636),
        ],
    ),
}


def curve(spec, enlarged=False):
    tokens = re.findall(r"[MLQCZ]|-?\d+(?:\.\d+)?", spec)
    points = []
    while tokens:
        op = tokens.pop(0)
        if op == "Z":
            break
        count = {"M": 1, "L": 1, "Q": 2, "C": 3}[op]
        control = np.array(tokens[: 2 * count], float).reshape(-1, 2)
        del tokens[: 2 * count]
        if count == 1:
            points.append(control[0])
            continue
        start = points[-1]
        for t in np.linspace(0, 1, 25)[1:]:
            u = 1 - t
            points.append(
                u * u * start + 2 * u * t * control[0] + t * t * control[1]
                if count == 2
                else u**3 * start
                + 3 * u * u * t * control[0]
                + 3 * u * t * t * control[1]
                + t**3 * control[2]
            )
    points = np.array(points)
    return points / 3 + [280, 473] if enlarged else points


def fill(points, shape):
    contour = np.zeros(shape, np.uint8)
    cv.fillPoly(
        contour, [np.int32(np.rint(np.asarray(points, dtype=float) * 16))], 1, shift=4
    )
    return contour.astype(bool)


def path(line, width, shape):
    pts = np.int32([p.split(",") for p in line.split()])
    a = np.zeros(shape, np.uint8)
    cv.polylines(a, [pts], False, 1, width, lineType=cv.LINE_8)
    return a.astype(bool)


def fit(rgb, alpha, points, radius):
    seed = fill(points, alpha.shape)
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (2 * radius + 1,) * 2)
    band = cv.dilate(seed.astype(np.uint8), kernel) > 0
    core = cv.erode(seed.astype(np.uint8), kernel) > 0
    x, y, w, h = cv.boundingRect(band.astype(np.uint8))
    # GrabCut only refines the boundary. The photographed inner eye and the
    # edge of the extracted product stay in their original pixel coordinates.
    box = np.s_[
        max(0, y - 3) : min(y + h + 3, alpha.shape[0]),
        max(0, x - 3) : min(x + w + 3, alpha.shape[1]),
    ]
    state = np.full(band[box].shape, cv.GC_BGD, np.uint8)
    state[band[box]] = cv.GC_PR_BGD
    state[seed[box]] = cv.GC_PR_FGD
    state[core[box]] = cv.GC_FGD
    state[alpha[box] < 8] = cv.GC_BGD
    cv.setRNGSeed(535)
    cv.grabCut(rgb[box].copy(), state, None, None, None, 4, cv.GC_INIT_WITH_MASK)
    result = np.zeros_like(alpha, bool)
    result[box] = (state & 1) > 0
    return result & (alpha >= 8)


def normalized(values, sample):
    low, mid, high = np.percentile(values[sample], [10, 54, 92])
    return np.uint8(
        np.rint(
            np.clip(
                np.interp(
                    values,
                    [0, max(1, low), max(low + 1, mid), max(mid + 1, high), 255.1],
                    [52, 94, 129, 161, 195],
                ),
                38,
                211,
            )
        )
    )


def refit(kind, rgb, alpha, ids, tone):
    shape = ids.shape
    yy, xx = np.indices(shape)
    r, g, b = rgb.astype(float).transpose(2, 0, 1)
    lum = 0.27 * r + 0.55 * g + 0.18 * b
    present = alpha >= 8
    original = ids.copy()
    old_tone = tone.copy()
    colours = (r - b > 17) & (g - b > 8) & (g > 0.55 * r) & (r > 40)
    hardware = np.zeros(shape, bool)
    ribbons = [fit(rgb, alpha, curve(spec, True), 3) for _, spec in RIBBONS[kind]]
    heel_cords = [fit(rgb, alpha, curve(spec), 2) for _, spec in HEEL_LACES[kind]]
    for m in ribbons + heel_cords:
        hardware |= m
    work = (original == LOOP) | hardware
    # The long strip separating the two shells is the photographed right
    # boundary. Join the heel to its lower end, then trace back up the welt.
    panel_edge, heel_points = ROUTES[kind]
    welt_points = [tuple(map(int, p.split(","))) for p in WELT[kind].split()]
    red = fill(
        panel_edge + list(reversed(welt_points)) + [(485, 245), (120, 245)], shape
    )
    heel = np.array(heel_points)
    under_body = yy <= np.interp(xx, heel[:, 0], heel[:, 1])
    base = original.copy()
    # Keep visible shell pixels and their exact photographed lighting. Only
    # the material under a raised ribbon, or an erroneous former ribbon,
    # requires reconstruction. A rectangular region would cut across the hide.
    observed_red = (r > 1.35 * g) & (r > 1.20 * b)
    exposed_old = (original == LOOP) & ~hardware
    base[work] = np.where(red, RED_PANEL, PANEL)[work]
    base[exposed_old & observed_red] = RED_PANEL
    base[exposed_old & ~observed_red] = PANEL
    if kind == "standard":
        blue = (b > r * 1.14) & (b > g * 1.14)
        base[exposed_old & blue] = 10
    longitudinal = path(WELT[kind], 11, shape)
    lipline = (
        "275,618 287,617 306,611 322,602 339,592 348,582 360,571 372,558"
        if kind == "cross"
        else "335,635 349,643 356,645 367,642 384,635 399,626 414,615 431,595 442,558"
    )
    lip = path(lipline, 7, shape)
    bands = [path(s, 25 if i < 2 else 17, shape) for i, s in enumerate(BINDING[kind])]
    window = fill(curve(OPENING[kind]), shape)
    base[window & present] = LINING
    gold_colour = (
        colours if kind == "cross" else ((r > b + 8) & (g > b + 4) & (g > 0.66 * r))
    )
    sides = bands[0] | bands[1]
    near_heel = bands[2] & (xx > 300) & (yy > 610)
    # The silver lace winds around a pale yellow binding on the First Mitt.
    # On F-Cross these are both tan, so use the photographed return routes.
    if kind == "cross":
        base[exposed_old & gold_colour] = LACE
    base[(sides | near_heel) & gold_colour & present] = BINDING_ID
    base[(lip | longitudinal) & gold_colour & present] = WELT_ID
    if kind == "cross":
        wraps = [
            "280,597 294,599 302,593",
            "284,623 294,632 307,630 321,622",
            "428,605 440,610 447,617",
        ]
        for route in wraps:
            cord = path(route, 11, shape) & gold_colour & present
            base[cord] = LACE
    # Continue photographed hems behind the raised strips.
    base[hardware & path(BINDING[kind][2], 10, shape) & under_body] = BINDING_ID
    base[hardware & path(BINDING[kind][0], 11, shape) & under_body] = BINDING_ID
    base[hardware & (path(WELT[kind], 6, shape) | path(lipline, 4, shape)) & under_body] = (
        WELT_ID
    )
    base[hardware & ~under_body] = 0
    below = present & ~under_body
    if kind == "standard":
        tail = below & (xx > 475 + (yy - 665) * 0.52) & (yy > 655)
        # Below the heel the only visible product is the loop. Its outside
        # edge is supplied by the actual photograph's alpha, down to the crop.
        # Once the right edge leaves the heel its entire antialiased edge is
        # part of the broad ribbon, including dark background mixed by the lens.
        divide = np.interp(yy, [655, 665, 675, 685, 699], [485, 492, 497, 502, 509])
        ribbons[0][tail] = xx[tail] >= divide[tail]
        ribbons[1][tail] = ~ribbons[0][tail]
        base[tail] = 0
    else:
        tail = below & (xx > 345) & (xx < 415) & (yy > 656)
        # Separate the pale edge of the black loop from the tan cord by its
        # physical route. Both have similarly dark anti-aliased outside edges.
        right_edge = np.interp(
            yy, [656, 665, 675, 685, 695, 699], [363, 365, 368, 372, 376, 376]
        )
        left_edge = right_edge - 13
        front = tail & (xx >= left_edge) & (xx <= right_edge)
        curved_tip = path(
            "358,649 361,660 365,671 370,679 375,685 386,692 404,698", 1, shape
        )
        heel_hem = path("341,648 353,658 368,667 387,672 404,672 417,669", 1, shape)

        def distance_to(mask):
            return cv.distanceTransform((~mask).astype(np.uint8), cv.DIST_L2, 5)

        cord = tail & ~front & (distance_to(curved_tip) < distance_to(heel_hem))
        ribbons[0][tail] = front[tail]
        heel_cords[0][tail] = cord[tail]
        base[tail] = BINDING_ID
        base[front | cord] = 0
    # Fit the hidden substrate's illumination only from the same material.
    seat_tone = old_tone.copy()
    clean = (
        ~cv.dilate(hardware.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    ) & present
    for role in [LACE, BINDING_ID, LINING, PANEL, RED_PANEL, WELT_ID]:
        exposed = (base == role) & clean & (original == role)
        if not exposed.any():
            continue
        weights = exposed.astype(np.float32)
        broad = cv.GaussianBlur(weights, (0, 0), 8)
        average = cv.GaussianBlur(weights * old_tone, (0, 0), 8) / np.maximum(
            0.00001, broad
        )
        pick = ndi.distance_transform_edt(
            broad < 0.04, return_distances=False, return_indices=True
        )
        changed = (base == role) & ((base != original) | hardware)
        seat_tone[changed] = np.uint8(
            np.rint(np.where(broad >= 0.04, average, average[tuple(pick)])[changed])
        )
    ids[:] = base
    tone[:] = seat_tone
    pieces = np.zeros(shape, np.uint8)
    stack = np.zeros((*shape, 3), np.uint8)
    labels = {}

    def lay(piece, role, title, mask, shade):
        below = mask & (pieces != 0)
        stack[:, :, 0][below] = pieces[below]
        stack[:, :, 1][below] = tone[below]
        pieces[mask] = piece
        ids[mask] = role
        tone[mask] = shade[mask]
        labels[piece] = (role, title)

    for i, ((name, _), mask) in enumerate(zip(HEEL_LACES[kind], heel_cords), 1):
        lay(i, LACE, name, mask, normalized(lum, mask & (alpha > 200)))
    # Draw the lower limb before the broad upper one. A crossing keeps both
    # identities for independent edits in the tracer.
    for index in (1, 0):
        name = RIBBONS[kind][index][0]
        mask = ribbons[index]
        radius = cv.distanceTransform(mask.astype(np.uint8), cv.DIST_L2, 5)
        # Keep the raw edge, coarse grain and turned-over dark skin. Both very
        # dark and very light factory dyes should still take a customer colour.
        if kind == "cross":
            grain = np.clip((lum - 18) / 221, 0, 1)
            field = (
                92
                + 28 * np.minimum(radius / 4, 1)
                + 22 * np.sqrt(grain)
                + 111 * grain**1.5
            )
        else:
            field = 75 + 25 * np.minimum(radius / 3, 1) + 64 * np.power(lum / 255, 0.8)
        shade = np.uint8(np.rint(np.clip(field, 48, 251)))
        lay(129 + index, LOOP, name, mask, shade)
    ids[~present] = 0
    # Coverage extends only inside the product matte; exterior pixels keep
    # the antialiasing already recorded by the camera cutout.
    edge = np.zeros((*shape, 3), np.uint8)
    backing = np.zeros_like(edge)
    backing[:, :, 0] = pieces
    backing[:, :, 1] = base
    backing[:, :, 2] = seat_tone
    for piece, (role, _) in labels.items():
        visible = pieces == piece
        if not visible.any():
            continue
        cover = cv.GaussianBlur(visible.astype(np.float32), (3, 3), 0.55)
        guard = (cover > 0) & present & ((pieces == 0) | visible)
        pick = ndi.distance_transform_edt(
            ~visible, return_indices=True, return_distances=False
        )
        edge[:, :, 0][guard] = role
        edge[:, :, 1][guard] = np.uint8(np.rint(255 * cover[guard]))
        edge[:, :, 2][guard] = tone[tuple(pick)][guard]
        backing[:, :, 0][guard] = piece
    backing[backing[:, :, 0] == 0] = 0
    rows = []
    for piece, (role, name) in sorted(labels.items()):
        for i, points in enumerate(subcontours(pieces == piece)):
            pts = (np.array(points) + 24).tolist()
            rows.append(
                {
                    "cat": "pinky_loop" if role == LOOP else "laces",
                    "name": name if i == 0 else f"{name} · {i + 1}",
                    "pts": pts,
                    "piece": piece,
                }
            )
    return pieces, backing, stack, edge, rows
