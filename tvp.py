"""Serve a local M3U with fresh TVP VOD URLs at channel selection time."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

CHANNELS = {"/tvp1": 399697, "/tvp2": 399698}
BASE = "http://127.0.0.1:8787"


def entries():
    lines = Path(__file__).with_name("index.m3u").read_text(encoding="utf-8").splitlines()
    return lines


def playlist(base=BASE):
    lines = entries()
    for i, line in enumerate(lines):
        path = "/" + line.rsplit(",", 1)[-1].lower()
        if line.startswith("#EXTINF:") and path in CHANNELS:
            lines[i + 1] = base + path
    return ("\n".join(lines) + "\n").encode()


def stream(channel):
    api = f"https://vod.tvp.pl/api/products/{channel}/videos/playlist?platform=BROWSER&videoType=LIVE"
    with urlopen(api, timeout=12) as response:
        data = json.load(response)
        if not (data.get("sources") or {}).get("HLS"):
            raise LookupError("No HLS source")
        url = data["sources"]["HLS"][0]["src"]
    parsed = urlsplit(url)
    if not url.isascii() or any(ord(c) < 33 or ord(c) == 127 for c in url):
        raise ValueError("Invalid TVP URL")
    if parsed.scheme != "https" or not (parsed.hostname or "").endswith(".tvp.pl"):
        raise ValueError("Unexpected TVP host")
    return url


class Handler(BaseHTTPRequestHandler):
    def route(self):
        return urlsplit(self.path).path

    def origin(self):
        return BASE

    def unavailable(self, path, reason):
        return self.send_error(502, reason)

    def do_GET(self):
        path = self.route()
        if path in ("/", "/playlist.m3u", "/index.m3u"):
            try:
                body = playlist(self.origin())
            except ValueError:
                return self.send_error(400, "Invalid host")
            self.send_response(200)
            self.send_header("Content-Type", "audio/x-mpegurl")
        elif path in CHANNELS:
            try:
                url = stream(CHANNELS[path])
            except HTTPError as exc:
                return self.unavailable(path, f"TVP API returned HTTP {exc.code}")
            except URLError as exc:
                return self.unavailable(path, "TVP connection failed: " + type(exc.reason).__name__)
            except LookupError:
                return self.unavailable(path, "TVP did not offer an HLS source")
            except json.JSONDecodeError:
                return self.unavailable(path, "Invalid JSON from TVP")
            except ValueError:
                return self.unavailable(path, "Unexpected TVP playback URL")
            except (AttributeError, OSError, TypeError):
                return self.unavailable(path, "No TVP stream available")
            self.send_response(302)
            self.send_header("Location", url)
            body = b""
        else:
            return self.send_error(404)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_HEAD = do_GET


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 8787), Handler) as server:
        print(f"Open {BASE}/index.m3u in your player. Press Ctrl+C to stop.")
        server.serve_forever()
