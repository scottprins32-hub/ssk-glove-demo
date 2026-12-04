"""Preserve local proportions of photographed ties inside a fitted glove web."""

import numpy as np


def register_ties(xy, ties):
    """Fit the photographed tie axis and width without moving its entry holes.

    The web as a whole changes shape in the receiving mitt. Use the local
    Jacobian to keep the width of a short lace in proportion to its projected
    length, fading back into the registered leather outside the tie.
    """
    result = xy.copy()
    for start, end, half_width in ties:
        start, end = np.asarray(start), np.asarray(end)
        center = (start + end) / 2
        offset = xy - center
        y, x = np.unravel_index((offset**2).sum(axis=2).argmin(), xy.shape[:2])
        if min(x, y, xy.shape[1] - 1 - x, xy.shape[0] - 1 - y) < 1:
            continue
        jacobian = np.stack(
            [(xy[y, x + 1] - xy[y, x - 1]) / 2, (xy[y + 1, x] - xy[y - 1, x]) / 2],
            axis=1,
        )
        if abs(np.linalg.det(jacobian)) < 0.001:
            continue
        length = np.linalg.norm(end - start)
        tangent = (end - start) / length
        normal = np.array([-tangent[1], tangent[0]])
        forward = np.linalg.inv(jacobian)
        projection = forward @ tangent
        projected_length = np.linalg.norm(projection)
        axis = projection / projected_length
        across = np.array([-axis[1], axis[0]]) * np.sign(np.linalg.det(forward))
        # A similarity frame has equal magnification along/across the tie.
        ideal = (np.outer(tangent, axis) + np.outer(normal, across)) / projected_length
        correction = ideal @ (forward @ normal) - normal
        along = offset @ tangent
        distance = offset @ normal
        fade = np.exp(
            -((np.maximum(abs(along) - length / 2, 0) / (half_width * 2.7)) ** 2)
            - (distance / (half_width * 4.5)) ** 2
        )
        shift = 2.2 * half_width * np.tanh(distance / (2.2 * half_width)) * fade
        result += np.float32(shift[:, :, None] * correction)
    return result
