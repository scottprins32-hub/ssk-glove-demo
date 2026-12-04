"""Centre probes taken from the SBN diagram and photographed 044 review angles."""
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "glove_builder/customiser/mitt-studio/assets"
# Catalogue annotations are in the 630 x 700 review frame.
SAMPLES = {
    "back": {
        10: [(256, 131)], 11: [(381, 493)],
        12: [(157, 320), (210, 229)], 13: [(89, 322)], 17: [(61, 327)],
        1: [(235, 288), (254, 316), (275, 338)],
        18: [(116, 408), (150, 464), (162, 478), (169, 478), (145, 458), (151, 458)],
        19: [(135, 440), (149, 440)], 5: [(275, 487)],
    },
    "pinky": {
        1: [(215, 192), (228, 197), (448, 308)],
        10: [(180, 471), (465, 453), (470, 459), (505, 425)], 12: [(253, 283), (180, 299)],
        13: [(303, 306), (313, 349)], 17: [(346, 377)],
        18: [(353, 316), (386, 284)], 19: [(424, 251)], 15: [(555, 357), (555, 361), (580, 346)],
    },
    "thumb": {11: [(249, 411), (255, 420), (258, 430)], 14: [(129, 425), (129, 430)]},
}

class Catcher044(unittest.TestCase):
    def test_photographed_materials(self):
        for side, roles in SAMPLES.items():
            with Image.open(ASSETS / f"catcher-{side}-catalogue-id.png") as img:
                for part, points in roles.items():
                    for x, y in points:
                        with self.subTest(side=side, part=part, x=x, y=y):
                            self.assertEqual(img.getpixel((round(x/.7), round(y/.7)))[0], part)

    def test_preserve_laces_thread_logo_and_silhouette(self):
        for side in ("back", "palm", "thumb", "pinky"):
            with Image.open(ASSETS / f"catcher-{side}-id.png") as original:
                old = np.array(original)[:, :, 0]
            with Image.open(ASSETS / f"catcher-{side}-catalogue-id.png") as extra:
                revised = np.array(extra)
            protected = np.isin(old, [0, 3, 6, 7])
            self.assertTrue(np.array_equal(old[protected], revised[:, :, 0][protected]), side)
            self.assertTrue(np.all(revised[:, :, 1][old != 1] == 128), side)

if __name__ == "__main__":
    unittest.main()
