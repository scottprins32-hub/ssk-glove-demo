"""Check physical ownership of the wrist strap in each ZPro camera."""

import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from zpro_wrist_strap import BADGE, BELT

ASSETS = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio" / "assets"


class ZproWristStrap(unittest.TestCase):
    def test_strap_preserves_its_dye_origin_and_protects_the_logo_and_rim(self):
        samples = {
            "back": ((539,785),(403,883),(449,710,4)),
            "thumb": ((114,555),(128,467),(193,426,4)),
            "pinky": ((848,525),(828,468),(806,529,3)),
        }
        for side,(leather,silver,trim) in samples.items():
            with self.subTest(side=side):
                field = np.asarray(Image.open(ASSETS/f"first-base-{side}-parts.png"))
                roles = field[:,:,0]
                x,y = leather
                self.assertEqual(roles[y,x],BELT)
                self.assertTrue(np.all(np.isin(field[:,:,1][roles==BELT],[1,8,10,11,12])))
                self.assertTrue(np.any(np.isin(field[:,:,1][roles==BELT],[11,12])))
                x,y = silver
                self.assertEqual(roles[y,x],BADGE)
                self.assertEqual(field[y,x,1],BADGE)
                x,y,role = trim
                self.assertEqual(roles[y,x],role)
