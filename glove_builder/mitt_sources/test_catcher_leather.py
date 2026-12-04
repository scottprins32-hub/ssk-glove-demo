"""Protect separated leather, trim and the brushed Web II insert."""

import unittest

import numpy as np
from catcher_leather_light import HIDE, VIEWS, diffuse_anchor, read
from catcher_web_ii_leather import ASSETS, MOUNTS
from PIL import Image


class CatcherLeather(unittest.TestCase):
    def test_native_leather_and_lifted_cords_respect_the_traced_materials(self):
        for side in VIEWS:
            with self.subTest(side=side):
                visible = read(side, ".webp")[:, :, 3] > 0
                owner = read(side, "-lace-fields.png")[:, :, 0]
                seat = read(side, "-lace-seat.png")[:, :, 1]
                exposed = np.isin(owner, HIDE)
                substrate = np.isin(seat, HIDE)
                for suffix, expected in (
                    ("-leather-light.webp", exposed | ((owner == 3) & substrate)),
                    ("-uncovered-light.webp", substrate),
                ):
                    packed = read(side, suffix)
                    mask = visible & expected
                    np.testing.assert_array_equal(packed[:, :, 0] > 0, mask)
                    self.assertTrue(
                        np.all(packed[:, :, 2][mask] == diffuse_anchor(side))
                    )
                    self.assertFalse(packed[~mask].any())

    def test_web_ii_only_shades_inserted_web_leather(self):
        for side in MOUNTS:
            with self.subTest(side=side):

                def image(suffix, view=side):
                    return np.asarray(Image.open(ASSETS / f"catcher-ii-{view}{suffix}"))

                ids = image("-id.png")
                leather = (
                    (ids[:, :, 0] == 2)
                    & (ids[:, :, 2] >= 128)
                    & (image(".webp")[:, :, 3] > 0)
                )
                data = image("-leather-light.webp")
                np.testing.assert_array_equal(data[:, :, 0] > 0, leather)
                self.assertFalse(data[~leather].any())
        self.assertFalse((ASSETS / "catcher-ii-pinky-leather-light.webp").exists())

    def test_brushed_web_centre_has_its_photographed_grain(self):
        light = np.asarray(Image.open(ASSETS / "catcher-ii-back-leather-light.webp"))
        centre = light[191:209, 545:574]
        self.assertTrue(np.all(centre[:, :, 0]))
        self.assertGreater(np.ptp(np.percentile(centre[:, :, 1], [10, 90])), 13)
        # The warm leather continues across the seam to the crown lace ends.
        self.assertEqual(light[161, 579, 2], light[238, 595, 2])
        self.assertGreater(light[161, 579, 2], 35)
        for x in (506, 514):
            self.assertGreater(light[147, x, 0], 0)
            plate = read("ii-back", ".webp")
            self.assertTrue(np.all(plate[145:150, x - 1 : x + 2, 3] == 255))


if __name__ == "__main__":
    unittest.main()
