"""Generate Jellyfin XMLTV with matching playlist IDs and programme artwork."""
import gzip
import html
import json
import io
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.request import Request, urlopen

SOURCE = "https://epgshare01.online/epgshare01/epg_ripper_PL1.xml.gz"
ROOT = Path(__file__).resolve().parents[1]
def stations():
    return json.loads((ROOT / "epg_channels.json").read_text(encoding="utf-8"))


def key(title):
    return " ".join(title.casefold().split())


def photos(station):
    url = "https://www.teleman.pl/program-tv/stacje/" + station
    try:
        with urlopen(url + "?hour=-1", timeout=5) as response:
            page = response.read(1500000).decode("utf-8", "replace")
    except OSError:
        return {}
    result = {}
    for item in page.split('<li id="prog')[1:]:
        item = item.partition("</li>")[0]
        photo = re.search(r'media\.teleman\.pl/photos/[^/"]+/([\w.-]+\.(?:jpeg|jpg|png))"', item)
        title = re.search(r'<div class="detail"><a [^>]+>([^<]+)</a>', item)
        if photo and title:
            name = re.sub(r" \([\d/]+\)$", "", html.unescape(title[1]))
            result[key(name)] = "https://media.teleman.pl/photos/470x265/" + photo[1]
    return result


def generate(stream, pictures, mappings=None):
    mappings = stations() if mappings is None else mappings
    playlist = (ROOT / "index.m3u").read_text(encoding="utf-8")
    channels = {cid: (cid, name, logo) for cid, name, logo in
                re.findall(r'tvg-id="([^"]+)" tvg-name="([^"]+)" tvg-logo="([^"]*)"', playlist)}
    root = ET.Element("tv")
    for cid, name, logo in channels.values():
        channel = ET.SubElement(root, "channel", id=cid)
        ET.SubElement(channel, "display-name").text = name
        if logo:
            ET.SubElement(channel, "icon", src=logo)
    seen = set()
    for _, show in ET.iterparse(stream):
        if show.tag != "programme":
            continue
        source = show.get("channel")
        if source not in mappings or mappings[source]["tvg_id"] not in channels:
            show.clear()
            continue
        cid, _, logo = channels[mappings[source]["tvg_id"]]
        seen.add(cid)
        show.set("channel", cid)
        if show.find("icon") is None:
            title = key(show.findtext("title", ""))
            episode = key(show.findtext("sub-title", ""))
            images = pictures.get(source, {})
            src = images.get(title + ": " + episode) or images.get(title) or logo
            pos = next((i for i, child in enumerate(show) if child.tag in
                        ("url", "country", "episode-num", "video", "audio", "rating",
                         "previously-shown", "premiere", "new", "subtitles")), len(show))
            if src:
                show.insert(pos, ET.Element("icon", src=src))
        root.append(show)
    if channels and not seen:
        raise ValueError("No matching programmes in source guide")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def build():
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {k: pool.submit(photos, v["teleman"]) for k, v in stations().items() if v.get("teleman")}
        with urlopen(Request(SOURCE, headers={"User-Agent": "PolishTVGuide/1.0"}), timeout=15) as response:
            data = response.read(24000000)
        return generate(gzip.GzipFile(fileobj=io.BytesIO(data)),
                        {k: job.result() for k, job in jobs.items()})


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            body = build()
        except (OSError, EOFError, ValueError, ET.ParseError):
            self.send_error(503, "Przewodnik chwilowo niedostepny")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/xml; charset=utf-8")
        self.send_header("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=21600")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_HEAD = do_GET
