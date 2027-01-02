# PL-IPTV — polska telewizja

Playlista M3U i przewodnik EPG XMLTV do Jellyfin, VLC i innych zgodnych odtwarzaczy. Projekt nie hostuje wideo i nie jest powiązany z nadawcami.

## Adresy

- Playlista M3U: `https://polska-iptv.vercel.app/playlist.m3u`
- Przewodnik EPG: `https://polska-iptv.vercel.app/epg.xml`
- Plik źródłowy: [index.m3u](index.m3u)

Doszło do zmiany domeny. Jeżeli korzystasz ze starego adresu, podmień zarówno URL playlisty, jak i EPG.

## Kanały

| Grupa | Kanały |
| --- | --- |
| TVN | TVN, TVN 7, TVN24, TVN Turbo |
| Polsat | Polsat HD, Polsat News |

Dostępność transmisji zależy od nadawcy, źródła i praw do odtwarzania. Korzystaj wyłącznie ze strumieni, do których masz uprawnienia. Projekt nie obchodzi ograniczeń dostępu.

## Jellyfin

1. Wejdź w panel administratora i wybierz **Telewizja na żywo**.
2. W sekcji tunerów dodaj tuner M3U i wklej adres playlisty.
3. W sekcji dostawców danych przewodnika dodaj XMLTV, wklej adres EPG i zapisz.
4. Odśwież przewodnik, a w razie potrzeby sprawdź mapowanie kanałów.

EPG korzysta z istniejącego źródła XMLTV EPGShare PL1 oraz, gdy dostępne, miniatur programów z Teleman. Jeżeli nie ma miniatury, używa logo kanału. Dostępność danych i zdjęć zależy od źródła.

## VLC

Otwórz **Media → Otwórz strumień sieciowy**, wklej adres M3U i wybierz **Odtwórz**.

## Zgłoszenia i rozwój

Wybierz jeden z [formularzy zgłoszeń](https://github.com/sudormfyourmom/pl-iptv/issues/new/choose):

- Dodanie kanału.
- Niedziałający strumień.
- Problem z EPG lub miniaturą.

Bot przygotowuje PR z poprawnymi danymi nowego kanału oraz odrzuca zduplikowane zgłoszenia. Zmiany wymagają sprawdzenia i zatwierdzenia przez opiekuna projektu. Bot nie pobiera zgłoszonych strumieni i nie scala PR automatycznie.

Instrukcja konfiguracji: [bot kanałów](bot-vercel/README.md).

## Wdrożenie

Repozytorium jest połączone z Vercel. W przypadku własnego wdrożenia wybierz katalog główny repozytorium i pozostaw komendę kompilacji domyślną. Po wdrożeniu używaj ścieżek `/playlist.m3u` i `/epg.xml`.
