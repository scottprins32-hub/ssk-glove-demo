"""The pale-dye transfer addresses exposed leather and seats under removable laces."""
import unittest

import numpy as np

from peof535_pale_pocket import ASSETS, STEM, WHITE_ANCHOR, read


class PalePocket(unittest.TestCase):
    def test_white_light_cannot_change_web_thread_and_true_openings(self):
        field=read(ASSETS,STEM,'-pale-light.webp')
        photo=read(ASSETS,STEM,'.webp')
        owner=read(ASSETS,STEM,'-id.png')[:,:,0]
        rim=read(ASSETS,STEM,'-pocket-rim.webp')[:,:,0]
        seat=read(ASSETS,STEM,'-pocket-seat.webp')[:,:,0]
        active=field[:,:,0]>0
        expected=((owner==1)|(rim>0)|((seat>0)&(seat<128)))&(photo[:,:,3]>0)
        np.testing.assert_array_equal(active,expected)
        self.assertTrue(np.all(field[active,2]==WHITE_ANCHOR))
        self.assertFalse(field[~active].any())

    def test_broad_light_keeps_depth_when_black_donor_gloss_is_compressed(self):
        field=read(ASSETS,STEM,'-pale-light.webp')
        owner=read(ASSETS,STEM,'-id.png')[:,:,0]
        near=np.s_[178:290,432:580]
        bottom=np.s_[490:647,381:588]
        diffuse=field[:,:,0]
        upper=np.median(diffuse[near][owner[near]==1])
        heel=np.median(diffuse[bottom][owner[bottom]==1])
        self.assertGreater(heel-upper,10)
        before=read(ASSETS,STEM,'-leather-light.webp')
        grain=np.abs(field[:,:,1].astype(float)-128)
        prior=np.abs(before[:,:,1].astype(float)-128)
        lower=owner[bottom]==1
        self.assertLess(np.percentile(grain[bottom][lower],90),.75*np.percentile(prior[bottom][lower],90))
