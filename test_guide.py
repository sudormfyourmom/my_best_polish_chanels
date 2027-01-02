import io
import unittest
import xml.etree.ElementTree as ET
from api.guide import generate, stations

class GuideTest(unittest.TestCase):
    def test_existing_channels_exact_mapping(self):
        mappings = stations()
        xml = '<tv>' + ''.join('<programme channel="'+k+'"><title>Test</title></programme>' for k in mappings) + '</tv>'
        root = ET.fromstring(generate(io.BytesIO(xml.encode()), {}))
        self.assertGreaterEqual(len(root.findall('channel')), len(mappings))
        self.assertEqual({p.get('channel') for p in root.findall('programme')}, {v['tvg_id'] for v in mappings.values()})
        self.assertTrue(all(p.get("channel") for p in root.findall("programme")))

    def test_missing_source_preserves_existing_guide(self):
        mappings = stations()
        first = next(iter(mappings))
        root = ET.fromstring(generate(io.BytesIO(('<tv><programme channel="'+first+'"><title>Test</title></programme></tv>').encode()), {}))
        self.assertGreaterEqual(len(root.findall('channel')), len(mappings))
        self.assertEqual(len(root.findall('programme')), 1)

    def test_channel_without_optional_logo_or_epg(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        with TemporaryDirectory() as td:
            path = Path(td)
            (path / "index.m3u").write_text('#EXTM3U\n#EXTINF:-1 tvg-id="One.pl@SD" tvg-name="One" tvg-logo="" group-title="Test",One\nhttps://example.com/one.m3u8\n#EXTINF:-1 tvg-id="Two.pl@SD" tvg-name="Two" tvg-logo="" group-title="Test",Two\nhttps://example.com/two.m3u8\n')
            xml = b'<tv><programme channel="One.pl"><title>Test</title></programme></tv>'
            with patch('api.guide.ROOT', path):
                root = ET.fromstring(generate(io.BytesIO(xml), {}, {"One.pl":{"tvg_id":"One.pl@SD","teleman":None}}))
            self.assertEqual(len(root.findall('channel')), 2)
            self.assertEqual(len(root.findall('programme')), 1)
            self.assertTrue(all(c.find('icon') is None for c in root.findall('channel')))
            self.assertIsNone(root.find('programme/icon'))

if __name__ == '__main__':
    unittest.main()
