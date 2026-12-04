"""Protect the distinct F-Cross web pieces while transferring exposure."""
import unittest

import numpy as np
from peof535_cross_palm_back import crossbar_thread, dorsal_web_crown
from peof535_pale_web import ASSETS, VIEWS, read


class PaleWeb(unittest.TestCase):
    def test_support_follows_only_the_two_web_leathers(self):
        for side in VIEWS:
            with self.subTest(side=side):
                stem=f'peof535-cross-{side}'
                field=read(ASSETS,stem,'-pale-web-light.webp')
                photo=read(ASSETS,stem,'.webp')
                owner=read(ASSETS,stem,'-id.png')[:,:,0].copy()
                if (ASSETS/(stem+'-thread.png')).exists():
                    thread=read(ASSETS,stem,'-thread.png')
                    stitch=thread[:,:,2]>0
                    owner[stitch]=thread[:,:,0][stitch]
                live=np.isin(owner,[2,9])&(photo[:,:,3]>0)
                np.testing.assert_array_equal(field[:,:,0]>0,live)
                np.testing.assert_array_equal(field[live,2],owner[live])
                self.assertFalse(field[~live].any())
                self.assertGreater(np.ptp(field[live,0]),22)

    def test_photographed_crown_and_crossbar_stitches_stay_separate(self):
        back='peof535-cross-back'
        image=read(ASSETS,back,'.webp')
        owner=read(ASSETS,back,'-id.png')[:,:,0]
        self.assertEqual(int(owner[121,537]),2)
        self.assertEqual(int(owner[154,567]),9)
        self.assertEqual(int(owner[65,451]),3)
        reread=owner.copy()
        dorsal_web_crown(image[:,:,:3],image[:,:,3],reread)
        np.testing.assert_array_equal(reread,owner)
        palm='peof535-cross-palm'
        ids=read(ASSETS,palm,'-id.png')[:,:,0]
        layer=read(ASSETS,palm,'-thread.png')
        visible=layer[:,:,2]>0
        self.assertGreater(np.count_nonzero(visible),800)
        self.assertTrue(np.all(ids[visible]==6))
        self.assertTrue(np.all(layer[visible,0]==9))
