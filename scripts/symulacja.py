#!/usr/bin/env python3
"""Test na sucho: N wirtualnych uczestników przechodzi wszystkie pytania, prowadzący przełącza pytania.

    HOST_KEY=... python3 scripts/symulacja.py http://localhost:8787 [--osoby 50] [--bez-resetu]

Sprawdza: 1 głos na pytanie (drugi głos odrzucony), wielokrotny wybór, zamknięte pytanie, kontakt + zgoda,
zgodność liczników z CSV. Na koniec ROBI RESET (chyba że --bez-resetu), więc przed wydarzeniem baza jest pusta.
Tylko biblioteka standardowa Pythona.
"""
import argparse, concurrent.futures as cf, csv, io, json, os, random, socket, sys, urllib.request
from http.cookiejar import CookieJar

# Tylko IPv4: przy niedziałającym IPv6 w sieci lokalnej urllib czeka ok. 40 s na każde połączenie (curl nie).
_gai = socket.getaddrinfo
socket.getaddrinfo = lambda host, *a, **k: [r for r in _gai(host, *a, **k) if r[0] == socket.AF_INET] or _gai(host, *a, **k)

ap = argparse.ArgumentParser()
ap.add_argument("base")
ap.add_argument("--osoby", type=int, default=50)
ap.add_argument("--bez-resetu", action="store_true")
a = ap.parse_args()
BASE = a.base.rstrip("/")
KEY = os.environ.get("HOST_KEY") or sys.exit("ustaw HOST_KEY")
UA = {"user-agent": "glosuj-test"}


def req(opener, path, body=None, host=False):
    h = {"content-type": "application/json", **UA}
    if host:
        h["x-klucz"] = KEY
    r = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=h)
    try:
        with opener.open(r, timeout=20) as resp:
            raw = resp.read().decode("utf-8-sig")
            return resp.status, (json.loads(raw) if "json" in resp.headers.get("content-type", "") else raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw


host = urllib.request.build_opener()
bledy = []
def sprawdz(warunek, opis):
    print(("OK   " if warunek else "BŁĄD ") + opis)
    if not warunek:
        bledy.append(opis)

# prowadzący bez klucza = 404
s, _ = req(host, "/api/host/stan")
sprawdz(s == 404, "panel prowadzącego bez klucza zwraca 404")

s, st = req(host, "/api/host/akcja-nie-ma", {}, host=True)
s, st = req(host, "/api/host/reset", {"potwierdz": "RESET"}, host=True)
sprawdz(s == 200 and st["osoby"] == 0, "reset przed testem")
pytania = st["pytania"]
if not st.get("prywatnoscGotowa"):
    print("UWAGA: PRYWATNOSC w src/config.js pusta, formularz kontaktu wyłączony: testy kontaktu pominięte")

osoby = []
for _ in range(a.osoby):
    o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    req(o, "/")  # ciasteczko z identyfikatorem
    osoby.append(o)

oczekiwane = {}  # q -> lista liczników
for p in pytania:
    q, n = p["id"], len(p["opcje"])
    req(host, "/api/host/aktywuj", {"q": q}, host=True)
    licz = [0] * n

    def glos(o):
        wyb = random.sample(range(n), random.randint(1, n)) if p["multi"] else [random.randrange(n)]
        s, d = req(o, "/api/glos", {"q": q, "opcje": wyb})
        if s == 200 and d.get("ok"):
            return wyb
        print(f"     p{q}: odrzucony głos {s} {d}")
        return None

    with cf.ThreadPoolExecutor(25) as ex:
        wyniki = list(ex.map(glos, osoby))
    for w in wyniki:
        for i in w or []:
            licz[i] += 1
    oczekiwane[q] = licz
    sprawdz(all(wyniki), f"p{q}: {a.osoby} równoległych głosów przyjętych")

    s, d = req(osoby[0], "/api/glos", {"q": q, "opcje": [0]})
    sprawdz(d.get("juz") is True, f"p{q}: drugi głos tej samej osoby odrzucony")

    s, d = req(host, "/api/host/stan", host=True)
    sprawdz(d["wyniki"]["wyniki"] == licz and d["wyniki"]["glosy"] == a.osoby, f"p{q}: liczniki prowadzącego = wysłane {licz}")

    if p.get("kontakt") is not None and st.get("prywatnoscGotowa"):
        kontakt_os = osoby[:5]
        for i, o in enumerate(kontakt_os):
            req(o, "/api/kontakt", {"kontakt": f"test{i}@example.com", "zgoda": True})
        s, d = req(osoby[5], "/api/kontakt", {"kontakt": "test@example.com", "zgoda": False})
        sprawdz(s == 400, "kontakt bez zgody odrzucony")
        s, d = req(osoby[5], "/api/kontakt", {"kontakt": "abc", "zgoda": True})
        sprawdz(s == 400, "kontakt bez e-maila i telefonu odrzucony")
        s, d = req(osoby[6], "/api/kontakt", {"kontakt": "+48 600 100 200", "zgoda": True})
        sprawdz(s == 200, "telefon jako kontakt przyjęty")

# zamknięte pytanie
jedno = next(p["id"] for p in pytania if not p["multi"])
inne = next(p["id"] for p in pytania if p["id"] != jedno)
req(host, "/api/host/aktywuj", {"q": jedno}, host=True)
o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
req(o, "/")
s, d = req(o, "/api/glos", {"q": inne, "opcje": [0]})
sprawdz(s == 409, "głos na nieaktywne pytanie odrzucony")
s, d = req(o, "/api/glos", {"q": jedno, "opcje": [0, 1]})
sprawdz(s == 400, "dwie odpowiedzi w pytaniu jednokrotnego wyboru odrzucone")

# publiczny stan i pokaz
req(host, "/api/host/pokaz", {"pokaz": True}, host=True)
s, d = req(o, "/api/stan")
sprawdz(s == 200 and d["q"]["id"] == jedno and d["pokaz"] is True, f"stan publiczny: pytanie {jedno}, wyniki pokazane")

# CSV
s, t = req(host, "/api/host/csv/glosy", host=True)
rows = list(csv.reader(io.StringIO(t), delimiter=";"))[1:]
suma = sum(sum(v) for v in oczekiwane.values())
sprawdz(len(rows) == suma, f"CSV głosów: {len(rows)} wierszy = {suma} wysłanych opcji")
s, t = req(host, "/api/host/csv/osoby", host=True)
rows = list(csv.reader(io.StringIO(t), delimiter=";"))
sprawdz(len(rows) - 1 == a.osoby and rows[0][1] == "p1", f"CSV per osoba: {len(rows) - 1} osób, kolumny {rows[0][:3]}…")
s, t = req(host, "/api/host/csv/kontakty", host=True)
rows = list(csv.reader(io.StringIO(t), delimiter=";"))
if st.get("prywatnoscGotowa") and any(p.get("kontakt") is not None for p in pytania):
    sprawdz(len(rows) - 1 == 6 and rows[1][3] != "", f"CSV kontaktów: {len(rows) - 1} wierszy, odpowiedź p1 dołączona ({rows[1][3]!r})")

if not a.bez_resetu:
    s, st = req(host, "/api/host/reset", {"potwierdz": "RESET"}, host=True)
    sprawdz(st["osoby"] == 0 and st["kontakty"] == 0 and st["aktywne"] is None, "reset po teście: baza pusta")

print(f"\n{'WSZYSTKO OK' if not bledy else f'BŁĘDY: {len(bledy)}'}")
sys.exit(1 if bledy else 0)
