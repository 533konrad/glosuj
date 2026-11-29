# Hugin

**Głosowanie na żywo na webinar albo wystąpienie. Za darmo, na Twoim koncie Cloudflare, bez kont i bez śledzenia.**

Strona: [konradgladkowski.com/hugin](https://konradgladkowski.com/hugin/). Nie chcesz nic wdrażać? Wersja online, bez konta: [hugin.konradgladkowski.com](https://hugin.konradgladkowski.com). Nazwa od Hugina, kruka Odyna, który lata nad światem i przynosi wieści.
*Live audience polling for webinars and talks. Free, on your own Cloudflare account, no sign-ups, no tracking.*

[Polski](#po-polsku) · [English](#in-english)

---

## Po polsku

Uczestnik skanuje QR telefonem i jednym dotknięciem głosuje. Ty przełączasz pytania z panelu, a na streamie pokazujesz ekran z wynikami na żywo. Po wydarzeniu pobierasz CSV i widzisz odpowiedzi per osoba (np. branża × odpowiedź), bez zbierania danych osobowych.

Powstało na webinar „Dane osobowe w ChatGPT i Copilocie” (grudzień 2026), gdzie YouTube Live nie dawał dwóch rzeczy: segmentu każdego uczestnika i dobrowolnego kontaktu ze zgodą.

**Trzy widoki:**

| Widok | Adres | Co robi |
|---|---|---|
| Telefon | `/` | aktywne pytanie, jedno dotknięcie = głos, potem wyniki na żywo |
| Ekran | `/ekran` | do udostępnienia na streamie: duże pytanie, paski wyników, liczba głosów, QR |
| Prowadzący | `/prowadzacy?k=TWÓJ_KLUCZ` | aktywuj pytanie, pokaż/ukryj wyniki, reset, eksport CSV |

**Co umie:** 1 głos na pytanie na osobę (anonimowy identyfikator w ciasteczku), wielokrotny wybór, opcjonalny formularz kontaktu ze zgodą po wybranej odpowiedzi, trzy eksporty CSV (wszystkie głosy, odpowiedzi per osoba, kontakty). Telefony przełączają się same (odpytywanie co 2,5 s, bez websocketów).

**Czego celowo nie ma:** kont, edytora pytań w przeglądarce, wielu wydarzeń naraz, analityki, zewnętrznych skryptów i fontów. Pytania zmieniasz w jednym pliku.

### Jak uruchomić (ok. 10 minut)

Najprościej: otwórz swojego agenta AI (Claude Code, Codex, Cursor) i napisz „Wdróż mi Hugina z github.com/533konrad/hugin”. Agent przejdzie poniższe kroki z Tobą. Ręcznie:


Potrzebujesz: darmowego konta [Cloudflare](https://dash.cloudflare.com/sign-up), [Node.js](https://nodejs.org) i Pythona 3 (do kodu QR i testu).

```bash
git clone https://github.com/533konrad/hugin.git && cd hugin
npm install -g wrangler
wrangler login
wrangler d1 create hugin
```

1. Skopiuj `database_id` z ostatniej komendy do `wrangler.toml` (w miejsce `WKLEJ_ID_Z_wrangler_d1_create`).
2. Edytuj `src/config.js`: pytania oraz `PRYWATNOSC` (administrator danych i e-mail do usunięcia danych). Bez tych dwóch pól formularz kontaktu się nie pokaże.
3. Baza, klucz prowadzącego i wdrożenie:

```bash
wrangler d1 migrations apply hugin --remote
wrangler secret put HOST_KEY
wrangler deploy
```

`HOST_KEY` wymyśl sam (min. 12 znaków, np. `python3 -c "import secrets;print(secrets.token_urlsafe(18))"`). Zapisz go w menedżerze haseł, nie w repo.

4. Kod QR na slajd i na ekran (adres z `wrangler deploy`):

```bash
pip install qrcode pillow
python3 scripts/qr.py https://hugin.TWOJE-KONTO.workers.dev/ public/qr.png
wrangler deploy
```

5. Test na sucho (50 wirtualnych uczestników przechodzi wszystkie pytania, na końcu reset):

```bash
HOST_KEY=twój-klucz python3 scripts/symulacja.py https://hugin.TWOJE-KONTO.workers.dev --osoby 50
```

### Na wydarzeniu

1. Przed startem: na `/prowadzacy` przycisk „Reset” (wpisz `RESET`). Kasuje głosy i kontakty.
2. „Aktywuj” przy pytaniu: telefony i ekran przełączają się same.
3. „Pokaż wyniki na ekranie” steruje tylko `/ekran`. Uczestnik po swoim głosie zawsze widzi wyniki u siebie.
4. Po wydarzeniu: pobierz CSV, potem reset, żeby kontakty nie leżały w bazie dłużej niż trzeba.

Miej zapas na awarię, np. ankiety w czacie platformy, na której streamujesz.

### Eksport CSV

Średnik jako separator, UTF-8 z BOM (Excel i Arkusze Google otwierają bez kreatora).
- **Wszystkie głosy:** pytanie, odpowiedź, anonimowy id, czas.
- **Odpowiedzi per osoba:** wiersz na uczestnika, kolumna na pytanie. Gotowe do tabeli przestawnej (segment × odpowiedź).
- **Kontakty:** kontakt, zgoda i wszystkie odpowiedzi tej osoby.

### Lokalnie

```bash
cp .dev.vars.example .dev.vars
wrangler d1 migrations apply hugin --local
wrangler dev --local --port 8787
HOST_KEY=lokalny-klucz-testowy python3 scripts/symulacja.py http://localhost:8787
```

### Prywatność

- Jedyne dane osobowe to dobrowolny kontakt, tylko z zaznaczoną zgodą, w osobnej tabeli. Pod polem jest informacja z `PRYWATNOSC`. To Ty jesteś administratorem tych danych.
- Ciasteczko `gid` to losowy identyfikator (30 dni, HttpOnly), tylko do pilnowania 1 głosu na pytanie.
- Bez analityki, bez zewnętrznych skryptów i fontów.

### Limity

Darmowy plan Workers to 100 000 zapytań dziennie. Telefon odpytuje co 2,5 s tylko, gdy strona jest na wierzchu: 100 osób przez pełną godzinę to ok. 144 000, w praktyce dużo mniej (ekrany gasną). Przy dużej publiczności włącz na ten dzień Workers Paid (5 USD/mies.).

### Wygląd

Ciemny motyw, kolory w zmiennych na początku `public/style.css`. Akcent to jedno podświetlenie na ekranie (zwycięska odpowiedź).

---

## In English

Attendees scan a QR code and vote with one tap. You switch questions from a host panel and share a live results screen on your stream. Afterwards you export CSV with answers per person (e.g. industry × answer) without collecting personal data. The UI is in Polish; translate the strings in `public/*.html` if you need another language.

**Views:** `/` (phone), `/ekran` (results screen for the stream, with QR), `/prowadzacy?k=YOUR_KEY` (host: activate question, show/hide results, reset, CSV export).

**Features:** one vote per question per person (anonymous cookie id), multiple choice, optional contact form with consent after a chosen answer, three CSV exports. Phones update by polling every 2.5 s. No accounts, no in-browser question editor, no analytics, no third-party scripts.

### Setup (about 10 minutes)

You need a free Cloudflare account, Node.js and Python 3.

```bash
git clone https://github.com/533konrad/hugin.git && cd hugin
npm install -g wrangler
wrangler login
wrangler d1 create hugin
```

1. Paste the `database_id` into `wrangler.toml`.
2. Edit `src/config.js`: questions and `PRYWATNOSC` (data controller and an e-mail for deletion requests). The contact form stays hidden until both are set.
3. Run:

```bash
wrangler d1 migrations apply hugin --remote
wrangler secret put HOST_KEY
wrangler deploy
pip install qrcode pillow
python3 scripts/qr.py https://hugin.YOUR-ACCOUNT.workers.dev/ public/qr.png
wrangler deploy
HOST_KEY=your-key python3 scripts/symulacja.py https://hugin.YOUR-ACCOUNT.workers.dev --osoby 50
```

The last command is a dry run with 50 virtual attendees and resets the database at the end. Reset again from the host panel right before your event, and export CSV before any reset.

**Limits:** Workers free plan = 100,000 requests/day. For large audiences enable Workers Paid for the day.

## Licencja / License

MIT. Autor / author: [Konrad Gładkowski](https://konradgladkowski.com).
