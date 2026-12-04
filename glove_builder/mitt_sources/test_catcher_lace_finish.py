"""Photo coordinate regressions for the four native Catcher 044 views."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1] / "customiser/mitt-studio"


def layer(side, suffix):
    with Image.open(STUDIO / "assets" / f"catcher-{side}-{suffix}.png") as image:
        return np.asarray(image).copy()


class CatcherLaceFinishTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.shapes = json.loads((STUDIO / "traces.json").read_text())["shapes"]

    def piece(self, side, prefix):
        ids = {
            row["piece"]
            for row in self.shapes
            if row["view"] == "catcher-" + side and row["name"].startswith(prefix)
        }
        self.assertEqual(len(ids), 1)
        return ids.pop()

    def test_badge_and_cord_have_independent_materials(self):
        for side, points in {
            "back": [(224, 772, 3), (221, 853, 3), (174, 628, 21)],
            "pinky": [(815, 337, 3), (797, 345, 7), (799, 499, 3)],
        }.items():
            fields = layer(side, "lace-fields")
            for x, y, material in points:
                self.assertEqual(fields[y, x, 0], material)
        pinky = layer("pinky", "lace-seat")
        self.assertEqual(pinky[337, 815, 1], 7)
        self.assertGreater(np.ptp(pinky[328:359, 815, 2]), 80)
        for x, y in [(799, 499), (803, 490), (803, 467)]:
            self.assertEqual(
                pinky[y, x, 0], self.piece("pinky", "Pinkzijde · los ondereind")
            )

    def test_rear_wrist_strand_is_continuous_across_the_lifted_front_strand(self):
        face = layer("back", "lace-fields")[:, :, 0]
        ids = layer("back", "lace-seat")[:, :, 0]
        stack = layer("back", "lace-stack")[:, :, 0]
        rear = self.piece("back", "Pols bij logo · achterste veter")
        visible = ((face == 3) & (ids == rear)) | (stack == rear)
        previous_left = None
        for row in range(822, 855):
            cols = np.flatnonzero(visible[row, 400:470])
            self.assertGreaterEqual(len(cols), 14)
            self.assertLessEqual(len(cols), 23)
            self.assertTrue(np.all(np.diff(cols) == 1), row)
            if previous_left is not None:
                self.assertLessEqual(abs(int(cols[0]) - previous_left), 2)
            previous_left = int(cols[0])

    def test_visible_edge_and_shadow_attach_to_the_moved_cord(self):
        fields = layer("thumb", "lace-fields")
        seat = layer("thumb", "lace-seat")
        stack = layer("thumb", "lace-stack")
        diagonal = self.piece("thumb", "Duimzijde · lange schuine veter")
        for x, y in [(366, 580), (389, 620), (401, 640), (403, 640)]:
            self.assertEqual(fields[y, x, 0], 3)
            self.assertEqual(seat[y, x, 0], diagonal)
        self.assertTrue(
            np.any(
                (seat[:, :, 0] == diagonal)
                & (stack[:, :, 2] > 0)
                & (fields[:, :, 0] != 3)
            )
        )

    def test_all_editable_cut_edges_cover_their_photographed_pixels(self):
        fields = layer("back", "lace-fields")
        seat = layer("back", "lace-seat")
        rim = fields[:, :, 0] == 21
        names = {row["piece"] for row in self.shapes if row["cat"] == "cut_edge"}
        for k in names:
            self.assertTrue(np.all(fields[seat[:, :, 0] == k, 0] == 21))
        self.assertEqual(len(names), 6)
        self.assertGreater(
            np.count_nonzero(rim & np.isin(seat[:, :, 0], list(names))) / rim.sum(),
            0.98,
        )

    def test_laces_retain_light_and_shadow_in_all_four_views(self):
        for view in ["back", "palm", "thumb", "pinky"]:
            fields = layer(view, "lace-fields")
            core = (fields[:, :, 0] == 3) & (fields[:, :, 2] == 255)
            lo, hi = np.percentile(fields[:, :, 1][core], [10, 90])
            self.assertGreater(hi - lo, 45, view)


if __name__ == "__main__":
    unittest.main()
