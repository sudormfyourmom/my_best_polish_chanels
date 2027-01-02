# PL-IPTV — polska telewizja

Playlista M3U do Jellyfin, VLC i innych zgodnych odtwarzaczy. Projekt nie hostuje wideo i nie jest powiązany z nadawcami.

## Adresy

- Playlista M3U: `https://polska-iptv.vercel.app/playlist.m3u`
- Plik źródłowy: [index.m3u](index.m3u)

Doszło do zmiany domeny. Jeżeli korzystasz ze starego adresu, podmień URL playlisty.

## Kanały

Aktualną listę kanałów znajdziesz w [index.m3u](index.m3u). Jeśli kanał przestanie działać, zgłoś awarię.

Dostępność transmisji zależy od nadawcy, źródła i praw do odtwarzania. Korzystaj wyłącznie ze strumieni, do których masz uprawnienia. Projekt nie obchodzi ograniczeń dostępu.

## Jellyfin

1. Wejdź w panel administratora i wybierz **Telewizja na żywo**.
2. W sekcji tunerów dodaj tuner M3U i wklej adres playlisty.

## VLC

Otwórz **Media → Otwórz strumień sieciowy**, wklej adres M3U i wybierz **Odtwórz**.

## Zgłoszenia i rozwój

Wybierz jeden z [formularzy zgłoszeń](https://github.com/sudormfyourmom/pl-iptv/issues/new/choose):

- Dodanie kanału.
- Niedziałający strumień.
- Problem z logo.

Bot sprawdza poprawność zgłoszeń. Duplikaty oznacza i zamyka, nie usuwając kanałów. Poprawne zgłoszenia właściciela, wraz z potwierdzeniem uprawnień, bot dodaje automatycznie. Propozycje innych użytkowników z zatwierdzonych źródeł bot również zapisuje automatycznie. Nowe, nieznane źródła wymagają sprawdzenia praw do użycia adresu przez właściciela. Listę źródeł ustawia właściciel w [trusted_sources.json](bot-vercel/trusted_sources.json). Po zapisie bot nadaje etykietę `dodane`. Bot nie pobiera zgłoszonych strumieni. Zgłoszenie niedziałającego kanału od właściciela usuwa go z playlisty od razu; pozostałych użytkowników obowiązuje próg trzech różnych kont. Inne problemy wymagają sprawdzenia.

Instrukcja konfiguracji: [bot kanałów](bot-vercel/README.md).

## Wdrożenie

Repozytorium jest połączone z Vercel. W przypadku własnego wdrożenia wybierz katalog główny repozytorium i pozostaw komendę kompilacji domyślną. Po wdrożeniu używaj ścieżki `/playlist.m3u`.
