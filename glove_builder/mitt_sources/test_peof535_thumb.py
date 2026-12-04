"""Regression checks in native photo coordinates for the PEOF535 First Mitt thumb."""
import json
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

STUDIO = Path(__file__).resolve().parents[1] / 'customiser' / 'mitt-studio'
VIEW = 'peof535-standard-thumb'
PAD = 24


def layer(extension):
    with Image.open(STUDIO / 'assets' / (VIEW + extension)) as image:
        return np.array(image)[PAD:-PAD, PAD:-PAD]


class ThumbLacesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.material = layer('-id.png')
        cls.photo = layer('.webp')
        cls.backing = layer('-lace-base.png')
        cls.stack = layer('-lace-stack.png')
        cls.thread = layer('-thread.png')
        cls.traces = [s for s in json.loads((STUDIO / 'traces.json').read_text())['shapes']
                      if s['view'] == VIEW]

    def test_selectable_returns_match_photograph(self):
        names = {s['name']: s.get('piece') for s in self.traces if s['cat'] == 'laces'}
        for name, x, y in [('bovenste lus', 220, 74), ('zijlus 1', 180, 142),
                           ('zijlus 2', 168, 169), ('zijlus 3', 160, 188)]:
            self.assertEqual(self.backing[y, x, 0], names['Buitenrand · ' + name])
            self.assertEqual(self.material[y, x, 0], 3)

    def test_cyan_reflection_stays_on_the_silver_cord(self):
        for x, y in [(454, 560), (456, 560), (458, 560), (460, 558)]:
            self.assertEqual(self.material[y, x, 0], 3)
            self.assertEqual(self.backing[y, x, 1], 0)  # Free end has air behind it.

    def test_wrist_gap_and_crossing(self):
        for x, y in [(441, 592), (449, 605)]:
            self.assertEqual(self.photo[y, x, 3], 0)
            self.assertEqual(self.material[y, x, 0], 0)
        ribbons = {s['name']: s['piece'] for s in self.traces if s.get('piece') and s['cat'] == 'thumb_loop'}
        for x, y in [(447, 613), (441, 621), (438, 627)]:
            self.assertEqual(self.backing[y, x, 0], ribbons['Duimlus · voorste lint'])
            self.assertEqual(self.stack[y, x, 0], ribbons['Duimlus · achterste lint'])
            self.assertEqual(self.backing[y, x, 1], 0)

    def test_front_cords_occlude_the_thread(self):
        pieces = self.backing[:, :, 0]
        self.assertFalse(self.thread[:, :, 2][pieces > 0].any())
        self.assertTrue(((self.thread[:, :, 0] == 10) & (self.thread[:, :, 2] > 128)).any())


if __name__ == '__main__':
    unittest.main()
