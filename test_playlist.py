import unittest
from api.live import PLAYLIST
from api.guide import stations
import re

class PlaylistTest(unittest.TestCase):
    def test_channels_and_matching_epg(self):
        text = PLAYLIST.read_text()
        ids = re.findall(r'tvg-id="([^"]+)"', text)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue({"TVN.pl@SD","TVN7.pl@SD","TVN24.pl@SD","TVNTurbo.pl@SD","Polsat.pl@SD","PolsatNews.pl@SD"}.issubset(ids))
        self.assertTrue({x["tvg_id"] for x in stations().values()}.issubset(ids))
        self.assertNotIn('group-title="TVP"', text)

if __name__ == '__main__':
    unittest.main()
