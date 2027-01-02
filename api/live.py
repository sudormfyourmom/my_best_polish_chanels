"""Udostępnia statyczną playlistę bez pobierania strumieni."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path

PLAYLIST = Path(__file__).resolve().parents[1] / "index.m3u"

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            body = PLAYLIST.read_bytes()
        except OSError:
            self.send_error(503, "Playlista chwilowo niedostepna")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8")
        self.send_header("Cache-Control", "public, s-maxage=300")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_HEAD = do_GET
