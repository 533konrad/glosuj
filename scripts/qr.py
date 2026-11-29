#!/usr/bin/env python3
"""Kod QR do głosowania (wymaga: pip install qrcode pillow): python3 scripts/qr.py https://adres/ public/qr.png [kolejne.png ...]
Ciemne moduły na jasnym tle (skanery telefonów czytają to najpewniej), duży margines."""
import sys
import qrcode

url, *wyjscia = sys.argv[1:]
if not wyjscia:
    sys.exit("użycie: qr.py URL PLIK.png [PLIK2.png ...]")
qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=24, border=2)
qr.add_data(url)
qr.make(fit=True)
img = qr.make_image(fill_color="#141414", back_color="#FAFAF7")
for w in wyjscia:
    img.save(w)
    print(w, img.size)
