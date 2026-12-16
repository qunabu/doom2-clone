# doom2-clone: raport z przebiegu

Port linuxdoom-1.10 do JavaScriptu w przeglądarce. Doom II, MAP01, grany na `freedoom2.wad`. Cały kod napisał lokalny model na domowym PC. Claude Code tylko pilnował przebiegu i kilka razy pomógł, opis w sekcji 6.

Dane pochodzą z transkryptów Qwen Code (`~/.qwen/projects/*doom2-clone`), z PROGRESS.md, z `nvidia-smi` i z linii poleceń procesów Strata na PC, stan na 2026-12-16.

## 1. Wynik

| | |
|---|---|
| Kamienie milowe | M0–M18 (19), plus narzędzia TLa–TLe. 151 zamkniętych podzadań (`## … DONE`) |
| Blokady (`BLOCKED`) na końcu | 0 |
| Testy node | 29 plików, ok. 154 testy, 27/27 zestawów zielonych |
| Testy w przeglądarce (M18) | **30 PASS / 0 FAIL**. Obejmują WAD i renderer, drzwi, windy, przełącznik wyjścia, broń i amunicję, potwory i walkę, dźwięk stereo, menu, ekran po wyjściu z poziomu, śmierć i restart oraz 60 s gry bez błędów |
| Zakazane API (canvas 2D draw, `Math.random`) | 0 trafień. Wszystko jest rysowane przez framebuffer 320×200 i paletę, jak w oryginale |

## 2. Ile kodu

| Katalog | Pliki | Linie | Bez pustych i komentarzy |
|---|---|---|---|
| `game/src` (silnik) | 52 | 22 119 | 13 665 |
| `game/tests` | 29 | 7 205 | 5 264 |
| `tools` (eval w headless Chrome, auto-run) | 12 | 1 451 | 984 |
| **Razem kod** | **93** | **30 775** | **19 913** |
| PROGRESS.md (dziennik pracy modelu) | 1 | 7 005 | |
| Briefy (`brief/`, w większości ode mnie i od Claude'a) | 22 | ok. 3 500 | |

## 3. Czas i tokeny

| | Orkiestrator | Podagenci (190 sesji) | Razem |
|---|---|---|---|
| Okno czasowe | 12.12 11:28 → 16.12 09:51 UTC | 12.12 15:19 → 16.12 09:29 | 94 h zegarowo, ale to nie jest czas pracy (patrz niżej) |
| Wywołania modelu | 812 | 6 628 | **7 440** (7 761 odpowiedzi API z ponowieniami) |
| Czas pracy modelu (suma czasów odpowiedzi) | | | **69,7 h** |
| Aktywny czas pracy (bez przerw dłuższych niż 5 min) | | | **ok. 70 h** |
| Tokeny wejścia (prompt) | 54,0 M | 428,9 M | **483 M** |
| … z cache (prefix cache) | 38,7 M | 406,9 M | **445,6 M (92%)** |
| Najdłuższy prompt | 121 k | 195 k | 195 k z okna 256 k |
| Tokeny wygenerowane (odpowiedź) | 0,58 M | 10,6 M | **11,2 M** |
| Tokeny myślenia | 0,42 M | 9,05 M | **9,5 M** |

Czas zegarowy (94 h) jest zawyżony. W tym czasie na PC szły też inne projekty, Strata była restartowana, a orkiestrator czasem całą noc czekał na odpowiedź na pytanie. Dlatego liczę aktywny czas: suma odstępów między kolejnymi zdarzeniami w transkryptach, z pominięciem przerw dłuższych niż 5 min. Wychodzi ok. 70 h, prawie dokładnie tyle co suma czasów odpowiedzi modelu (69,7 h). Model nie miał wyłączności na GPU, więc część z tych 70 h mogła być czekaniem w kolejce za innymi projektami. Realny czas jest więc raczej niższy niż wyższy.

Średnio wychodzi ok. 82 tokenów wyjścia na sekundę. Ta liczba dzieli wszystkie wygenerowane tokeny przez cały czas odpowiedzi, razem z prefillem 37 M tokenów spoza cache.

### Narzędzia, których użył model

| Narzędzie | Orkiestrator | Podagenci |
|---|---|---|
| read_file | 243 | 3 818 |
| grep_search | 62 | 2 183 |
| run_shell_command | 308 | 1 697 |
| edit | 27 | **1 112** |
| write_file | 34 | 95 |
| agent (start podagenta) | 139 | 4 |
| Chrome DevTools (evaluate, screenshot, navigate…) | | ok. 290 |
| ask_user_question | 5 | |

Model czytał kod ok. 4 razy częściej, niż go edytował: 6 000 odczytów i wyszukiwań na ok. 1 270 zapisów.

## 4. Sprzęt (PC „gaming”)

| | |
|---|---|
| GPU | **2× NVIDIA GeForce RTX 3060 12 GB** (razem 24 GB VRAM), sterownik 616.92. Podczas pracy zajęte ok. 9,9 i 10,2 GB |
| CPU | AMD Ryzen 5 1600 (6 rdzeni / 12 wątków, 2017 r.) |
| RAM | 48 GB. Proces silnika zajmuje ok. 31 GB (część ekspertów MoE trzymana w RAM) |
| System | Windows. Dostęp z Maca przez Tailscale i tunel SSH (`localhost:8090`) |

## 5. Model i ustawienia

**Model:** Qwen4 35B-A3B (MoE, ok. 3 B aktywnych parametrów na token), kwantyzacja **Unsloth UD-Q5_K_XL**. Pliki GGUF mają razem ok. 40 GB, czyli więcej niż VRAM. Jest też projektor wizyjny (mmproj BF16), więc model widzi zrzuty ekranu.

**Silnik:** Strata 0.1.79 (q4_lite, CUDA 13), serwer zgodny z OpenAI na `127.0.0.1:8090`, `--parallel 1`. Najważniejsze flagi:

- `--max-context 262144`: okno 256 k
- `--kv fp16`, `--kv-resident 16384`: KV cache, z czego 16 k stale w VRAM
- `--expert-cache auto` z profilem ekspertów `40x256`: gorące eksperty siedzą w VRAM, reszta w RAM
- `--layer-split auto`: rozkład warstw na 2 GPU
- `--prefill 4096`
- `--mtp … --spec 3 --spec-min-p 0.5`: dekodowanie spekulatywne przez głowicę MTP
- `--conversation-cache-min-free-mib 8192`: cache prefiksu rozmowy (stąd 92% trafień)
- `--vision`

**Klient:** Qwen Code 0.29.10 w trybie YOLO (bez pytań o zgodę), `reasoningEffort: medium`, temperature 0.7, top_p 0.8, `contextWindowSize 262144`, `maxToolCallsPerTurn 200`, MCP chrome-devtools do testów w przeglądarce.

## 6. Proces

1. **Briefy:** specyfikacja w `brief/`. Plan kamieni milowych M0–M18 w `09-ORCHESTRATOR.md`, testy akceptacyjne w `07-TESTS.md`, referencja C linuxdoom-1.10 w `references/`.
2. **Orkiestrator:** Qwen Code w panelu terminala (herdr) bierze kolejny wiersz planu i dla każdego podzadania uruchamia świeżego podagenta `milestone-worker`, z czystym kontekstem. Jest też zapasowa pętla `tools/auto-run.sh`.
3. **Podagent:** czyta brief i odpowiedni plik C, pisze moduł JS, test node, odpala testy. Wynik zapisuje w PROGRESS.md jako wiersz `step:` i znacznik `## … DONE`. Testy w przeglądarce robi przez `tools/doom-eval.mjs` (headless Chrome) albo Chrome DevTools MCP i API testowe `window.__doom`.
4. **Nadzór (Claude Code na Macu):** co godzinę raport z crona i monitor transkryptów (DONE / LOOP_DETECTED / BLOCKED / zerwany tunel / brak postępu). Na zgodę użytkownika Claude:
   - podzielił M18 na mniejsze zadania (M18a–f, potem M18c1/c2), gdy jedno podzadanie kręciło się 70 min;
   - podał sprawdzone pozycje do testów (drzwi, wyjście, magazynek, zombie), gdy model nie mógł ich znaleźć na mapie;
   - naprawił jeden błąd: broni nie było widać, bo `R_DrawPlayerSprites` było TODO od M8h, a `NUMPSPRITES` = 5 zamiast 2;
   - przeformułował jeden komentarz, który łapał się na grep zakazanych API.

   Reszta kodu to praca modelu.

**Incydenty:** kilkadziesiąt pętli LOOP_DETECTED, po których orkiestrator sam wznawiał zadanie. Zerwany tunel SSH do Strata (ECONNREFUSED), ostatni raz 16.12 o 04:37. W M18 dwa podzadania się zawiesiły i trzeba je było podzielić.

## 7. Co nie działało i gdzie trzeba było interweniować

**Główny problem: za duże zadania.** Qwen dobrze pisze kod, gdy dostanie jedno małe, konkretne zadanie. Gdy dostawał cały kamień milowy (np. „port specjali linii i sektorów”), zaczynał od planowania i czytania. Robił 40+ odczytów i grepów plików C, zanim cokolwiek edytował, i kończył na `LOOP_DETECTED`: Qwen Code przerywa sesję, gdy model powtarza te same wywołania. Pętle w transkryptach orkiestratora:

| Dzień | Wpisy LOOP_DETECTED | Wpisy zerwanego tunelu (ECONNREFUSED) |
|---|---|---|
| 12.12 | ok. 25 | ok. 28 |
| 13.12 | ok. 57 | – |
| 14.12 | ok. 89 | ok. 64 |
| 15.12 | ok. 44 | ok. 15 |
| 16.12 | kilka (M18c) | – |

(To liczba wpisów w logu, a jedno zdarzenie bywa zapisane 2–3 razy, więc faktycznych pętli było mniej.)

**Interwencje.** Za każdym razem: przerwanie podagenta, napisanie mniejszego briefu `brief/NN-…-SMALL.md`, dopisanie wierszy do planu orkiestratora.

| Brief | Kiedy | Co się działo | Co pomogło |
|---|---|---|---|
| 10-M6-SMALL | 12.12 | M6 (renderer ścian) za duże: kontekst zapełnił się, zanim powstała linia kodu | podział na małe zadania z numerami linii w C |
| 11-M6-PART2 | 12.12 | pułapki portu wskaźników C (ujemne offsety `lastopening - x1`) | brief z gotowym opisem, jak to przenieść |
| 12-M8-SMALL | 13.12 | sprite'y: model nie wiedział, co już istnieje, a co jest zaślepką | lista istniejących funkcji i zaślepek do zastąpienia |
| 13-M10-SMALL | 13.12 | pierwsza próba M10 (pętla gry, input) nic nie zapisała | 11 małych zadań |
| 14-M11-SMALL | 14.12 | M11 (drzwi, windy, przełączniki): kolejne próby kończyły się LOOP_DETECTED | 15 zadań, jedno na podagenta |
| 15-TOOLS | 14.12 | dwie próby M11n zrobiły pracę i ją straciły, bo zapętliły się przed zapisem w PROGRESS | narzędzia TLa–TLe: parser C (`tools/c-parse.mjs`), eval w headless Chrome, zasada „zapisz krok od razu”, auto-run |
| 16-M12-SMALL | 14.12 | M12: planowanie kończyło się pętlą | 12 zadań |
| 17-M13-SMALL | 15.12 | M13 (broń): pętla bez jednego zapisanego kroku | 18 zadań |
| 18-M14-SMALL | 15.12 | M14 (potwory): to samo | 18 zadań |
| 19-M16-SMALL | 16.12 | M16 (menu, intermission): po pierwszej próbie tylko plan i pętla | podział |
| 20-M17-SMALL | 16.12 | M17 (dźwięk, muzyka): node nie ma AudioContext | brief z zasadami (`if (ctx)`) |
| 21-M18-SMALL | 16.12 | M18 (testy akceptacyjne): M18c kręciło się 70 min, potem M18c1 34 min | podział na M18a–f i c1/c2 oraz **sprawdzone współrzędne** drzwi, wyjścia, magazynka i zombie |

**Inne problemy:**

- **Tunel SSH do Strata się zrywał.** Przez kilka godzin w sumie każde wywołanie kończyło się błędem ECONNREFUSED, aż tunel wstał ponownie.
- **Szukanie na mapie.** W testach przeglądarkowych model nie umiał sam znaleźć miejsca stojąc w którym można otworzyć drzwi albo podnieść magazynek. Kręcił się teleportami po mapie. Pomogło podanie gotowych współrzędnych, sprawdzonych wcześniej przez Claude'a.
- **Pułapki Dooma, których model nie wyłapał:** pierwsze wciśnięcie „użyj” po spawnie jest połykane, teleport nie podnosi przedmiotów, a `__doom.state().player.ammo` było zaślepką.
- **Niewidoczna broń.** Wszystkie testy przechodziły, a broni na ekranie nie było. `R_DrawPlayerSprites` zostało jako TODO od M8h, a `NUMPSPRITES` = 5 zamiast 2. Wyłapał to dopiero człowiek grający w przeglądarce, naprawił Claude.
- **Czarne zrzuty z headless Chrome.** Obraz trzeba było sprawdzać w normalnej przeglądarce albo odczytywać stan gry przez API.

**Lekcja:** lokalny 35B-A3B pisze poprawny kod, ale nie umie sam podzielić dużej pracy, a kiedy utknie, kręci się w kółko, zamiast się zatrzymać. Najlepiej sprawdziło się 1 zadanie = 1 podagent z czystym kontekstem, brief z numerami linii w C, zapis postępu po każdym kroku i nadzór, który po 2 nieudanych próbach dzieli zadanie.

## 8. Porównanie z modelami w chmurze (szacunek)

Wszystkie ceny liczone dla tych samych tokenów: 483 M wejścia (445,6 M z cache, 37,4 M spoza cache) i 20,7 M wyjścia (11,2 M odpowiedzi + 9,5 M myślenia, bo myślenie jest płatne jak wyjście). Stawki pochodzą z cenników zebranych przy wcześniejszym porównaniu i są przybliżone.

| Model | Stawki za 1 M (wej. / wyj. / cache) | Koszt bez cache | Koszt z cache | Czas całego projektu |
|---|---|---|---|---|
| **Lokalny Qwen4 35B-A3B Q5 (2× RTX 3060)** | – | **0 $** + prąd ok. 28 kWh (ok. 7 $) | – | **ok. 70 h aktywnej pracy** (zmierzone) |
| Qwen4-35B-A3B przez API (Alibaba) | 0,06 / 0,36 / ok. 0,003 | ok. 36 $ | **ok. 11 $** | ok. 20–30 h |
| GLM 5.3 (Z.ai) | 1,40 / 4,40 / 0,26 | ok. 770 $ | **ok. 260 $** | ok. 25–35 h |
| Qwen4-Max | 1,50 / 4,24 / – | ok. 810 $ | – | ok. 40–60 h |
| Sonnet 5.5 | 2 / 10 / 0,10 | ok. 1 170 $ | **ok. 330 $** | ok. 16–24 h |

- Czasy dla API to szacunek: typowe prędkości dostawców, a do tego wykonywanie narzędzi (testy node, Chrome, czytanie plików C), którego żaden model nie przyspieszy.
- Mocniejsze modele (Sonnet, GLM) najpewniej zużyłyby mniej tokenów: mniej pętli, powtórek i dzielenia zadań. Realny koszt mógłby wyjść ok. połowę niższy, czyli Sonnet ok. 150–200 $.
- Bez cache koszt rośnie 3–4×, bo 92% wejścia to ten sam powtarzany kontekst.

## 9. Do zrobienia

- Ręczna lista kontrolna z M18f: klawiatura i mysz, wygląd, drzwi, strzał, dźwięk, przejście MAP01 do końca.
- Wczytywanie kilku WAD-ów naraz (IWAD + PWAD): plan w `todo.md`.
