#!/usr/bin/env python3
"""
V37.6.0-D : génère les PDF SYNTHÉTIQUES de tests/fixtures/pdf (aucune donnée réelle, noms et valeurs inventés).
Les fichiers produits sont versionnés : ce script ne sert qu'à les reconstruire ou à les relire (transparence).
Usage : python3 tests/lib/generer-pdf-synthetiques.py   (Pillow requis uniquement pour les deux scans)
Sortie déterministe (pas de date, pas d'identifiant aléatoire).
"""
import io, os, zlib

DOSSIER = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fixtures', 'pdf')

def esc(t):
    return t.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')

def texte(lignes, taille=10):
    """lignes : [(x, y, 'texte', taille facultative)] → flux de contenu PDF (Helvetica, WinAnsi)."""
    out = []
    for l in lignes:
        x, y, t = l[0], l[1], l[2]
        s = l[3] if len(l) > 3 else taille
        out.append('BT /F1 %g Tf %g %g Td (%s) Tj ET' % (s, x, y, esc(t)))
    return '\n'.join(out).encode('cp1252')

def pdf(pages, largeur=595, hauteur=842):
    """pages : liste de dict {contenu: bytes, image: (filtre, octets, w, h, espace) | None}."""
    objs = []
    def ajoute(b):
        objs.append(b); return len(objs)
    cat = ajoute(None); arbre = ajoute(None)
    police = ajoute(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    kids = []
    for p in pages:
        res = b'/Font << /F1 %d 0 R >>' % police
        contenu = p.get('contenu', b'')
        if p.get('image'):
            filtre, data, w, h, espace = p['image']
            im = ajoute(b'<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /%s /BitsPerComponent 8 /Filter /%s /Length %d >>\nstream\n' % (w, h, espace.encode(), filtre.encode(), len(data)) + data + b'\nendstream')
            res += b' /XObject << /Im1 %d 0 R >>' % im
            contenu = b'q %d 0 0 %d 0 0 cm /Im1 Do Q\n' % (largeur, hauteur) + contenu
        z = zlib.compress(contenu, 9)
        flux = ajoute(b'<< /Length %d /Filter /FlateDecode >>\nstream\n' % len(z) + z + b'\nendstream')
        kids.append(ajoute(b'<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %d %d] /Resources << %s >> /Contents %d 0 R >>' % (arbre, largeur, hauteur, res, flux)))
    objs[cat - 1] = b'<< /Type /Catalog /Pages %d 0 R >>' % arbre
    objs[arbre - 1] = b'<< /Type /Pages /Kids [%s] /Count %d >>' % (b' '.join(b'%d 0 R' % k for k in kids), len(kids))
    out = io.BytesIO(); out.write(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'); offs = []
    for i, o in enumerate(objs, 1):
        offs.append(out.tell()); out.write(b'%d 0 obj\n' % i + o + b'\nendobj\n')
    x = out.tell(); out.write(b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1))
    for o in offs: out.write(b'%010d 00000 n \n' % o)
    out.write(b'trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, cat, x))
    return out.getvalue()

def releve_heures():
    """Relevé d'heures fictif sur 2 pages (lecture « Importer un PDF AmbuTrack » : lignes reconstruites d'après x et y)."""
    pages = []
    jours = [('Lun', '24/08/2026', '07:00', '15:30', '00:30'), ('Mar', '25/08/2026', '06:45', '17:10', '00:45'), ('Mer', '26/08/2026', '08:00', '12:00', '00:00'),
             ('Jeu', '27/08/2026', '07:15', '19:20', '01:00'), ('Ven', '28/08/2026', '20:00', '04:00', '00:30'), ('Sam', '29/08/2026', '', '', ''),
             ('Lun', '31/08/2026', '07:00', '15:00', '00:20'), ('Mar', '01/09/2026', '07:00', '16:45', '00:40')]
    for n, bloc in enumerate((jours[:5], jours[5:]), 1):
        l = [(40, 800, 'Releve d\'activite - salarie FICTIF Exemple', 12), (40, 782, 'Periode du 24/08/2026 au 20/09/2026'), (420, 782, 'Page %d/2' % n)]
        y = 750
        for j in bloc:
            l += [(40, y, j[0]), (80, y, j[1]), (170, y, j[2]), (230, y, j[3]), (300, y, j[4]), (370, y, 'Service ambulance' if j[2] else 'Repos')]
            y -= 18
        l += [(40, y - 10, 'Total TTE periode'), (230, y - 10, '167:55')]
        pages.append({'contenu': texte(l)})
    return pdf(pages)

def romi1_texte():
    """Relevé ROMI1 fictif avec couche texte (chemin « texte » de MH_ROMI.readFile, sans OCR)."""
    l = [(40, 800, 'ROMI1 - Releve mensuel FICTIF', 13), (40, 780, 'Salarie : EXEMPLE Fictif'), (300, 780, 'Periode du 24/08/2026 au 20/09/2026')]
    lignes = [('Temps de travail effectif periode', '167,92'), ('Jours de presence periode', '18'), ('Heures supplementaires periode', '42,58'),
              ('Temps de travail effectif annee', '1 412,50'), ('Heures supplementaires annee', '210,25'), ('Jours de presence annee', '151'),
              ('Solde CP N-1', '12,50'), ('CP N acquis', '20,00'), ('CP N pris', '5,00'), ('Solde CP N', '27,50'),
              ('Repos compensateur precedent', '3,50'), ('Repos compensateur acquis', '2,00'), ('Repos compensateur solde', '5,50'),
              ('Salaire de base heures', '151,67'), ('Depassement amplitude', '0,75'), ('HS 125% eligibles', '32,00'), ('HS 125% payees', '32,00'),
              ('HS 150% eligibles', '30,92'), ('HS 150% payees', '30,92'), ('Prime anciennete %', '6,00'), ('Habillage montant', '37,80'),
              ('Indemnites de repas', '13'), ('Indemnites de repas unique', '2')]
    y = 740
    for a, b in lignes:
        l += [(40, y, a), (420, y, b)]; y -= 22
    return pdf([{'contenu': texte(l)}])

def bulletin_texte():
    """Bulletin de paie fictif (texte vectoriel) : le lecteur spécialisé le RENDRA puis le lira par OCR, comme un vrai bulletin."""
    l = [(40, 800, 'BULLETIN DE PAIE - EXEMPLE FICTIF', 14), (40, 778, 'Periode : septembre 2026'), (360, 778, 'Salarie : EXEMPLE Fictif')]
    rubriques = [('Salaire de base', '151,67', '13,8000', '2 093,05'), ('Heures supplementaires 25%', '16,00', '17,2500', '276,00'),
                 ('Heures supplementaires 50%', '26,58', '20,7000', '550,21'), ('Prime d\'anciennete', '', '6,00 %', '125,58'),
                 ('Indemnite de repas', '11', '15,70', '172,70'), ('Indemnite de repas unique', '3', '9,69', '29,07'),
                 ('Habillage deshabillage', '3,00', '12,6000', '37,80'), ('Total brut', '', '', '3 284,41'), ('Net a payer', '', '', '2 512,77')]
    y = 730
    for r in rubriques:
        l += [(40, y, r[0]), (250, y, r[1]), (330, y, r[2]), (450, y, r[3])]; y -= 24
    return pdf([{'contenu': texte(l, 11)}])

def scan(filtre):
    """Planning scanné fictif : une seule image pleine page (chemin « image embarquée » du chargeur Planning)."""
    from PIL import Image, ImageDraw
    w, h = 1240, 1754
    im = Image.new('L', (w, h), 255); d = ImageDraw.Draw(im)
    d.rectangle([60, 60, w - 60, 200], outline=0, width=4)
    for i in range(12):
        y = 260 + i * 110
        d.line([(60, y), (w - 60, y)], fill=0, width=3)
        for j in range(8):
            x = 60 + j * 140
            d.line([(x, y), (x, y + 110)], fill=0, width=2)
            if (i + j) % 3 == 0: d.rectangle([x + 20, y + 30, x + 110, y + 80], fill=0)
    b = io.BytesIO()
    if filtre == 'DCTDecode': im.save(b, 'JPEG', quality=90); data = b.getvalue()
    else: im.save(b, 'JPEG2000', irreversible=False); data = b.getvalue()
    return pdf([{'image': (filtre, data, w, h, 'DeviceGray')}])

if __name__ == '__main__':
    os.makedirs(DOSSIER, exist_ok=True)
    for nom, f in [('releve-heures-synthetique.pdf', releve_heures), ('romi1-texte-synthetique.pdf', romi1_texte), ('bulletin-synthetique.pdf', bulletin_texte),
                   ('scan-jpeg-synthetique.pdf', lambda: scan('DCTDecode')), ('scan-jpx-synthetique.pdf', lambda: scan('JPXDecode'))]:
        open(os.path.join(DOSSIER, nom), 'wb').write(f()); print(nom)
