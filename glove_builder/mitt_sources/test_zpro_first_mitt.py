"""Regression checks for the optional photographic mount, including legacy edges."""
import unittest
import numpy as np
from zpro_first_mitt import MOUNTS, read


class FirstMittStudy(unittest.TestCase):
    def test_silhouette_and_surrounding_shell_are_exact(self):
        for side in MOUNTS:
            with self.subTest(side=side):
                previous='first-base-standard-'+side
                fitted='first-base-fit-'+side
                original=read(previous,'.webp')
                plate=read(fitted,'.webp')
                owners=read(previous,'-id.png')
                shared=owners[:,:,2]<128
                np.testing.assert_array_equal(original[:,:,3],plate[:,:,3])
                np.testing.assert_array_equal(original[shared],plate[shared])
                np.testing.assert_array_equal(owners[shared],read(fitted,'-id.png')[shared])

    def test_every_liftable_lace_has_a_lit_substrate(self):
        for side in MOUNTS:
            with self.subTest(side=side):
                fitted='first-base-fit-'+side
                cord=read(fitted,'-cord.webp')
                visible=cord[:,:,1]>0
                self.assertEqual(bool(visible.any()),side!='palm')
                self.assertTrue(np.all(np.isin(cord[:,:,0][visible],[1,2,9])))
                self.assertTrue(np.all(read(fitted,'-leather-light.webp')[:,:,0][visible]>0))
                self.assertTrue(np.all(read(fitted,'-thread.png')[:,:,2][cord[:,:,1]>=128]==0))
