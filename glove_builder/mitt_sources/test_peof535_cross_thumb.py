"""Regression probes in unpadded Fujispo PEOF535 photo 4 coordinates."""

import hashlib
import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
VIEW = "peof535-cross-thumb"


def pixels(suffix):
    with Image.open(STUDIO / "assets" / (VIEW + suffix)) as img:
        return np.array(img)[24:-24, 24:-24]


class CrossThumbTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.material = pixels("-id.png")
        cls.thread = pixels("-thread.png")
        packed = pixels("-stitch-pieces.png").astype(np.uint16)
        cls.dashes = packed[:, :, 0] + 256 * packed[:, :, 1]

    def test_registered_source_and_edges(self):
        path = STUDIO / "assets" / (VIEW + ".webp")
        self.assertEqual(
            hashlib.sha256(path.read_bytes()).hexdigest(),
            "ce61b2f6f7cbb3538b4f16b9b390d1c7aac36e326f7df9e010bb451f1f16fb8b",
        )
        alpha = pixels(".webp")[:, :, 3]
        self.assertFalse(self.material[:, :, 0][alpha < 8].any())
        self.assertFalse(self.thread[:, :, 2][alpha < 8].any())

    def test_black_crown_both_red_bands_and_folded_pocket(self):
        samples = {
            2: [(292, 93), (460, 171)],
            9: [
                (320, 198),
                (222, 297),
                (344, 303),
                (346, 306),
                (354, 219),
                (330, 199),
                (368, 232),
            ],
            1: [(274, 293), (305, 336)],
            10: [(398, 353)],
        }
        for role, points in samples.items():
            for x, y in points:
                with self.subTest(x=x, y=y):
                    self.assertEqual(self.material[y, x, 0], role)
        self.assertGreater(
            int(self.material[336, 305, 1]) - int(self.material[293, 274, 1]), 50
        )

    def test_rolled_binding_flat_wraps_and_continuous_free_lace(self):
        trim = {
            4: [(249, 374), (290, 367), (420, 262), (463, 224), (561, 170)],
            3: [
                (274, 372),
                (312, 365),
                (413, 210),
                (350, 310),
                (389, 282),
                (531, 180),
                (599, 160),
                (613, 195),
                (614, 195),
                (615, 198),
                (614, 210),
            ],
        }
        for role, points in trim.items():
            for x, y in points:
                with self.subTest(x=x, y=y):
                    self.assertEqual(self.material[y, x, 0], role)
                    self.assertEqual(self.thread[y, x, 2], 0)

    def test_independent_native_dashes_and_soft_edges(self):
        samples = [(215, 164), (215, 171), (199, 154)]
        components = {self.dashes[y, x] for x, y in samples}
        self.assertEqual(len(components), len(samples))
        self.assertNotIn(0, components)
        rows = [
            s
            for s in json.loads((STUDIO / "traces.json").read_text())["shapes"]
            if s["view"] == VIEW and s.get("dash")
        ]
        self.assertSetEqual(
            {s["dash"] for s in rows}, set(np.unique(self.dashes)) - {0}
        )
        for x, y in samples:
            self.assertEqual(self.thread[y, x, 0], 9)
            self.assertGreaterEqual(self.thread[y, x, 2], 200)
            mask = self.dashes == self.dashes[y, x]
            self.assertTrue(((self.thread[:, :, 2] < 160) & mask).any())
            self.assertTrue((self.thread[:, :, 2][mask] > 0).all())
        self.assertLess(max(np.ptp(s["pts"], axis=0).max() for s in rows), 16)


    def test_corner_thread_reuses_no_original_dash_ids(self):
        region=self.dashes[177:191,478:492]
        assigned=self.thread[177:191,478:492,0]==2
        self.assertEqual(int(self.material[184,486,0]),6)
        self.assertEqual(int(self.thread[184,486,0]),2)
        self.assertGreater(int(self.thread[184,486,2]),120)
        self.assertGreater(int(self.dashes[184,486]),500)
        rows=json.loads((STUDIO/"traces.json").read_text())["shapes"]
        corner={r["dash"] for r in rows if r["view"]==VIEW and
                r["name"].startswith("Web 1 · hoeksteek ")}
        self.assertEqual(len(corner),3)
        self.assertTrue(corner.issubset(set(region[assigned].ravel())))
