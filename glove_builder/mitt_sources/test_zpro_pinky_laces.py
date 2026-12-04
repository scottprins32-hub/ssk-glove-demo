"""Photo registration and layer ownership on the ZPro pinky side."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"


def image(suffix):
    return np.asarray(Image.open(STUDIO / "assets" / ("first-base-pinky" + suffix)))


class PinkyLaces(unittest.TestCase):
    def test_white_stamped_end_is_opaque_and_registered_to_product(self):
        original = Image.open(STUDIO / "assets" / "first-base-pinky-product.jpg")
        patch = original.crop((29, 252, 1252, 1029))
        patch.thumbnail((850, 925), Image.Resampling.LANCZOS)
        corrected = image("-trace-photo.webp")
        np.testing.assert_array_equal(
            corrected[285:374, 210:354, :3], np.asarray(patch)[55:144, 185:329]
        )
        self.assertEqual(corrected[330, 309, 3], 255)
        self.assertEqual(image(".webp")[330, 309, 3], 0)

    def test_each_visible_piece_is_editable_and_the_crossings_have_a_rear_layer(self):
        doc = json.loads((STUDIO / "traces.json").read_text())
        rows = [
            s
            for s in doc["shapes"]
            if s["view"] == "first-base-pinky" and s["cat"] == "laces"
        ]
        top = image("-lace-base.webp")[:, :, 0]
        middle = image("-lace-stack.webp")
        lower = image("-cord-deep.webp")
        self.assertSetEqual({s["piece"] for s in rows}, set(np.unique(top)) - {0})
        self.assertEqual(len({s["piece"] for s in rows}), 55)
        for x, y, expected in [(715, 590, (51, 50, 46)), (378, 526, (55, 53, 52))]:
            self.assertTupleEqual(
                (top[y, x], middle[y, x, 0], lower[y, x, 0]), expected
            )
            self.assertGreater(middle[y, x, 1], 0)
            self.assertGreater(lower[y, x, 1], 0)

    def test_lifting_ties_reveals_heel_seam_and_outside_air(self):
        shadow = image("-cord-shadow.webp")
        for x, y in [(38, 445), (874, 640)]:
            self.assertTupleEqual(tuple(shadow[y, x, 1:]), (255, 0))
        for x, y in [(779, 697), (784, 697), (800, 686), (802, 684)]:
            self.assertEqual(shadow[y, x, 1], 0)
        # The substrate is both under the front and under the rear cord.
        # If any lace dye survives here, changing its swatch colours bare leather.
        self.assertFalse((image("-lace-base.webp")[:, :, 1] == 3).any())
