"""Recover the visible palm stitch runs from each product photograph."""

import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree


def source_thread(signal, points, minimum_contrast):
    """Refine a guide on the filament and retain the photographed hole spacing."""
    points = np.asarray(points, dtype=float)
    length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    along = np.linspace(0, length[-1], int(length[-1] * 4) + 1)
    curve = PchipInterpolator(length, points)(along)
    direction = np.gradient(curve, axis=0)
    direction /= np.linalg.norm(direction, axis=1, keepdims=True)
    normal = np.column_stack((-direction[:, 1], direction[:, 0]))
    offsets = np.linspace(-2.2, 2.2, 21)
    probes = curve[:, None] + normal[:, None] * offsets[None, :, None]
    dye = ndi.map_coordinates(signal, probes.transpose(2, 0, 1)[::-1], order=1)
    affinity = ndi.gaussian_filter1d(dye, 3.2, axis=0) - 2 * offsets**2
    correction = ndi.gaussian_filter1d(offsets[affinity.argmax(axis=1)], 30)
    center = curve + correction[:, None] * normal
    # The thread disappears into darker punctures. Subtract the local floor to
    # follow changes in exposure where the pocket turns away from the light.
    pigment = ndi.map_coordinates(signal, center.T[::-1], order=1)
    floor = ndi.percentile_filter(pigment, 12, size=47)
    peak = ndi.percentile_filter(pigment, 88, size=47)
    coverage = np.clip((pigment - floor + 1) / np.maximum(6, peak - floor), 0, 1)
    if minimum_contrast is not None:
        coverage *= np.clip((peak - floor - 1) / minimum_contrast, 0, 1)
    return center, normal, coverage


def fit_palm_seams(web, photo, guides, xy, cord):
    """Use the photo for the stitch lengths and limit their width on the mitt."""
    r, g, b = photo.astype(float).transpose(2, 0, 1)
    if web == "sasaki-1":
        # Grey/white fibre on mint hide is locally bright and near neutral.
        value = 0.6 * r + 0.4 * b
        signal = value - ndi.grey_opening(value, size=(5, 5))
        minimum = 11
    elif web == "sasaki-2":
        # The blue yarn on camel hide can be tracked even inside the pocket.
        signal = b - (0.63 * r + 0.37 * g)
        minimum = 5
    else:
        signal = r - g
        minimum = None
    new_thread = np.zeros_like(cord)
    erased = np.zeros_like(cord)
    nearest_x = np.gradient(xy, axis=1)
    nearest_y = np.gradient(xy, axis=0)
    for points in guides:
        center, normal, coverage = source_thread(signal, points, minimum)
        lo, hi = center.min(axis=0) - 6, center.max(axis=0) + 6
        region = np.all((xy >= lo) & (xy <= hi), axis=2)
        query = xy[region]
        distance, index = cKDTree(center).query(query)
        projected_normal = normal[index]
        # d(source-normal)/d(destination-pixel); wider panel registration
        # must not turn a photographed single thread into a broad band.
        dx = np.sum(nearest_x[region] * projected_normal, axis=1)
        dy = np.sum(nearest_y[region] * projected_normal, axis=1)
        normal_scale = np.sqrt(dx**2 + dy**2).clip(0.04, 5)
        image_distance = distance / normal_scale
        width = np.clip((1.85 - image_distance) / 1.05, 0, 1)
        new_thread[region] = np.maximum(new_thread[region], coverage[index] * width)
        # Clear the photographed colour bleed on both sides before inserting
        # the narrow fibre. Fade at the outside and ends of the measured runs.
        erased[region] = np.maximum(erased[region], np.clip(4.5 - distance, 0, 1))
    return np.minimum(new_thread, 1 - cord), erased
