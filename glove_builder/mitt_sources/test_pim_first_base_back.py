"""Check the registered zones and openings in the SE-FB-1250 photograph."""

import json
import unittest

import numpy as np
from PIL import Image

from build_pim_catcher_back import PAD, WIDTH
from build_pim_first_base_back import BACK1, BACK2, BACK3, BELT, BINDING, LACE, LINING, LOGO, STUDIO, VIEW, WEB


def cell(x,y):
    return round(y*WIDTH/820)+PAD,round(x*WIDTH/820)+PAD


class PimFirstBaseBack(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def read(suffix):
            return np.asarray(Image.open(STUDIO/"assets"/(VIEW+suffix)))
        cls.photo = read(".webp")
        cls.material = read("-id.png")
        cls.seat = read("-lace-seat.png")
        cls.stack = read("-lace-stack.png")
        data = json.loads((STUDIO/"traces.json").read_text())
        cls.rows = [row for row in data["shapes"] if row["view"]==VIEW]

    def test_six_photographed_gaps_are_transparent(self):
        for x,y in ((610,127),(533,174),(566,267),(470,225),(568,443),(95,480)):
            with self.subTest(x=x,y=y):
                self.assertEqual(self.photo[cell(x,y)][3],0)
                self.assertEqual(self.material[cell(x,y)][2],255)
        self.assertEqual(sum(row["cat"]=="opening" for row in self.rows),6)
        self.assertEqual(self.photo[cell(376,969)][3],255)

    def test_back_panels_trim_and_badge_have_independent_ownership(self):
        regions = {
            BACK1:(533,694),BACK2:(552,730),BACK3:(368,645),BELT:(356,929),
            BINDING:(385,780),LINING:(340,803),LOGO:(376,969),
            LACE:(300,56),WEB:(574,389),
        }
        for role,(x,y) in regions.items():
            with self.subTest(role=role):
                self.assertEqual(self.material[cell(x,y)][0],role)

    def test_crown_and_web_are_separate_editable_veter_parts(self):
        by_name = {row["name"]:row["piece"] for row in self.rows if row["cat"]=="laces"}
        self.assertEqual(self.seat[cell(300,56)][0],by_name["Kroon · veteruiteinde boven"])
        self.assertEqual(self.seat[cell(465,252)][0],by_name["Webrand links · vierde lus"])
        self.assertEqual(self.seat[cell(433,331)][0],by_name["Webrand links · zesde lus"])
        side = by_name["Buitenrand · afhangend veteruiteinde"]
        self.assertEqual(self.seat[cell(72,490)][0],side)
        self.assertEqual(self.material[cell(72,490)][0],LACE)
        for title,point in (("Web · lange veter met knoop",(785,501)),
                            ("Webvoet · lange veter met knoop",(732,636))):
            with self.subTest(tie=title):
                sample = self.seat[cell(*point)]
                self.assertEqual(sample[0],by_name[title])
                self.assertEqual(sample[1],0)
        front, rear = (by_name[name] for name in (
            "Webvoet · lange veter met knoop","Webrand links · doorlopende veter"))
        overlap = (self.seat[:,:,0]==front)&(self.stack[:,:,0]==rear)
        self.assertGreater(np.count_nonzero(overlap),100)
