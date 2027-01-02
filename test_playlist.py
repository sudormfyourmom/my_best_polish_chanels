import unittest
from api.live import PLAYLIST
import re

class PlaylistTest(unittest.TestCase):
    def test_channels_and_unique_ids(self):
        text = PLAYLIST.read_text()
        ids = re.findall(r'tvg-id="([^"]+)"', text)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(text.startswith('#EXTM3U'))
        self.assertEqual(len(ids),len(re.findall(r'^#EXTINF:',text,re.M)))
        self.assertNotIn('group-title="TVP"', text)

if __name__ == '__main__':
    unittest.main()
