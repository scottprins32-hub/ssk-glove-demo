"""Photo and ownership checks on the packed illumination fields."""

import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"


def load(side, suffix):
    return np.asarray(Image.open(ASSETS / ("first-base-" + side + suffix)))


class ZProLeatherLight(unittest.TestCase):
    def test_exact_native_shell_and_sidewall_never_include_thread_or_lace(self):
        for side in ("back", "palm", "thumb", "pinky"):
            with self.subTest(side=side):
                fields = "-id.png" if side == "pinky" else "-cross-fields.png"
                owners = load(side, fields)[:, :, 0]
                opaque = load(side, ".webp")[:, :, 3] > 0
                expected = np.isin(owners, [1, 8]) & opaque
                light = load(side, "-leather-light.webp")
                np.testing.assert_array_equal(light[:, :, 0] > 0, expected)
                self.assertFalse(light[~expected].any())
                donors = {128} if side == "palm" else {0, 128}
                self.assertEqual(set(np.unique(light[:, :, 2][expected])), donors)

    def test_palm_relief_and_deep_pocket_are_measured_independently(self):
        m = load("palm", "-leather-light.webp")
        pocket = m[665:697, 355:400, 0]
        stamp = m[777:816, 528:620]
        self.assertGreater(np.median(stamp[:, :, 0]) - np.median(pocket), 18)
        # Both the raised glint and the cut side of the SSK heel stamp survive.
        grain = stamp[:, :, 1][stamp[:, :, 0] > 0]
        self.assertLess(np.percentile(grain, 10), 110)
        self.assertGreater(np.percentile(grain, 90), 148)
