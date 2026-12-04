"""Production-sized web-study masks. No donor-photo download is required."""

import json
import unittest
from pathlib import Path

import build
import cv2 as cv
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "web-studies"


def pixels(stem, mode):
    with Image.open(STUDIO / (stem + ".webp")) as image:
        return np.array(image.convert(mode))


class WebMaterialsTest(unittest.TestCase):
    def test_registered_front_and_background(self):
        for view, box in json.loads((STUDIO / "placement.json").read_text()).items():
            x, y, x1, y1 = box
            native = pixels("h-web-" + view, "RGBA")
            _, laces = build.native_zones(view, box)
            for web in ("sms", "sasaki-1", "sasaki-2"):
                with self.subTest(view=view, web=web):
                    name = web + "-" + view
                    output = pixels(name, "RGBA")
                    insert = pixels(name + "-insert", "RGBA")
                    material = pixels(name + "-fields", "RGB").astype(int)
                    front = insert[:, :, 3] > 0
                    backing = material[:, :, 2] > 0
                    self.assertTrue(front.any() and backing.any())
                    self.assertFalse((front & backing).any())
                    self.assertFalse(front[laces >= 8].any())
                    self.assertTrue(np.all(material[front, :2].sum(axis=1) <= 255))
                    self.assertTrue(np.all(output[y:y1, x:x1, 3][backing] == 255))
                    preserve = (native[:, :, 3] > 0) | (output[:, :, 3] > 0)
                    preserve[y:y1, x:x1] &= ~(front | backing)
                    self.assertTrue(np.array_equal(native[preserve], output[preserve]))
                    opaque = output[:, :, 3] >= 192
                    holes = (
                        ndi.binary_fill_holes(opaque, structure=np.ones((3, 3)))
                        & ~opaque
                    )
                    touches = (
                        cv.dilate(front.astype("uint8"), np.ones((3, 3), "uint8")) > 0
                    )
                    self.assertFalse((holes[y:y1, x:x1] & touches).any())

    def test_short_palm_ties_keep_their_width_and_spacing(self):
        fields = pixels("sasaki-2-palm-fields", "RGB")
        cord = (fields[:, :, 0] > 115) & (fields[:, :, 2] == 0)
        labels, count = ndi.label(cord, np.ones((3, 3)))
        shapes = []
        for label in range(1, count + 1):
            yy, xx = np.where(labels == label)
            if len(yy) < 100:
                continue
            axes = np.linalg.eigvalsh(np.cov(np.stack((xx, yy))))
            shapes.append((xx.mean(), yy.mean(), np.sqrt(axes[1] / axes[0])))
        self.assertEqual(len(shapes), 3)
        anchors = ((324, 143), (207, 222), (387, 628))
        for (x, y, aspect), anchor in zip(sorted(shapes, key=lambda p: p[1]), anchors):
            self.assertLess(np.linalg.norm(np.array([x, y]) - anchor), 4)
            self.assertGreater(aspect, 3.2)

    def test_sasaki_keeper_highlights_remain_leather(self):
        fields = pixels("sasaki-1-palm-fields", "RGB")
        for x, y in ((175, 389), (224, 496), (174, 385)):
            self.assertEqual(list(fields[y, x]), [0, 0, 0])

    def test_two_seams_descend_along_the_sasaki_keeper(self):
        thread = pixels("sasaki-1-palm-fields", "RGB")[:, :, 1]
        # Centres of photographed white dashes on opposite sides of the
        # inner arc, followed down to the keeper's middle fastening.
        for x, y in ((338, 204), (350, 209), (354, 245), (356, 279)):
            with self.subTest(x=x, y=y):
                self.assertGreater(thread[y - 2 : y + 3, x - 2 : x + 3].max(), 140)

    def test_palm_thread_is_fine_at_crown_and_in_pocket(self):
        for web in ("sms", "sasaki-1", "sasaki-2"):
            with self.subTest(web=web):
                fields = pixels(web + "-palm-fields", "RGB")
                fibre = (fields[:, :, 1] > 110) & (fields[:, :, 2] == 0)
                for group in (fibre[:250], fibre[250:]):
                    self.assertGreater(group.sum(), 500)
                    radius = cv.distanceTransform(group.astype("uint8"), cv.DIST_L2, 5)
                    self.assertLessEqual(radius.max(), 3.1)


if __name__ == "__main__":
    unittest.main()
