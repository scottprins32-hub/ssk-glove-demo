"""Check the registered photograph layers exposed by moving ZPro web ties."""

import json
import unittest

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from zpro_cross_cords import BACK_LOW, BACK_TOP, STUDIO, THUMB_LEFT, THUMB_RIGHT, X_FRONT, X_UNDER


class ZproCrossCords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.shapes = json.loads((STUDIO/"traces.json").read_text())["shapes"]

    def piece(self, side, title):
        return next(row["piece"] for row in self.shapes
                    if row["view"]=="first-base-"+side and row["name"]==title)

    def layer(self, side, suffix):
        return np.asarray(Image.open(STUDIO/"assets"/("first-base-"+side+suffix)))

    def test_loose_thumb_ends_belong_to_their_knotted_ties(self):
        seat = self.layer("thumb","-cross-lace-seat.png")
        self.assertEqual(seat[271,480,0],self.piece("thumb",THUMB_LEFT))
        self.assertEqual(seat[276,553,0],self.piece("thumb",THUMB_RIGHT))
        self.assertEqual(seat[261,490,1],0)
        self.assertEqual(seat[262,564,1],0)

    def test_each_palm_crown_loop_keeps_its_cap(self):
        seat = self.layer("palm","-cross-lace-seat.png")
        third = self.piece("palm","Kroon · derde lus")
        fourth = self.piece("palm","Kroon · vierde lus")
        self.assertEqual(seat[177,160,0],third)
        self.assertEqual(seat[164,175,0],third)
        self.assertEqual(seat[153,205,0],fourth)
        self.assertEqual(seat[134,242,0],fourth)

    def test_front_lifts_keep_the_covered_stationary_cords(self):
        for side in ("back","thumb"):
            with self.subTest(side=side):
                seat = self.layer(side,"-cross-lace-seat.png")
                stack = self.layer(side,"-cross-lace-stack.png")
                front, rear = (self.piece(side,title) for title in (X_FRONT,X_UNDER))
                covered = (seat[:,:,0]==front)&(stack[:,:,0]==rear)
                self.assertGreater(np.count_nonzero(covered),50)
                self.assertTrue(np.all(seat[covered,1]==20))
        seat = self.layer("back","-cross-lace-seat.png")
        stack = self.layer("back","-cross-lace-stack.png")
        self.assertEqual(seat[437,735,0],self.piece("back",BACK_TOP))
        self.assertEqual(stack[437,735,0],seat[456,729,0])
        self.assertGreater(stack[437,735,0],0)
        self.assertGreater(np.count_nonzero((seat[:,:,0]==self.piece("back",BACK_LOW))&
                                             (stack[:,:,0]==seat[530,699,0])&(stack[:,:,0]>0)),50)

    def test_lifting_the_long_ties_preserves_leather_and_real_openings(self):
        for side,title in (("back",BACK_TOP),("back",BACK_LOW),("thumb",THUMB_LEFT),("thumb",THUMB_RIGHT)):
            with self.subTest(side=side,title=title):
                photo = self.layer(side,".webp")
                seat = self.layer(side,"-cross-lace-seat.png")
                stack = self.layer(side,"-cross-lace-stack.png")
                opaque = photo[:,:,3]>=128
                lifted = (seat[:,:,0]==self.piece(side,title))&opaque&(stack[:,:,0]==0)&(seat[:,:,1]==0)
                if title!=BACK_LOW:
                    self.assertGreater(np.count_nonzero(lifted),0)
                components,_ = ndi.label(~opaque|lifted,structure=np.ones((3,3),bool))
                self.assertTrue(set(np.unique(components[lifted])).issubset(np.unique(components[~opaque])))
