"""Génère l'affiche A4 « scanne pour jouer » (PNG 300 dpi + PDF).  Usage : python3 generer.py [url]
Dépendances : pip install "qrcode[pil]" pillow   (police Inter)"""
import sys, qrcode
from PIL import Image, ImageDraw, ImageFont, ImageFilter
URL = sys.argv[1] if len(sys.argv) > 1 else 'https://ruffwig.github.io/courtuppp/'
COURT = sys.argv[2] if len(sys.argv) > 2 else ''   # nom du terrain (affiche dédiée, QR = ?t=ID)
OUT = sys.argv[3] if len(sys.argv) > 3 else 'affiche-terrain'
W, H = 2480, 3508                      # A4 à 300 dpi
OR, BG = (255, 106, 0), (11, 11, 11)
F = '/usr/share/fonts/opentype/inter/'
font = lambda n, s: ImageFont.truetype(F + n, s)
img = Image.new('RGB', (W, H), BG)
# halo orange en haut et sur le parquet en bas
glow = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(glow)
d.ellipse((W*.1, -H*.12, W*.9, H*.32), fill=(120, 48, 4)); d.ellipse((-W*.2, H*.78, W*1.2, H*1.25), fill=(90, 36, 3))
img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(260)), .9)
d = ImageDraw.Draw(img)
def center(txt, y, f, fill):
    w = d.textlength(txt, font=f); d.text(((W - w) / 2, y), txt, font=f, fill=fill)
# ballon simple
cx, cy, r = W // 2, 560, 250
d.ellipse((cx-r, cy-r, cx+r, cy+r), fill=OR)
for off in (0,):
    d.line((cx, cy-r, cx, cy+r), fill=BG, width=18); d.line((cx-r, cy, cx+r, cy), fill=BG, width=18)
d.arc((cx-r*1.55, cy-r, cx-r*.45, cy+r), -60, 60, fill=BG, width=18); d.arc((cx+r*.45, cy-r, cx+r*1.55, cy+r), 120, 240, fill=BG, width=18)
# logo
f = font('Inter-BlackItalic.otf', 330); wc = d.textlength('Court', font=f); wu = d.textlength('Up', font=f); x0 = (W - wc - wu) / 2
d.text((x0, 880), 'Court', font=f, fill='white'); d.text((x0 + wc, 880), 'Up', font=f, fill=OR)
center('LE RÉSEAU DU STREETBALL', 1290, font('Inter-SemiBold.otf', 66), (200, 190, 182))
# accroche
center(COURT.upper() if COURT else 'Ici, on joue.', 1500, font('Inter-BlackItalic.otf', 130 if COURT else 200), 'white')
center('Trouve des joueurs, lance un match,', 1760, font('Inter-SemiBold.otf', 92), (235, 228, 222))
center('monte ta cote.', 1880, font('Inter-SemiBold.otf', 92), (235, 228, 222))
# QR
qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q, box_size=1, border=0); qr.add_data(URL); qr.make(fit=True)
m = qr.get_matrix(); n = len(m); box = 900 // n; S = box * n
qimg = Image.new('RGB', (S, S), 'white'); qd = ImageDraw.Draw(qimg)
for y, row in enumerate(m):
    for x, v in enumerate(row):
        if v: qd.rectangle((x*box, y*box, (x+1)*box-1, (y+1)*box-1), fill=(11, 11, 11))
pad = 90; card = Image.new('RGB', (S + 2*pad, S + 2*pad), 'white'); card.paste(qimg, (pad, pad))
mask = Image.new('L', card.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, card.size[0]-1, card.size[1]-1), 80, fill=255)
qx, qy = (W - card.size[0]) // 2, 2020
d.rounded_rectangle((qx-14, qy-14, qx+card.size[0]+14, qy+card.size[1]+14), 92, fill=OR); img.paste(card, (qx, qy), mask)
center('SCANNE POUR JOUER', qy + card.size[1] + 70, font('Inter-BlackItalic.otf', 110), OR)
center(URL.replace('https://', '').rstrip('/'), qy + card.size[1] + 215, font('Inter-SemiBold.otf', 62), (190, 182, 176))
img.save(OUT + '.png', dpi=(300, 300)); img.save(OUT + '.pdf', resolution=300)
print('OK', URL)
