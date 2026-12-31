"""Vercel entry point for the playlist and live TVP redirects."""
import re
from urllib.parse import parse_qs, urlsplit

from tvp import Handler, entries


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

    def unavailable(self, path, reason):
        # Only use the existing source for this channel in the bundled list.
        lines = entries()
        for meta, url in zip(lines, lines[1:]):
            if meta.startswith("#EXTINF:") and meta.endswith("," + path[1:].upper()):
                if urlsplit(url).scheme in ("http", "https"):
                    self.log_message("Using playlist fallback for %s (%s)", path, reason)
                    self.send_response(302)
                    self.send_header("Location", url)
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
        return super().unavailable(path, reason)
