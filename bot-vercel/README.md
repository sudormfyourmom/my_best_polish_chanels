# Bot kanałów PL-IPTV

Aplikacja GitHub automatycznie przygotowuje Pull Request z nowym kanałem i przypisaniem EPG. Nie scala zmian, nie zamyka zgłoszeń ani nie usuwa kanałów. Oddzielne formularze błędów strumienia i EPG trafiają do ręcznej weryfikacji.

## Konfiguracja

1. Projekt Vercel: `pl-iptv-bot`, katalog główny `bot-vercel`. Webhook: `https://pl-iptv-bot.vercel.app/api/webhook`.
2. Utwórz GitHub App. Ustaw webhook i uprawnienia repozytorium: **Contents: Read and write**, **Pull requests: Read and write**, **Issues: Read and write**. Włącz zdarzenia **Issues** oraz **Pull request**. Zainstaluj aplikację wyłącznie w repozytorium `sudormfyourmom/pl-iptv`.
3. W Vercel dodaj zmienne środowiskowe Production: `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY` (PEM), `GITHUB_WEBHOOK_SECRET`. Nie udostępniaj ich i nie zapisuj w repozytorium. Wdróż ponownie.
4. Adres webhooka powinien zwrócić `configured: true`. Testuj za pomocą legalnego zgłoszenia kanału. Bot otwiera PR, a właściciel zatwierdza zmiany.

Bot sprawdza poprawność pól oraz duplikaty nazwy, identyfikatorów TVG i EPG oraz adresu strumienia. Odrzuca nieprawidłowe URL, adresy z parametrami i kanały TVP. Sprawdza również otwarte propozycje. Zgłoszone adresy są traktowane jako dane i nie są pobierane przez bota. Opiekun ręcznie sprawdza uprawnienia, działanie źródła, logo i przewodnik przed scaleniem.

Do playlisty trafia nazwa, ID, logo i grupa. Do mapowania EPG trafia dokładny identyfikator źródłowy XMLTV i opcjonalny identyfikator Teleman, dzięki któremu można uzupełnić miniatury programów. Gdy nie ma miniatury, przewodnik używa logo kanału.

Lokalne testy: `npm test`. Testy korzystają z atrap usług, bez sekretów i bez pobierania strumieni.

## Etykiety zgłoszeń

- `duplikat`: kanał lub dane już istnieją.
- `do sprawdzenia`: dane wymagają sprawdzenia lub zgłoszono problem.
- `oczekuje na PR`: bot przygotował propozycję zmian.
- `dodane`: PR bota został scalony przez opiekuna projektu.

Logo, identyfikator EPG oraz TVG są opcjonalne. Bez TVG bot tworzy ID z nazwy kanału; bez EPG dodaje sam kanał, bez wymyślania danych programu. Bez logo kanał pozostaje bez grafiki, chyba że źródło EPG zawiera miniaturę.
