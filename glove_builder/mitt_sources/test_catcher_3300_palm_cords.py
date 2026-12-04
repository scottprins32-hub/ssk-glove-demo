"""Verify the photographic palm backing when active lace contours are lifted."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_3300_palm_cords import VIEW, WEB_ANCHOR

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"


class Catcher3300PalmCords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def asset(suffix):
            return np.asarray(Image.open(STUDIO/"assets"/(VIEW+suffix)))

        cls.photo = asset(".webp")
        cls.material = asset("-id.png")
        cls.seat = asset("-lace-seat.png")
        cls.stack = asset("-lace-stack.png")
        cls.parts = {
            row["name"]:row["piece"]
            for row in json.loads((STUDIO/"traces.json").read_text())["shapes"]
            if row["view"]==VIEW and row["cat"]=="laces"
        }

    def test_crown_loops_reveal_web_leather_instead_of_the_palm_dye(self):
        for title,piece in self.parts.items():
            if not title.startswith("Kroon · lus "):
                continue
            lower = self.seat[:,:,1][self.seat[:,:,0]==piece]
            self.assertIn(2,lower)
            self.assertTrue(np.all(np.isin(lower,[0,2])))

    def test_folds_keep_an_underlying_cord_and_the_three_existing_apertures(self):
        material = self.material
        apertures = (material[:,:,0]==0)&(material[:,:,2]==255)
        self.assertEqual(ndi.label(apertures)[1],3)
        beneath = self.stack[:,:,0]==self.parts[WEB_ANCHOR]
        self.assertTrue(beneath.any())
        self.assertTrue(np.all(self.seat[:,:,0][beneath]!=self.parts[WEB_ANCHOR]))
        opaque = self.photo[:,:,3]>=128
        for title,piece in self.parts.items():
            if " · vervolg " in title:
                continue
            with self.subTest(title=title):
                removed = (self.seat[:,:,0]==piece)&(self.seat[:,:,1]==0)&opaque
                if removed.any():
                    self.assertFalse((ndi.binary_fill_holes(opaque&~removed)&removed).any())
