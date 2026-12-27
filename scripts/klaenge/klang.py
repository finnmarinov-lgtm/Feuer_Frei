# Sammelt die Klaenge aus teil_*.py: Name -> Bauanleitung
K = {}
def klang(name, deutsch, gruppe, q=5):
    def d(f): K[name] = dict(f=f, deutsch=deutsch, gruppe=gruppe, q=q, art='satz'); return f
    return d
def schleifen(name, deutsch, gruppe, fest=False, kbit=32):
    """fest: f liefert schon eine Schleife ohne Rand und ihre Laenge; sonst Klang und Wunschlaenge"""
    def d(f): K[name] = dict(f=f, deutsch=deutsch, gruppe=gruppe, kbit=kbit, fest=fest, art='schleife'); return f
    return d
