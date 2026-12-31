"""Vercel entry point for the playlist and live TVP redirects."""
import re
from urllib.parse import parse_qs, urlsplit

from tvp import Handler


class handler(Handler):
    def route(self):
        request = urlsplit(self.path)
        if request.path in ("/api/live", "/api/live.py", "/api"):
            name = parse_qs(request.query).get("channel", ["playlist"])[0]
            return "/index.m3u" if name == "playlist" else "/" + name
        return request.path

    def origin(self):
        host = self.headers.get("Host", "")
        if not re.fullmatch(r"[a-zA-Z0-9.-]+(:[0-9]{1,5})?", host):
            raise ValueError("Invalid host")
        return "https://" + host
