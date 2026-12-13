# alihankarakus.com

Padros'un (Alihan Adrian Karakuş) kişisel sitesi: yürüyerek gezilen küçük bir piksel dünya.
Her durak bir bölüm açar: hakkımda, PWG, KozMO, Maganda Motoriçe, p3ge, pmusic, destek, iletişim.

- Derleme adımı ve bağımlılık yok: `index.html`, `site.css`, `world.js`, `assets/`.
- Dünyadaki her şey `world.js` içinde kodla çizilir (canvas). Dış yazı tipi, çerez, izleme yok.
- "Düz görünüm" düğmesi oyunu kapatıp bütün bölümleri alt alta gösterir. Hareket azaltma
  tercihi açık olanlar ve JavaScript'siz ziyaretçiler doğrudan bu görünümü alır.
- Kontroller: ← → / A D yürü, boşluk / ↑ zıpla, tıkla-yürü; dokunmatikte ekran düğmeleri.

Yerelde: `python3 -m http.server` ve `http://localhost:8000`.
`main`'e push'lanınca `.github/workflows/deploy.yml` GitHub Pages'e yayımlar (`CNAME`: alihankarakus.com).

## Destek ol

**Geliştiriciye destek ol:** [buymeacoffee.com/padrosum](https://buymeacoffee.com/padrosum)

## Lisans

Kod MIT (bkz. `LICENSE`). `assets/` altındaki oyun görselleri ilgili projelerin lisanslarına tabidir.
