import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from api.live import handler


class Routes(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, path, method="GET"):
        client = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        self.addCleanup(client.close)
        client.request(method, path, headers={"Host": "example.vercel.app"})
        return client.getresponse()

    def test_playlist(self):
        for path in ("/", "/playlist.m3u", "/api/live?channel=playlist"):
            body = self.request(path).read().decode()
            self.assertEqual(body.count("#EXTINF:"), 8)
            for name in ("tvp1", "tvp2"):
                self.assertIn("https://example.vercel.app/" + name + "\n", body)
            self.assertNotIn("127.0.0.1", body)

    @patch("tvp.stream", return_value="https://cdn.tvp.pl/live.m3u8")
    def test_redirect(self, stream):
        for name, channel in (("tvp1", 399697), ("tvp2", 399698)):
            for path in ("/" + name, "/api/live?channel=" + name):
                response = self.request(path, "HEAD")
                self.assertEqual(response.status, 302)
                self.assertEqual(response.getheader("Location"), stream.return_value)
                self.assertEqual(response.getheader("Cache-Control"), "no-store")
                stream.assert_called_with(channel)
        self.assertEqual(self.request("/other").status, 404)

    @patch("tvp.stream", side_effect=TimeoutError)
    def test_timeout(self, stream):
        for name in ("tvp1", "tvp2"):
            response = self.request("/" + name)
            self.assertEqual(response.status, 302)
            self.assertIn(name, response.getheader("Location"))
        with patch("api.live.entries", return_value=[]):
            self.assertEqual(self.request("/tvp2").status, 502)
