"""Photo-coordinate regressions for the ZPro material and backing maps."""

import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "customiser/mitt-studio/assets"


def layer(side, kind):
    return np.asarray(Image.open(ASSETS / f"first-base-{side}-{kind}.png"))


class CrossWeb(unittest.TestCase):
    def test_reverse_face_shows_three_separate_windows_of_one_band(self):
        for side in ("back", "palm", "thumb"):
            fields = layer(side, "cross-fields")
            pieces = layer(side, "cross-backing")[:, :, 2] & 127
            self.assertEqual(set(np.unique(pieces[fields[:, :, 0] == 20])), {1, 2, 3})

    def test_dorsal_second_strip_takes_its_whole_seam_when_removed(self):
        rails = layer("back", "rail-backing")
        for x, y in (
            (446, 306),
            (474, 317),
            (499, 327),
            (530, 341),
            (540, 345),
            (541, 345),
        ):
            self.assertEqual(rails[y, x, 2] & 127, 2)
            self.assertEqual(rails[y, x, 0] & 63, 0)

    def test_clearance_to_pocket_lining_and_existing_laces(self):
        dorsal, thumb = (layer(side, "cross-fields") for side in ("back", "thumb"))
        self.assertEqual(dorsal[738, 307, 0], 5)
        for x, y in ((748, 475), (480, 386), (606, 444)):
            self.assertEqual(thumb[y, x, 0], 1)
        for x, y in ((663, 290), (608, 418), (588, 460)):
            self.assertEqual(thumb[y, x, 0], 3)
        for side in ("back", "palm", "thumb"):
            source = layer(side, "id")[:, :, 0]
            current = layer(side, "cross-fields")[:, :, 0]
            self.assertTrue(np.all(current[source == 3] == 3))
