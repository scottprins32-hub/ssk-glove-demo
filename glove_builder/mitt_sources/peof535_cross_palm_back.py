"""Photo-space traces of the F-Cross pocket returns, crown and dorsal wrist."""

import cv2 as cv
import numpy as np
from peof535_crossback_web import dorsal_thread, refit_web

POCKET_POINTS = [
    (422, 152),
    (481, 179),
    (420, 197),
    (463, 214),
    (545, 228),
    (503, 236),
    (554, 291),
    (601, 310),
    (567, 343),
    (612, 396),
    (552, 425),
    (385, 322),
    (364, 347),
    (300, 391),
    (342, 382),
    (345, 521),
    (347, 555),
    (404, 550),
    (365, 589),
    (409, 602),
    (483, 625),
]


def stroke(shape, points, width):
    out = np.zeros(shape, np.uint8)
    cv.polylines(out, [np.int32(points)], False, 1, width)
    return out.astype(bool)


def dorsal_wrist(rgb, owners, xx, yy):
    # The two welts bound one black wrist panel. JPEG colour in its darkest
    # folds previously broke this continuous panel into tiny red islands.
    left = [
        (293, 301),
        (322, 279),
        (351, 251),
        (377, 230),
        (401, 215),
        (427, 203),
        (450, 194),
        (473, 186),
        (495, 181),
        (520, 178),
        (542, 178),
        (561, 181),
        (579, 185),
        (604, 193),
        (623, 199),
        (649, 216),
        (678, 234),
        (693, 242),
    ]
    right = [
        (454, 513),
        (469, 503),
        (493, 490),
        (512, 475),
        (533, 463),
        (551, 454),
        (573, 443),
        (600, 433),
        (628, 425),
        (655, 416),
        (691, 404),
    ]
    a = np.interp(yy, *np.transpose(left))
    b = np.interp(yy, *np.transpose(right))
    red = rgb[:, :, 0].astype(float) - rgb[:, :, 1]
    # Inside a narrow boundary band use the actual photographed dye transition.
    # Limit its reach so compressed warm specks on the black face cannot win.
    edge = cv.GaussianBlur(red, (0, 0), 1.5)
    outside_left = (xx < a - 2) | ((xx < a + 2) & (edge > 24))
    outside_right = (xx > b + 2) | ((xx > b - 2) & (edge > 24))
    leather = np.isin(owners, [11, 12, 13])
    west = (xx < 365) & (yy >= left[0][0]) & leather
    owners[west] = np.where(outside_left[west], 13, 12)
    east = (xx >= 365) & (yy >= right[0][0]) & leather
    owners[east] = np.where(outside_right[east], 11, 12)


def palm(rgb, alpha, owners, xx, yy):
    # Paths in the registered 748px plate. Retain the original alpha at the
    # outside edge and in each real web aperture.
    crown = [
        (127, 199),
        (136, 168),
        (175, 122),
        (227, 83),
        (286, 57),
        (345, 49),
        (356, 63),
        (349, 95),
        (349, 126),
        (328, 131),
        (306, 139),
        (286, 149),
        (266, 164),
        (246, 183),
        (227, 206),
        (209, 228),
        (193, 244),
        (181, 254),
        (167, 234),
        (148, 214),
    ]
    rail = [
        (213, 347),
        (236, 335),
        (253, 325),
        (281, 310),
        (309, 292),
        (338, 274),
        (359, 262),
        (375, 253),
        (383, 281),
        (382, 297),
        (354, 310),
        (333, 321),
        (310, 337),
        (286, 352),
        (267, 365),
        (256, 378),
        (247, 388),
        (234, 374),
    ]
    broad = np.zeros(owners.shape, np.uint8)
    cv.fillPoly(broad, [np.int32(crown)], 2)
    # The lower F-Cross rail is the continuation of the catching surface.
    cv.fillPoly(broad, [np.int32(rail)], 1)
    skin = (broad != 0) & np.isin(owners, [1, 2, 9]) & (alpha > 0)
    owners[skin] = broad[skin]
    # There are four parallel rows on the top band and a pair along the
    # lower rail. Follow the measured outer and inner rows of the photo,
    # including the rise out of the hairpin and the naturally dark last dashes.
    upper = [
        (161, 212),
        (168, 193),
        (177, 176),
        (193, 172),
        (210, 155),
        (217, 147),
        (233, 132),
        (250, 118),
        (265, 108),
        (280, 99),
        (299, 90),
        (326, 85),
    ]
    lower = [
        (171, 231),
        (177, 224),
        (193, 213),
        (210, 187),
        (217, 180),
        (233, 162),
        (250, 145),
        (265, 131),
        (280, 122),
        (300, 112),
        (327, 105),
    ]
    between = (
        (xx >= 159)
        & (xx <= 331)
        & (yy >= np.interp(xx, *np.transpose(upper)) - 7)
        & (yy <= np.interp(xx, *np.transpose(lower)) + 5)
    )
    bottom = [
        (251, 383),
        (260, 375),
        (284, 353),
        (305, 341),
        (330, 321),
        (355, 302),
        (373, 291),
    ]
    lane = between | stroke(owners.shape, bottom, 14)
    grey = rgb.astype(float)
    r, g, b = grey.transpose(2, 0, 1)
    pale = (r - b > 10) & (g - b > 8) & (r > 40)
    amber = (r - b > 10) & (g - b > 3) & (g - b > 0.20 * (r - b)) & (r > 20)
    cap = [
        (127, 192),
        (137, 181),
        (145, 180),
        (154, 189),
        (161, 193),
        (169, 187),
        (177, 175),
        (185, 168),
        (193, 158),
        (201, 148),
        (209, 140),
        (217, 133),
        (225, 129),
        (233, 118),
        (241, 114),
        (249, 110),
        (257, 104),
        (265, 102),
        (273, 96),
        (281, 95),
        (292, 92),
        (306, 92),
        (320, 92),
        (331, 92),
    ]
    over_web = (
        (xx >= 125)
        & (xx <= 332)
        & (yy <= np.interp(xx, *np.transpose(cap)))
        & (alpha > 0)
    )
    # The wraps wind round a black top roll. Keep the amber underside with
    # its front face even where the screenshot almost loses it against black.
    owners[over_web & amber & np.isin(owners, [1, 2, 3, 4, 6, 9])] = 3
    # Actual leather inside the regrown cap cannot inherit printed thread or
    # a tint from a neighbouring lace.
    width = cv.distanceTransform(amber.astype(np.uint8), cv.DIST_L2, 5)
    broad_cord = (
        cv.dilate(
            np.uint8(width > 3.1), cv.getStructuringElement(cv.MORPH_ELLIPSE, (9, 9))
        )
        > 0
    )
    stitches = (
        lane
        & pale
        & ~over_web
        & ~broad_cord
        & (broad > 0)
        & np.isin(owners, [1, 2, 3, 6, 9])
    )
    owners[stitches] = 6

    # Gold leather visible against a black pocket. Grow each individual
    # photographed island from its own centre; the deep, amber undersides
    # are part of the lace as well as its lit upper face.
    amber = (r - b > 11) & (g - b > 3) & (g - b > 0.21 * (r - b)) & (r > 22)
    n, lab, stat, _ = cv.connectedComponentsWithStats(amber.astype(np.uint8))
    pockets = np.zeros(owners.shape, bool)
    for x, y in POCKET_POINTS:
        local = lab[y - 2 : y + 3, x - 2 : x + 3]
        counts = np.bincount(local.ravel(), minlength=n)
        counts[0] = 0
        component = counts.argmax()
        if not component or not 70 <= stat[component, cv.CC_STAT_AREA] <= 1600:
            raise ValueError(f"Unexpected lace face at {(x, y)}")
        pockets |= lab == component
    owners[pockets & np.isin(owners, [1, 3])] = 3
    # Bright specks in the embossed heel and adjoining grain are not laces.
    spots = (
        (((xx - 438) / 25) ** 2 + ((yy - 526) / 14) ** 2 < 1)
        | (((xx - 482) / 16) ** 2 + ((yy - 609) / 7) ** 2 < 1)
        | (((xx - 445) / 13) ** 2 + ((yy - 624) / 8) ** 2 < 1)
    )
    owners[spots & (owners == 3)] = 1

    # Compression adds isolated yellow flecks beside the heel ties. They are
    # visible grey hide in the product photo and must not follow the lace dye.
    distance = cv.distanceTransform(np.uint8(~pockets), cv.DIST_L2, 5)
    _, fragments, sizes, _ = cv.connectedComponentsWithStats(np.uint8(owners == 3))
    nearby = (
        (owners == 3) & (distance <= 11) & (sizes[fragments, cv.CC_STAT_AREA] <= 12)
    )
    owners[nearby] = 1


def crossbar_thread(rgb,alpha,owners):
    # The long sewn row on the red crossbar runs beside separate wrap laces.
    # Small yellow flecks along this narrow ribbon are thread, not lace.
    centre=[(201,313),(211,296),(222,279),(237,263),(252,249),(270,233),
            (290,218),(312,205),(334,193),(354,185)]
    run=stroke(owners.shape,centre,16)
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    gold=(g-b>=7)&(g>=.32*r)&(r>36)
    _,labels,stats,_=cv.connectedComponentsWithStats(np.uint8(owners==3))
    lace=(owners==3)&(stats[labels,cv.CC_STAT_AREA]<140)
    thread=run & gold & (alpha>180) & (lace|(owners==9))
    owners[thread]=6
    return thread


def crossbar_layer(mask,rgb,owners,tones,soft=None):
    """The actual sewn row keeps both its opacity and the web below it."""
    layer=np.zeros((*owners.shape,3),np.uint8)
    ys,xs=np.where(mask)
    if not len(ys):return layer
    is_web=(owners==9)
    _,near=cv.distanceTransformWithLabels(np.uint8(~is_web),cv.DIST_L2,5,labelType=cv.DIST_LABEL_PIXEL)
    lookup=np.zeros(1+near.max(),np.uint8)
    lookup[near[is_web]]=tones[is_web]
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    amount=np.clip((g-b-3)*255/23,112,250)
    if soft is not None:
        # Gold sewn over red web raises the green channel above the leather.
        # Keep the quieter pixels at the fringe partly transparent.
        amount[soft]=np.clip(4.5*(g[soft]-135),45,250)
    layer[ys,xs,0]=9
    layer[ys,xs,1]=lookup[near[ys,xs]]
    layer[ys,xs,2]=np.rint(amount[ys,xs])
    return layer


def dorsal_web_crown(rgb,alpha,owners):
    # The upper black roll continues behind the yellow crown lace and the
    # red diagonal. Trace the visible join, using the red photograph to keep
    # the ends of both strips independent where they touch.
    crown=np.zeros(owners.shape,np.uint8)
    path=[(448,73),(461,64),(482,67),(506,76),(527,88),(545,103),(562,124),
          (563,135),(551,148),(541,143),(532,128),(518,116),(502,104),
          (485,94),(466,86),(449,84)]
    cv.fillPoly(crown,[np.int32(path)],1)
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    black=(r-g<17)&(r-b<29)
    region=(crown>0)&black&(alpha>0)&np.isin(owners,[1,2,9,10])
    owners[region]=2


def refit(side, rgb, alpha, owners, tones):
    # Express all guides in the same coordinates as the tracer and its exports.
    yy, xx = np.indices(owners.shape) + 24
    original = owners.copy()
    short=None
    if side == "back":
        dorsal_wrist(rgb, owners, xx, yy)
        corrected=np.pad(owners,24)
        photograph=np.pad(rgb,((24,24),(24,24),(0,0)))
        matte=np.pad(alpha,24)
        face=refit_web(photograph,matte,corrected)
        dorsal_web_crown(photograph,matte,corrected)
        recovered,short=dorsal_thread(photograph,matte,corrected,face)
        recovered,short=recovered[24:-24,24:-24],short[24:-24,24:-24]
        owners[:]=corrected[24:-24,24:-24]
    else:

        def pad(a):
            return np.pad(a, ((24, 24), (24, 24)) + ((0, 0),) * (a.ndim - 2))

        framed = pad(owners)
        fy, fx = np.indices(framed.shape)
        palm(pad(rgb), pad(alpha), framed, fx, fy)
        recovered=crossbar_thread(pad(rgb),pad(alpha),framed)[24:-24,24:-24]
        owners[:] = framed[24:-24, 24:-24]
    luminance = rgb @ np.float32([0.27, 0.55, 0.18])
    changed = original != owners
    for role in np.unique(owners[changed]):
        samples = luminance[(original == role) & (alpha > 230)]
        mid = max(12, np.percentile(samples, 52))
        top = np.percentile(samples, 96)
        response = np.where(
            luminance < mid,
            14 + 114 * (luminance / mid) ** 0.74,
            128 + 83 * np.clip((luminance - mid) / max(24, top - mid), 0, 1.42),
        )
        tones[changed & (owners == role)] = np.clip(response, 20, 244)[
            changed & (owners == role)
        ]
    return crossbar_layer(recovered,rgb,owners,tones,short),short


def pocket_components(owner):
    """Match each closed photo island to its tracer row, including edge pixels."""
    n, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(owner == 3))
    lookup = np.zeros(n, np.uint8)
    for index, (x, y) in enumerate(POCKET_POINTS, 1):
        window = labels[y - 2 : y + 3, x - 2 : x + 3]
        counts = np.bincount(window.ravel(), minlength=n)
        counts[0] = 0
        component = counts.argmax()
        if (
            not component
            or lookup[component]
            or stats[component, cv.CC_STAT_AREA] > 1700
        ):
            raise ValueError(f"Unexpected pocket contour at {(x, y)}")
        lookup[component] = index
    return lookup[labels]
