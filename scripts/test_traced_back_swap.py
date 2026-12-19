"""The traced back's layers for other webs are current with Scott's trace."""
import json, subprocess, sys, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
class TracedBackSwap(unittest.TestCase):
    def test_layers_are_derived_from_the_trace(self):
        done = subprocess.run([sys.executable, 'scripts/derive_traced_back_swap.py', '--check'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
    def test_index_welt_reaches_the_same_lace_on_every_web(self):
        from PIL import Image
        app = ROOT / 'glove_builder/customiser'
        meta = json.loads((app / 'assets/glove-data.json').read_text())
        trace = meta['nativeBackTrace']
        def alpha(layer):
            with Image.open(app / meta['assets'][layer]) as image:
                return image.getchannel('A')
        # The top lace belongs to the finger. A web swap must preserve its silhouette.
        native = alpha(trace['assets']['laces'])
        swapped = alpha(trace['swapAssets']['laces'])
        tip = (520, 10, 620, 55)
        self.assertEqual(native.crop(tip).tobytes(), swapped.crop(tip).tobytes())
        self.assertNotIn('welting', trace['swapAssets'])
        welt = alpha(trace['assets']['welting'])
        for x in range(547, 559):
            self.assertGreater(native.getpixel((x, 31)), 200)
            self.assertGreater(welt.getpixel((x, 32)), 128)
            self.assertGreater(welt.getpixel((x, 33)), 128)

    def test_every_swap_layer_is_registered_with_a_box(self):
        meta = json.loads((ROOT / 'glove_builder/customiser/assets/glove-data.json').read_text()); trace = meta['nativeBackTrace']
        self.assertEqual(set(trace['swapAssets']), {'back2', 'back3', 'laces', 'palm', 'stitching'})
        for role, key in trace['swapAssets'].items():
            self.assertIn(role, trace['assets']); self.assertTrue((ROOT / 'glove_builder/customiser' / meta['assets'][key]).exists())
            self.assertEqual(len(trace['bbox'][key]), 4)
if __name__ == '__main__': unittest.main()
