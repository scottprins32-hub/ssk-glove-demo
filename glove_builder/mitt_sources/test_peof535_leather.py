"""Photo and field ownership regressions for the two PEOF535 leather finishes."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"


def load(stem, suffix):
    return np.asarray(Image.open(ASSETS / (stem + suffix)))


class PeofLeather(unittest.TestCase):
    def test_only_shell_and_web_have_a_light_field_in_all_eight_views(self):
        for kind in ("cross", "standard"):
            for side in ("back", "palm", "thumb", "pinky"):
                stem = f"peof535-{kind}-{side}"
                with self.subTest(view=stem):
                    light = load(stem, "-leather-light.webp")
                    owner = load(stem, "-id.png")[:, :, 0].copy()
                    if (ASSETS / (stem + "-thread.png")).exists():
                        thread = load(stem, "-thread.png")
                        painted = thread[:, :, 2] > 0
                        owner[painted] = thread[:, :, 0][painted]
                    shell = np.isin(owner, [1, 2, 9, 10, 11, 12, 13]) & (
                        load(stem, ".webp")[:, :, 3] > 0
                    )
                    np.testing.assert_array_equal(light[:, :, 0] > 0, shell)
                    self.assertFalse(light[~shell].any())

    def test_continuous_black_wrist_and_top_roll_have_one_donor_each(self):
        for side, coords, expected in [
            ("back", [(186, 565), (187, 565)], 12),
            ("palm", [(325, 93), (326, 93)], 2),
        ]:
            stem = "peof535-cross-" + side
            ids, light = load(stem, "-id.png"), load(stem, "-leather-light.webp")
            for x, y in coords:
                self.assertEqual(ids[y, x, 0], expected)
                self.assertEqual(light[y, x, 2], 15)

    def test_lower_rail_and_thread_rows_match_their_catalogue_fields(self):
        palm = load("peof535-cross-palm", "-id.png")[:, :, 0]
        self.assertEqual(palm[322, 300], 1)
        self.assertEqual(load("peof535-cross-back", "-id.png")[235, 442, 0], 1)
        self.assertEqual(palm[93, 326], 2)
        for y in (172, 181, 203, 213):
            self.assertEqual(palm[y, 193], 6)
        self.assertEqual(palm[526, 437], 1)  # heel emboss
        self.assertEqual(palm[345, 565], 3)  # amber underside of the return

    def test_pocket_seats_and_tracer_agree_on_all_21_returns(self):
        ids = load("peof535-cross-palm", "-id.png")[:, :, 0]
        seats = load("peof535-cross-palm", "-pocket-seat.webp")
        active = (seats[:, :, 0] > 0) & (seats[:, :, 0] < 128)
        collar = seats[:, :, 0] >= 128
        self.assertTrue((ids[collar] == 1).all())
        self.assertEqual(ids[539, 397], 1)
        self.assertTrue((ids[active] == 3).all())
        self.assertTrue((seats[:, :, 1:][active] > 0).all())
        shapes = json.loads((ASSETS.parent / "traces.json").read_text())["shapes"]
        cords = [
            s
            for s in shapes
            if s["view"] == "peof535-cross-palm"
            and s["cat"] == "laces"
            and s.get("piece")
        ]
        self.assertSetEqual({s["piece"] for s in cords}, set(range(1, 22)))
        self.assertSetEqual(
            {s["piece"] for s in cords}, set(np.unique(seats[:, :, 0][active]))
        )
        for cord in cords:
            x, y = np.int32(cord["pts"]).T
            self.assertTrue(np.all(seats[y, x, 0] == cord["piece"]))
