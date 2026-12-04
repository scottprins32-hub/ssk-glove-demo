"""Regression landmarks in the unpadded PEOF535 product photographs."""
import unittest
from pathlib import Path
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1] / "glove_builder/customiser/mitt-studio/assets"
MARGIN = 24

class PhotoOwnership(unittest.TestCase):
    def assert_landmarks(self, view, expected):
        path = ASSETS / f"peof535-{view}-id.png"
        with Image.open(path) as ownership:
            for owner, points in expected.items():
                for x, y in points:
                    with self.subTest(view=view, x=x, y=y):
                        self.assertEqual(ownership.getpixel((x+MARGIN, y+MARGIN))[0], owner)

    def test_palm_letters_and_orange_web_end(self):
        self.assert_landmarks("standard-palm", {
            1: [(408,384), (450,382), (457,377)],
            9: [(206,311), (209,310), (210,314), (213,312)],
        })

    def test_laces_wrapped_over_binding(self):
        self.assert_landmarks("cross-palm", {
            3: [(141,280), (164,326), (237,448), (526,405), (525,412)],
            4: [(164,292)],
        })

    def test_loop_roots_and_crossing_lace(self):
        self.assert_landmarks("cross-back", {
            0: [(45,529), (75,522), (111,513)],
            3: [(363,158), (120,509), (133,525), (135,531)],
            11: [(495,507), (501,508), (488,535)],
            13: [(137,473), (140,469)],
        })
        with Image.open(ASSETS / "peof535-cross-back.webp") as photo:
            for (x,y),alpha in [((45,529),0), ((75,522),0), ((111,513),0), ((133,525),255)]:
                self.assertEqual(photo.getpixel((x+MARGIN,y+MARGIN))[3],alpha)

if __name__ == "__main__":
    unittest.main()
