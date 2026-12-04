"""Check 1300 photographic cutouts and the independent zones."""

import unittest
import numpy as np
from PIL import Image

from build_pim_catcher_back import PAD, STUDIO, WIDTH
from build_pim_first_base_1300 import VIEW


def cell(x,y):
    return round(y*WIDTH/820)+PAD,round(x*WIDTH/820)+PAD


class PimFirstBase1300(unittest.TestCase):
    def test_web_windows_and_separate_leather_panels(self):
        image = np.asarray(Image.open(STUDIO/"assets"/(VIEW+".webp")))
        atlas = np.asarray(Image.open(STUDIO/"assets"/(VIEW+"-id.png")))
        for point in [(624,136),(530,231),(610,283),(538,409)]:
            self.assertEqual(image[cell(*point)][3],0)
            self.assertEqual(atlas[cell(*point)][2],255)
        for point,role in {
            (396,704):12,(401,604):10,(560,807):11,(371,985):22,
            (400,1020):7,(341,993):22,(583,760):6,
        }.items():
            self.assertEqual(atlas[cell(*point)][0],role)

    def test_each_knot_has_a_distinct_free_tip(self):
        seat = np.asarray(Image.open(STUDIO/"assets"/(VIEW+"-lace-seat.png")))
        upper,lower = (seat[cell(*point)] for point in [(785,517),(758,602)])
        self.assertNotEqual(upper[0],lower[0])
        self.assertGreater(upper[0],0)
        self.assertGreater(lower[0],0)
        self.assertEqual((upper[1],lower[1]),(0,0))
