"""Photo-space regressions for the two PEOF535 pinky-side heel assemblies."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"
PHOTO_PADDING = 24


def layer(kind, suffix):
    path = STUDIO / "assets" / f"peof535-{kind}-pinky{suffix}"
    with Image.open(path) as image:
        return np.array(image)[
            PHOTO_PADDING:-PHOTO_PADDING, PHOTO_PADDING:-PHOTO_PADDING
        ]


class PinkyHeelTest(unittest.TestCase):
    def test_both_ribbons_and_heel_have_their_own_editable_paths(self):
        landmarks = {
            "standard": [
                (129, 419, 557),
                (130, 411, 607),
                (1, 435, 672),
                (2, 425, 651),
            ],
            "cross": [
                (129, 311, 571),
                (130, 390, 598),
                (1, 360, 559),
                (2, 420, 656),
                (3, 360, 627),
            ],
        }
        shapes = json.loads((STUDIO / "traces.json").read_text())["shapes"]
        for kind, samples in landmarks.items():
            view = f"peof535-{kind}-pinky"
            rows = {
                s["piece"]: s for s in shapes if s["view"] == view and s.get("piece")
            }
            owner = layer(kind, "-id.png")[:, :, 0]
            backing = layer(kind, "-lace-base.png")
            for piece, x, y in samples:
                with self.subTest(kind=kind, piece=piece):
                    self.assertEqual(backing[y, x, 0], piece)
                    self.assertEqual(owner[y, x], 15 if piece > 128 else 3)
                    self.assertEqual(
                        rows[piece]["cat"], "pinky_loop" if piece > 128 else "laces"
                    )

    def test_photographed_shell_and_wrist_survive_the_refit(self):
        for kind, x, binding, lining in [
            ("standard", 395, (414, 672), (539, 523)),
            ("cross", 350, (440, 672), (484, 551)),
        ]:
            owner = layer(kind, "-id.png")
            self.assertTrue(np.all(owner[507:516, x, 0] == 13))
            self.assertLessEqual(abs(int(owner[510, x, 1]) - int(owner[511, x, 1])), 3)
            for role, (px, py) in [(4, binding), (5, lining)]:
                self.assertEqual(owner[py, px, 0], role)
            photo = layer(kind, ".webp")
            self.assertFalse(owner[:, :, 0][photo[:, :, 3] < 8].any())

    def test_crossings_and_exposed_free_edge(self):
        for kind, samples in {
            "standard": [(480, 640, 129, 130), (419, 611, 130, 1)],
            "cross": [(370, 591, 130, 1), (431, 639, 130, 2)],
        }.items():
            backing = layer(kind, "-lace-base.png")
            stack = layer(kind, "-lace-stack.png")
            for x, y, front, rear in samples:
                self.assertEqual(backing[y, x, 0], front)
                self.assertEqual(stack[y, x, 0], rear)
        backing = layer("standard", "-lace-base.png")
        stack = layer("standard", "-lace-stack.png")
        alpha = layer("standard", ".webp")[:, :, 3]
        for x, y in [(534, 675), (541, 690), (544, 695)]:
            self.assertTrue(0 < alpha[y, x] < 255)
            self.assertEqual(tuple(backing[y, x, :2]), (129, 0))
            self.assertEqual(stack[y, x, 0], 0)

    def test_f_cross_free_ends_remain_separate_at_the_cropped_heel(self):
        backing = layer("cross", "-lace-base.png")
        for piece, x, y in [
            (129, 370, 695),
            (129, 372, 692),
            (1, 402, 696),
            (1, 406, 698),
        ]:
            self.assertEqual(tuple(backing[y, x, :2]), (piece, 0))

    def test_leather_continues_behind_the_ribbon_roots(self):
        for kind, x, y in [("standard", 370, 535), ("cross", 303, 504)]:
            backing = layer(kind, "-lace-base.png")
            self.assertEqual(backing[y, x, 0], 129)
            self.assertEqual(backing[y, x, 1], 13)

    def test_cross_pale_cut_edge_is_carried_by_the_dark_strap(self):
        mat = layer("cross", "-id.png")
        self.assertEqual(mat[624, 445, 0], 15)
        self.assertEqual(mat[634, 445, 0], 15)
        self.assertGreater(int(mat[624, 445, 1]) - int(mat[634, 445, 1]), 100)


if __name__ == "__main__":
    unittest.main()
