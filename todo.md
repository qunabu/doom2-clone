# TODO (na później)

## Multi-WAD (IWAD + PWAD), jak w oryginalnym silniku

Silnik powinien umieć wczytać kilka plików WAD naraz, np. IWAD + własna mapa / mod.

- `game/src/w_wad.js`: dodać `W_InitMultipleFiles(urls)` i `W_AddFile(buffer)` wzorem `w_wad.c`
  z linuxdoom-1.10 — lumpy kolejnych plików dopisywane na koniec `lumpinfo`.
  `W_CheckNumForName` już szuka od końca, więc lump z późniejszego pliku (PWAD) wygrywa.
- `game/src/main.js`: IWAD wybierany jak teraz (`WAD_URLS`: DOOM2.WAD → doom2.wad → freedoom2.wad),
  potem dodatkowe pliki z parametru URL `?file=a.wad,b.wad` (odpowiednik `-file`).
- PWAD z nowymi sprite'ami/flatami wymaga obsługi `S_START/S_END`, `F_START/F_END`
  (`R_InitSpriteLumps`, `R_InitFlats` biorą zakres między markerami) — sprawdzić.
- Testy: node test na dwóch małych syntetycznych WAD-ach (podmiana lumpu), w przeglądarce
  `?file=` z małym PWAD-em z mapą MAP01.
- Plik IWAD użytkownik dostarcza sam (np. DOOM2.WAD kupiony na Steam/GOG) do katalogu `wad/`.
