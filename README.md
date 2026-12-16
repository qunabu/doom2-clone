# doom2-clone: Doom II MAP01 1:1 w przeglądarce (projekt dla Qwena)

**Zagraj:** https://qunabu.github.io/doom2-clone/ (Freedoom 2, MAP01; `?warp=1&skill=3` startuje od razu w poziomie).
Sterowanie: strzałki, Ctrl / lewy przycisk myszy (strzał), Spacja / E (użyj), cyfry (broń), Esc (menu).

Cały silnik napisał lokalny model **Qwen4 35B-A3B (Q5) na domowym PC z 2× RTX 3060**. Liczby, setup, przebieg i to, co nie działało: **[RAPORT.md](RAPORT.md)**.

Licencja: kod GPL-2.0 (pochodny od linuxdoom-1.10, zob. `LICENSE`). `wad/freedoom2.wad` to [Freedoom](https://freedoom.github.io/) na licencji BSD (`wad/COPYING.txt`). Doom II nie jest dołączony — swój `DOOM2.WAD` możesz wrzucić do `wad/` lokalnie.

## Jak to działa

Silnik to port oryginalnego kodu Dooma (linuxdoom-1.10, GPL) na JavaScript, renderowany programowo w 320x200. Mapa, tekstury, sprite'y i dźwięki są wczytywane z pliku WAD w przeglądarce. Nic nie jest rysowane kodem i nie ma modeli 3D: każdy piksel pochodzi z oryginalnej grafiki w WAD-zie.

- `wad/DOOM2.WAD`: twoja kopia Doom II (Steam lub GOG) daje prawdziwe 1:1, czyli MAP01 „Entryway”. Ten plik nie wychodzi poza ten folder.
- `wad/freedoom2.wad`: zamiennik na licencji BSD. Silnik jest ten sam, ale grafika i MAP01 są inne.

## Pliki

| plik | dla kogo | co zawiera |
|---|---|---|
| `brief/00-BRIEF.md` | Qwen, czyta zawsze | cel, twarde reguły R1–R12, układ katalogów, protokół pracy |
| `brief/01-PLAN.md` | Qwen | kamienie milowe M0–M18: kroki i checki |
| `brief/02-WAD-FORMAT.md` | Qwen | bajtowy format WAD (mapy, grafika, dźwięk) |
| `brief/03-PORTING-RULES.md` | Qwen | zasady tłumaczenia C na JS: fixed point, kąty, wskaźniki, globale, warstwa platformy (canvas, wejście, pętla 35 Hz, audio) |
| `brief/04-GAMEPLAY.md` | Qwen | liczby kontrolne (prędkości, obrażenia, bronie, potwory) ze wskazaniem pliku C |
| `brief/05-MAP01.md` | Qwen | co MAP01 musi mieć i typowe błędy portu |
| `brief/06-ASSETS.md` | Qwen, ty | lumpy WAD per funkcja, źródła WAD-ów, dźwięk i muzyka |
| `brief/07-TESTS.md` | Qwen | testowe API `window.__doom`, testy jednostkowe w node, testy w Chrome, odbiór końcowy |
| `brief/08-QWEN-PROMPTS.md` | ty | prompty do wklejenia, po jednym kamieniu na sesję |
| `tools/wad-inspect.mjs` | oboje | inspektor WAD-a (liczniki, start gracza, specjale, tekstury), sprawdzony testem `tools/test-wad-inspect.mjs` |
| `tools/setup.sh` | oboje | sprawdza narzędzia, klonuje kod źródłowy Dooma do `references/`, szuka WAD-a |
| `PROGRESS.md` | Qwen | dziennik postępu |

## Start

1. Skopiuj `DOOM2.WAD` do `wad/` albo pobierz `freedoom2.wad` z https://freedoom.github.io/download.html.
2. `bash tools/setup.sh` sklonuje https://github.com/id-Software/DOOM do `references/DOOM` (około 1 MB, GPL-2.0).
3. W tym folderze uruchom `python3 -m http.server 8100`. Gra będzie pod `http://localhost:8100/game/index.html`.
4. `qwen`, a potem wklej prompt M0 z `brief/08-QWEN-PROMPTS.md`. Jedna sesja to jeden kamień milowy.
