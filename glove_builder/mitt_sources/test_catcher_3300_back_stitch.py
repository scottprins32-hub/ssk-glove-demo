"""Protect the SE-CM-3300 palm extension and its crossing laces."""

import unittest
import numpy as np
from PIL import Image

from catcher_3300_back_stitch import PALM, STUDIO, VIEW


class Catcher3300BackStitch(unittest.TestCase):
    def test_palm_strip_only_replaces_web_leather_and_web_under_laces(self):
        def read(suffix):
            return np.asarray(Image.open(STUDIO/"assets"/(VIEW+suffix)))

        base = read("-id.png")
        current = read("-stitch-refit-id.png")
        thread = read("-stitch-refit-thread.png")
        seat = read("-lace-seat.png")
        updated_seat = read("-stitch-refit-seat.png")
        palm = current[:, :, 0] == PALM
        self.assertGreater(np.count_nonzero(palm), 15000)
        self.assertTrue(np.all(base[:, :, 0][palm] == 2))
        for zone in (0, 3, 5, 7, 16, 25):
            np.testing.assert_array_equal(base[:, :, 0] == zone, current[:, :, 0] == zone)
        np.testing.assert_array_equal(base[:, :, 2], current[:, :, 2])
        stitch_in_palm = thread[:, :, 0] == PALM
        self.assertTrue(np.all(current[:, :, 0][stitch_in_palm] == 6))
        self.assertGreater(np.count_nonzero(stitch_in_palm), 400)
        changed = np.any(seat != updated_seat, axis=2)
        self.assertTrue(np.any(changed))
        self.assertTrue(np.all(seat[:, :, 1][changed] == 2))
        self.assertTrue(np.all(updated_seat[:, :, 1][changed] == PALM))
        np.testing.assert_array_equal(seat[:, :, (0, 2)], updated_seat[:, :, (0, 2)])
