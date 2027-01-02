import io
import unittest
import xml.etree.ElementTree as ET
from api.guide import generate, stations

class GuideTest(unittest.TestCase):
    def test_existing_channels_exact_mapping(self):
        mappings = stations()
        xml = '<tv>' + ''.join('<programme channel="'+k+'"><title>Test</title></programme>' for k in mappings) + '</tv>'
        root = ET.fromstring(generate(io.BytesIO(xml.encode()), {}))
        self.assertEqual(len(root.findall('channel')), len(mappings))
        self.assertEqual({p.get('channel') for p in root.findall('programme')}, {v['tvg_id'] for v in mappings.values()})
        self.assertTrue(all(p.find('icon') is not None for p in root.findall('programme')))

    def test_missing_source_preserves_existing_guide(self):
        mappings = stations()
        first = next(iter(mappings))
        root = ET.fromstring(generate(io.BytesIO(('<tv><programme channel="'+first+'"><title>Test</title></programme></tv>').encode()), {}))
        self.assertEqual(len(root.findall('channel')), len(mappings))
        self.assertEqual(len(root.findall('programme')), 1)

if __name__ == '__main__':
    unittest.main()
