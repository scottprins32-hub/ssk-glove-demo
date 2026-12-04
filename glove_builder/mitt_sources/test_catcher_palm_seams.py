"""Regression checks for the photographed 044 palm and editable seam paths."""
import json
import re
import unittest

import numpy as np
from PIL import Image

from catcher_palm_seams import STUDIO, VIEW, fit_seams, restore_materials


class CatcherPalmSeams(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assets = STUDIO/'assets'
        cls.plate = np.array(Image.open(assets/f'{VIEW}.webp').convert('RGBA'))
        cls.legacy = np.array(Image.open(assets/f'{VIEW}-id.png'))[:, :, 0]
        cls.ids = np.array(Image.open(assets/f'{VIEW}-catalogue-id.png'))[:, :, 0]
        cls.layer = np.array(Image.open(assets/f'{VIEW}-seams.png'))
        cls.data = json.loads((STUDIO/'traces.json').read_text())
        cls.rows = [s for s in cls.data['shapes'] if s['view']==VIEW and s.get('palmRow')]

    def test_native_fibre_and_substrate_are_reproducible(self):
        layer, paths = fit_seams(self.plate, restore_materials(self.legacy))
        np.testing.assert_array_equal(layer, self.layer)
        self.assertEqual(paths, self.rows)

    def test_only_old_glints_change_owner(self):
        np.testing.assert_array_equal(self.ids, restore_materials(self.legacy))
        np.testing.assert_array_equal(self.ids[self.legacy!=6], self.legacy[self.legacy!=6])
        self.assertEqual(self.ids[523, 701], 1)
        self.assertEqual(self.ids[837, 546], 4)
        self.assertFalse(np.any(self.ids==6))

    def test_paired_rows_respect_openings_laces_and_binding(self):
        row, _, coverage = self.layer.transpose(2, 0, 1)
        self.assertEqual(len(self.rows), 14)
        np.testing.assert_array_equal(np.unique(row), np.arange(15))
        for index in range(1, 15):
            active = row==index
            self.assertTrue(np.all(self.ids[active]==(2 if index<=6 else 1)))
            self.assertGreater(np.count_nonzero(active & (coverage>128)), 120)
            self.assertTrue(np.all(self.plate[active, 3]>235))
        for first, second in zip(self.rows[::2], self.rows[1::2]):
            self.assertEqual(first['name'].split(' · rij')[0], second['name'].split(' · rij')[0])
            self.assertNotEqual(first['pts'], second['pts'])

    def test_tracer_exports_the_builder_paths(self):
        tracer = (STUDIO/'tracer.html').read_text()
        embedded = re.search(r'^const DATA = (.+);$', tracer, re.M).group(1)
        self.assertEqual(json.loads(embedded), self.data)


if __name__ == '__main__':
    unittest.main()
