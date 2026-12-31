# Polish TV playlist

Eight Polish television channels in an extended M3U playlist, grouped by broadcaster. The guide IDs follow the IPTV-org convention. No EPG feed is bundled.

| Group | Channels |
| --- | --- |
| TVP | [TVP1](https://vod.tvp.pl/live,1/tvp-1,399697), [TVP2](https://vod.tvp.pl/live,1/tvp-2,399698) |
| TVN | TVN, TVN 7, TVN24, TVN Turbo |
| Polsat | Polsat HD, Polsat News |

## Deploy to Vercel

[Import this repository into Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fsudormfyourmom%2Fmy_best_polish_chanels). Select the repository root, use the Other preset and leave the build command unset. No API key is required.

Use [the hosted playlist](https://mybestpolishchanels.vercel.app/playlist.m3u) as the Jellyfin M3U tuner URL. For your own deployment, use its production hostname with the same path. The GitHub raw file is static and does not use this function. Opening `/tvp1` or `/tvp2` requests a temporary TVP address. If the TVP API fails, the hosted function redirects to the matching third-party source from `index.m3u`. The player follows the redirect and streams directly from TVP.

The production URL must be accessible to your player. TVP may reject links issued to a cloud server when played from a different IP address. If this happens, run the local helper below on the playback host or use the official TVP player.

## Open the playlist

Open [index.m3u](index.m3u) in VLC or add it as an M3U tuner in Jellyfin Live TV. For automatic playlist updates, use the raw URL below.

```text
https://raw.githubusercontent.com/sudormfyourmom/my_best_polish_chanels/main/index.m3u
```

**Availability** — The static TVP links come from [IPTV-org](https://github.com/iptv-org/iptv/blob/master/streams/pl.m3u). TVP1 returned an HLS playlist during testing. The TVP API returned HTTP 403 to Vercel during testing. The TVP2 relay also reported an outage. Use the official TVP VOD links in the table or try the local option below. Some third-party links use unencrypted HTTP.

## Use TVP VOD locally

TVP issues temporary playback URLs. Keep `tvp.py` and `index.m3u` together and run the following command on the player or Jellyfin server with Python 3.

```sh
python3 tvp.py
```

Open `http://127.0.0.1:8787/index.m3u` in the same machine or network namespace. Keep the script running. It redirects TVP1 and TVP2 requests to fresh TVP VOD addresses and leaves the other six channels unchanged. The player must follow HTTP redirects. For Docker, localhost refers to the container.

The helper only listens on loopback. It does not relay video or bypass provider restrictions. TVP may restrict playback by location, program rights or client. A 403 response means access was denied. Try the official player. Use only streams you are authorized to watch.

This project hosts no video and is unaffiliated with the broadcasters.
