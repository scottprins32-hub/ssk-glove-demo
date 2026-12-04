"""Check the distinct photo-backed zones of the SE-FB-1225."""

import unittest
import numpy as np
from PIL import Image

from build_pim_catcher_back import PAD, STUDIO, WIDTH
from build_pim_first_base_1225 import VIEW


def cell(x,y):
    return round(y*WIDTH/820)+PAD,round(x*WIDTH/820)+PAD


class PimFirstBase1225(unittest.TestCase):
    def test_openings_and_silver_badge_follow_the_photograph(self):
        image = np.asarray(Image.open(STUDIO/"assets"/(VIEW+".webp")))
        atlas = np.asarray(Image.open(STUDIO/"assets"/(VIEW+"-id.png")))
        for point in [(610,90),(524,199),(755,242)]:
            self.assertEqual(image[cell(*point)][3],0)
            self.assertEqual(atlas[cell(*point)][2],255)
        for point,role in {
            (287,562):12,(650,660):11,(300,857):22,(410,870):7,
            (395,710):5,(470,24):2,(500,38):3,(714,205):3,
        }.items():
            self.assertEqual(atlas[cell(*point)][0],role,point)

    def test_the_long_lower_tie_has_a_separate_free_tip(self):
        seat = np.asarray(Image.open(STUDIO/"assets"/(VIEW+"-lace-seat.png")))
        knot = seat[cell(676,337)]
        tip = seat[cell(778,412)]
        self.assertGreater(tip[0],0)
        self.assertEqual(tip[0],knot[0])
        self.assertEqual(seat[cell(575,275)][0],knot[0])
        self.assertEqual(tip[1],0)
