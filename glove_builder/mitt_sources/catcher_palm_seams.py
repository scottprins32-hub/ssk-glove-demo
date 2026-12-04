"""Fit the doubled seams of the native 044 palm in its registered tracer frame.

Guides were traced against the native plate and checked against the SSK palm
product photo. Sleeve, pocket and heel paths are separate at each occlusion.
"""
import json
import re
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

STUDIO = Path(__file__).resolve().parents[1] / 'customiser/mitt-studio'
VIEW = 'catcher-palm'
LUMA = np.array([.27, .55, .18])


def restore_materials(ids):
    """The legacy colour threshold called isolated pale glints 'stitching'."""
    result = ids.copy()
    glints = ids == 6
    nearest = ndimage.distance_transform_edt(
        glints | (ids == 0), return_indices=True, return_distances=False)
    result[glints] = ids[tuple(nearest[:, glints])]
    # Along each turned edge the pale line is the highlight on the binding.
    # At a punched lace hole it is the cut edge of the palm leather, as the
    # matching red SSK product photograph makes particularly clear.
    y, x = np.indices(ids.shape)
    heel = ((x<590) & (y>410) & ~((x<272) & (y>790))) | ((x>690) & (y>348))
    near_binding = ndimage.distance_transform_edt(ids!=4) < 3.5
    result[glints & heel & near_binding] = 4
    for cx, cy in [(521,214), (567,238), (663,289), (711,317), (699,521), (652,630), (564,708)]:
        result[glints & (abs(x-cx)<7) & (abs(y-cy)<7)] = 1
    return result


def sample(image, xy):
    return ndimage.map_coordinates(image, [xy[..., 1], xy[..., 0]], order=1, mode='nearest')


def normals(curve):
    tangent = np.gradient(curve, axis=0)
    return np.column_stack((-tangent[:, 1], tangent[:, 0])) / np.linalg.norm(tangent, axis=1)[:, None]


def continuous_offsets(score, offsets, penalty):
    # Penalise abrupt normal displacement, especially at the gaps between stitches.
    cost = penalty * (offsets[:, None] - offsets)**2
    value = score[0].copy()
    parent = np.empty(score.shape, np.int16)
    for i in range(1, len(score)):
        transition = value[:, None] - cost
        parent[i] = transition.argmax(axis=0)
        value = score[i] + transition.max(axis=0)
    indices = [value.argmax()]
    for i in range(len(score)-1, 0, -1):
        indices.append(parent[i, indices[-1]])
    return offsets[indices[::-1]]


def fit_pair(points, ridge, allowed):
    points = np.array(points)
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    spline = CubicSpline(distance, points, bc_type='natural')
    curve = spline(np.linspace(0, distance[-1], int(distance[-1])+1))
    normal = normals(curve)

    def evidence(offsets):
        xy = curve[:, None, :] + normal[:, None, :] * offsets[None, :, None]
        return sample(ridge, xy) - .6*np.maximum(0, 1.8-sample(allowed, xy))

    scan = np.arange(-12, 12.25, .25)
    right = np.maximum.reduce([evidence(scan + k) for k in (2, 2.7, 3.4, 4)])
    left = np.maximum.reduce([evidence(scan - k) for k in (2, 2.7, 3.4, 4)])
    pair = np.minimum(right, left) + .25*(right + left)
    mid = continuous_offsets(ndimage.gaussian_filter1d(pair, 2, axis=0)-.0006*scan**2, scan, .33)
    curve = curve + normal * ndimage.gaussian_filter1d(mid, 1.8)[:, None]
    normal = normals(curve)
    for sign in (-1, 1):
        scan = sign * np.arange(1.3, 5.5, .2)
        score = ndimage.gaussian_filter1d(evidence(scan), 1.25, axis=0) - .0018*(abs(scan)-2.9)**2
        offset = continuous_offsets(score, scan, .26)
        yield curve + normal * ndimage.gaussian_filter1d(offset, 1.15)[:, None]


def paint_row(layer, best, curve, ridge, leather, row):
    x0, y0 = np.floor(curve.min(axis=0)-5).astype(int)
    x1, y1 = np.ceil(curve.max(axis=0)+6).astype(int)
    roi = np.s_[y0:y1, x0:x1]
    y, x = np.mgrid[y0:y1, x0:x1]
    distance, along = cKDTree(curve).query(np.dstack((x, y)))
    own = (distance < 3.05) & (best[roi] > distance) & leather[roi]
    best[roi][own] = distance[own]

    # Expose fibre only where the photograph has a stitch. A fixed dash pattern
    # would drift out of phase around both long heel curves.
    strength = sample(ridge, curve)
    floor = ndimage.percentile_filter(strength, 12, size=21, mode='nearest')
    ceil = ndimage.percentile_filter(strength, 90, size=21, mode='nearest')
    pulse = np.clip(((strength-floor) / np.maximum(.04, ceil-floor) - .12)*2, 0, 1)
    ends = np.minimum(np.arange(len(curve))+1, len(curve)-np.arange(len(curve)))
    coverage = np.clip((1.68-distance), 0, 1) * pulse[along] * np.minimum(ends[along]/2, 1)
    layer[roi][:, :, 0][own] = row
    layer[roi][:, :, 2][own] = np.rint(236*coverage[own]).astype(np.uint8)


def fit_seams(plate, ids):
    luma = plate[:, :, :3] @ LUMA
    gray = np.log(np.maximum(10, luma)).astype(np.float32)
    ridge = cv.GaussianBlur(gray, (0, 0), 2) - cv.GaussianBlur(gray, (0, 0), .55)
    best = np.full(ids.shape, np.inf, np.float32)
    layer = np.zeros((*ids.shape, 3), np.uint8)
    routes = []
    for name, material, guide in GUIDES:
        leather = ids == material
        allowed = cv.distanceTransform(leather.astype(np.uint8), cv.DIST_L2, 5)
        for lane, curve in enumerate(fit_pair(guide, ridge, allowed), 1):
            row = len(routes)+1
            path = cv.approxPolyDP(curve.astype(np.float32), .38, False).reshape(-1, 2)
            routes.append(dict(view=VIEW, cat='stitch_path', palmRow=row, name=f'{name} · rij {lane}',
                               pts=np.round(path.astype(float), 1).tolist()))
            paint_row(layer, best, curve, ridge, leather & (plate[:, :, 3]>235), row)
    # Only the previous thread footprint gets clean underlying leather. Broader
    # pocket lighting, grain, embossed marks, laces and binding keep their source.
    mask = np.uint8(layer[:, :, 0]>0)
    clean = cv.inpaint(np.uint8(np.rint(luma)), mask, 3, cv.INPAINT_TELEA)
    layer[:, :, 1] = np.where(mask, clean, 0)
    return layer, routes


def build():
    assets = STUDIO/'assets'
    plate = np.array(Image.open(assets/f'{VIEW}.webp').convert('RGBA'))
    native = np.array(Image.open(assets/f'{VIEW}-id.png').convert('RGB'))
    catalogue_path = assets/f'{VIEW}-catalogue-id.png'
    catalogue = np.array(Image.open(catalogue_path).convert('RGB'))
    catalogue[:, :, 0] = restore_materials(native[:, :, 0])
    Image.fromarray(catalogue).save(catalogue_path, optimize=True)
    layer, routes = fit_seams(plate, catalogue[:, :, 0])
    Image.fromarray(layer).save(assets/f'{VIEW}-seams.png', optimize=True)
    trace_path = STUDIO/'traces.json'
    data = json.loads(trace_path.read_text())
    data['shapes'] = [s for s in data['shapes'] if not
                      (s['view']==VIEW and (s.get('palmRow') or s['cat']=='stitching' and s['name'] in ('Stiksel 1','Stiksel 2')))]
    data['shapes'].extend(routes)
    packed = json.dumps(data, separators=(',', ':'))
    trace_path.write_text(packed+'\n')
    tracer = STUDIO/'tracer.html'
    tracer.write_text(re.sub(r'^const DATA = .+;$', lambda _: 'const DATA = '+packed+';',
                             tracer.read_text(), count=1, flags=re.M))


GUIDES = [
    ('Web · kruin', 2, [
        (73.5, 371.5), (83.0, 352.5), (102.0, 328.5), (121.5, 303.5), (147.5, 274.5), (181.5, 248.0),
        (222.5, 221.5), (265.0, 197.0), (307.0, 180.5), (350.0, 167.5), (397.0, 159.0),
    ]),
    ('Web · midden', 2, [
        (126.0, 349.5), (143.0, 328.5), (165.0, 306.0), (195.5, 280.5), (229.0, 259.0), (262.5, 237.5),
        (293.5, 223.0), (325.0, 210.5), (354.5, 202.5),
    ]),
    ('Web · onderrand', 2, [
        (150.0, 377.5), (173.0, 352.5), (195.0, 331.0), (222.5, 311.5), (253.0, 291.5), (282.5, 273.5),
        (315.0, 260.5), (343.5, 247.5), (363.0, 239.5),
    ]),
    ('Palm · rechte webvoet', 1, [
        (221.0, 444.5), (246.0, 425.5), (276.0, 403.5), (308.5, 378.5), (338.0, 355.5), (365.0, 335.0),
        (394.5, 311.0),
    ]),
    ('Pocket · gebogen webvoet', 1, [
        (195, 472), (197, 484), (207, 501), (219, 516), (238, 533), (257, 540),
        (280, 538), (307, 528), (340, 513), (368, 493), (400, 465), (427, 441),
        (453, 417), (475, 391), (484, 371), (485, 355), (478, 336), (465, 318),
        (451, 300), (445, 292),
    ]),
    ('Palm · pinkboog', 1, [
        (112, 419), (125, 422), (135, 433), (147, 449), (158, 472), (172, 508),
        (193, 554), (213, 598), (235, 636), (257, 673), (279, 700), (311, 731),
        (348, 765), (385, 791), (424, 812), (462, 828), (503, 839), (538, 848),
        (554, 854), (561, 861), (560, 870), (556, 875),
    ]),
    ('Palm · duimboog', 1, [
        (779, 351), (775, 364), (770, 381), (771, 405), (776, 430), (786, 459),
        (798, 493), (807, 529), (813, 566), (813, 600), (809, 634), (800, 659),
        (789, 682), (773, 707), (754, 731), (736, 749), (719, 765), (712, 776),
        (713, 787), (720, 796),
    ]),
]


if __name__ == '__main__':
    build()
