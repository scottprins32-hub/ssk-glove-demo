"""Verify the photographed joins used when lifting the loose 3300 web tie."""

import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from catcher_3300_cords import LOOSE, VIEW
from catcher_3350_cords import LACE, PAD, SCALE

STUDIO = Path(__file__).resolve().parents[1] / "customiser" / "mitt-studio"


class Catcher3300Cords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def asset(suffix):
            return np.asarray(Image.open(STUDIO/"assets"/(VIEW+suffix)))

        cls.photo = asset(".webp")
        cls.native = asset("-id.png")
        cls.seat = asset("-lace-seat.png")
        cls.stack = asset("-lace-stack.png")
        cls.traces = [
            row for row in json.loads((STUDIO/"traces.json").read_text())["shapes"]
            if row["view"]==VIEW and row["cat"]=="laces"
        ]
        cls.loose = next(row["piece"] for row in cls.traces if row["name"]==LOOSE)

    def test_loose_knot_and_both_joins_share_the_editable_face(self):
        for x,y in [(681,62),(702,103),(795,236),(849,255),(843,269),(866,308),(923,392),(942,414)]:
            i,j = round(x*SCALE)+PAD, round(y*SCALE)+PAD
            with self.subTest(x=x,y=y):
                self.assertEqual(self.seat[j,i,0],self.loose)
                self.assertEqual(self.seat[j,i,1],2)  # the surrounding web leather
        assigned = self.seat[:,:,0][self.native[:,:,0]==LACE]
        self.assertEqual(set(assigned),{row["piece"] for row in self.traces})
        overlap = self.stack[:,:,0]>0
        self.assertTrue(overlap.any())
        self.assertTrue(np.all(self.seat[:,:,0][overlap]==self.loose))

    def test_lifting_the_loose_tie_does_not_open_an_interior_web_hole(self):
        opaque = self.photo[:,:,3]>=128
        removed = (self.seat[:,:,0]==self.loose)&(self.seat[:,:,1]==0)&opaque
        open_after = ndi.binary_fill_holes(opaque&~removed)&removed
        self.assertFalse(open_after.any())
        # The real opening already visible just above the crossbars stays clear.
        i,j = round(688*SCALE)+PAD, round(122*SCALE)+PAD
        self.assertEqual(self.photo[j,i,3],0)
        self.assertEqual(self.seat[j,i,1],0)
