"""Keep the new stitch fibres separate from the laces and the outline."""

import unittest
import numpy as np
from PIL import Image

from catcher_3300_palm_stitch import STUDIO, VIEW


class Catcher3300PalmStitch(unittest.TestCase):
    def test_refit_changes_only_web_and_palm_thread_faces(self):
        def read(suffix):
            return np.asarray(Image.open(STUDIO/"assets"/(VIEW+suffix)))
        previous = read("-id.png")
        current = read("-stitch-refit-id.png")
        pixels = (current[:,:,0]==6)&(previous[:,:,0]!=6)
        crease = (previous[:,:,0]==6)&(current[:,:,0]!=6)
        self.assertTrue(np.all(current[:,:,0][crease]==2))
        self.assertGreater(np.count_nonzero(crease),75)
        pieces = read("-stitch-refit-pieces.png")
        thread = read("-stitch-refit-thread.png")
        self.assertTrue(np.all(np.isin(previous[:,:,0][pixels],[2,24])))
        self.assertTrue(np.all(current[:,:,0][pixels]==6))
        self.assertTrue(np.all(thread[:,:,0][pixels]==previous[:,:,0][pixels]))
        self.assertTrue(np.all(thread[:,:,2][pixels]>0))
        self.assertTrue(np.array_equal(pixels,np.any(pieces[:,:,:2]>0,axis=2)))
        self.assertTrue(all(np.count_nonzero(pixels & (previous[:,:,0]==role))>500 for role in (2,24)))
