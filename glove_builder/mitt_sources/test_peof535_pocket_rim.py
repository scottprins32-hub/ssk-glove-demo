"""Protect true apertures and the underlying tracers at the F-Cross pocket rim."""
import unittest

import numpy as np
from peof535_cross_palm_back import pocket_components
from peof535_pocket_rim import ASSETS, BINDING, LACE, PALM, load


class F_CrossPocketRim(unittest.TestCase):
    def test_blending_uses_photographed_trim_owners_and_leaves_openings_intact(self):
        edge=load('-pocket-rim.webp',ASSETS)
        seat=load('-pocket-rim-light.webp',ASSETS)
        image=load('.webp',ASSETS)
        owner=load('-id.png',ASSETS)[:,:,0]
        active=edge[:,:,0]>0
        self.assertGreater(np.count_nonzero(active),10000)
        self.assertTrue(np.all(image[:,:,3][active]>=238))
        self.assertTrue(np.all(np.isin(owner[active],[PALM,LACE,BINDING])))
        self.assertFalse(seat[~active].any())
        ids=edge[:,:,0][active]
        y,x=np.where(active)
        position=seat[:,:,2][active].astype(np.int32)
        from_x=x+(position&15)-8
        from_y=y+(position>>4)-8
        self.assertTrue(np.all(abs(from_x-x)<=5))
        self.assertTrue(np.all(abs(from_y-y)<=5))
        np.testing.assert_array_equal(owner[from_y,from_x],np.where(ids>16,LACE,ids))
        named=ids>16
        actual=pocket_components(owner)[from_y,from_x]
        np.testing.assert_array_equal(actual[named],ids[named]-16)
        np.testing.assert_array_equal(np.unique(actual[named]),np.arange(1,22))

    def test_reflected_points_at_trim_and_web_keep_lower_grain_than_the_lace(self):
        seat=load('-pocket-rim-light.webp',ASSETS)
        former=load('-leather-light.webp',ASSETS)
        for x,y in ((471,135),(390,212)):
            with self.subTest(x=x,y=y):
                self.assertGreater(int(seat[y,x,0]),0)
                self.assertLess(int(seat[y,x,1]),int(former[y,x,1])-30)
