# Polish TV playlist

[Open the hosted M3U playlist](https://polska-iptv.vercel.app/playlist.m3u) or copy its URL into Jellyfin or VLC.

```text
https://polska-iptv.vercel.app/playlist.m3u
```

**TVP2 availability** — During the latest check, the hosted playlist listed all eight channels. TVP1 returned an HLS playlist, but the TVP2 relay was unavailable. Try [TVP2 on TVP VOD](https://vod.tvp.pl/live,1/tvp-2,399698) or [run the local helper](#use-tvp-vod-locally). A successful playlist request alone does not confirm video playback.

## Jellyfin

1. Open the **Dashboard** as an administrator and select **Live TV**.
2. Under **Tuner Devices**, select **+** and choose **M3U Tuner**.
3. Paste the hosted URL into **File or URL** and save.
4. Open **Live TV → Channels** and select a channel to test playback.

Jellyfin fetches the playlist from the server. Make sure the server can reach both the playlist and the stream destinations.

### Programme guide and thumbnails

```text
https://polska-iptv.vercel.app/epg.xml
```

Under **Live TV → TV Guide Data Providers**, edit the existing XMLTV provider for this playlist or add an XMLTV provider. Paste the guide URL, save and select **Refresh Guide Data**. Check channel mappings if listings are missing. If you used the previous domain, update the existing M3U tuner URL to the new hosted URL at the top of this README.

The guide uses [EPGShare PL1](https://epgshare01.online/epgshare01/epg_ripper_PL1.xml.gz) schedules for the eight channels below. It preserves existing programme images, looks up missing artwork by station and title in [Teleman](https://www.teleman.pl/) daily listings and falls back to the channel logo. Artwork availability varies, especially for future dates. Jellyfin needs access to the image hosts. Vercel caches the generated guide for one hour and can serve an older copy during refresh.

## VLC

Open **Media → Open Network Stream** on Linux or Windows, paste the hosted URL and select **Play**. On macOS, use **File → Open Network**. Open the playlist view to switch channels.

## Channels

Eight Polish television channels in an extended M3U playlist, grouped by broadcaster. The guide IDs follow the IPTV-org convention. The XMLTV feed uses the same IDs.

| Group | Channels |
| --- | --- |
| TVP | [TVP1](https://vod.tvp.pl/live,1/tvp-1,399697), [TVP2](https://vod.tvp.pl/live,1/tvp-2,399698) |
| TVN | TVN, TVN 7, TVN24, TVN Turbo |
| Polsat | Polsat HD, Polsat News |

## Hosted and static playlists

The hosted playlist uses `/tvp1` and `/tvp2` to request temporary playback URLs from TVP VOD. If the API request fails, Vercel redirects the player to the corresponding third-party source in [index.m3u](index.m3u). The player must follow HTTP redirects and fetch video directly from the selected provider.

The TVP API returned HTTP 403 to Vercel during testing. TVP may also reject a temporary URL if the player uses a different IP address from the server that requested it.

To use the original links directly, open the raw GitHub playlist in the same player. This version skips Vercel and uses static TVP links from [IPTV-org](https://github.com/iptv-org/iptv/blob/master/streams/pl.m3u). Some third-party streams use unencrypted HTTP.

```text
https://raw.githubusercontent.com/sudormfyourmom/pl-iptv/main/index.m3u
```

## Deploy to Vercel

[Import this repository into Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fsudormfyourmom%2Fpl-iptv). Select the repository root, use the Other preset and leave the build command unset. No API key is required.

After deployment, append `/playlist.m3u` to your production URL. Verify that your player can open it without signing in to Vercel.

## Use TVP VOD locally

TVP issues temporary playback URLs. Keep `tvp.py` and `index.m3u` together and run the following command on the player or Jellyfin server with Python 3.

```sh
python3 tvp.py
```

Open `http://127.0.0.1:8787/index.m3u` in the same machine or network namespace. Keep the script running. It redirects TVP1 and TVP2 requests to fresh TVP VOD addresses and leaves the other six channels unchanged. The player must follow HTTP redirects. For Docker, localhost refers to the container.

The helper only listens on loopback. It does not relay video or bypass provider restrictions. TVP may restrict playback by location, program rights or client. A 403 response means access was denied. Try the official player. Use only streams you are authorized to watch.

This project hosts no video and is unaffiliated with the broadcasters.

## Contribute a channel

Use the [issue forms](https://github.com/sudormfyourmom/pl-iptv/issues/new/choose) to propose an authorized channel or report a stream/EPG problem. The [channel bot](bot-vercel/README.md) prepares a pull request for valid new-channel proposals when configured; a maintainer reviews every change before merging.
