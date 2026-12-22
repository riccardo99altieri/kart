# Kart "Basico": specifiche per modello e texture

Asset per un gioco di kart da smartphone (three.js, WebGL). Si vede quasi sempre **da dietro e un po' dall'alto**, da circa 6 metri: retro, ruote posteriori, motore, scarichi e casco sono le parti che contano di più.

## Stile

Cartoon nelle forme, realistico nei materiali, colori molto saturi. Forme gonfie, smussate e compatte, proporzioni da giocattolo: ruote grosse, scocca corta, pilota con casco grande. Le superfici invece sembrano vere: vernice lucida con piccoli graffi sugli spigoli, gomma con battistrada inciso, metallo spazzolato sugli scarichi, cuciture sul sedile e sulla tuta. Niente aspetto da plastica grigia, niente fotorealismo cupo. Nessun marchio, logo o scritta, e nessuna somiglianza con personaggi o kart di giochi esistenti.

## Come lavorare

- Blender 5.2, senza interfaccia: `"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python assets/sorgenti/crea_kart.py`
- Lo script `assets/sorgenti/crea_kart.py` deve ricostruire tutto da zero: modello, UV, materiali, esportazione e immagini di controllo.
- Texture: generate le immagini di base con lo strumento per immagini di Gemini, poi montate nell'atlante dallo script.
- Scrivere **solo** dentro `assets/`. Non toccare `src/`, `tests/`, `tools/`, né git. Non installare niente.

## File da consegnare

| File | Contenuto |
| --- | --- |
| `assets/kart-basico.glb` | modello con texture incorporate, massimo 1,5 MB |
| `assets/sorgenti/crea_kart.py` | script che lo genera |
| `assets/sorgenti/kart-basico.blend` | scena salvata |
| `assets/sorgenti/texture/*.png` | immagini di base |
| `assets/controllo/*.png` | render 1000x700: `dietro`, `tre-quarti-dietro`, `tre-quarti-davanti`, `lato`, `muso-stretto` |

## Orientamento e misure

Unità in metri. **Nel GLB**: Y in alto, il muso guarda verso **+Z**, terra a Y = 0, origine al centro del kart. (In Blender quindi: Z in alto, muso verso **-Y**, esportazione con "+Y Up".) Trasformazioni tutte applicate, scala 1.

| Misura | Valore |
| --- | --- |
| Assale anteriore | Z = +0,76 |
| Assale posteriore | Z = -0,70 |
| Altezza assali | Y = 0,30 |
| Mezza larghezza scocca | 0,46 massimo (0,55 con le fiancate) |
| Lunghezza scocca | da Z = -1,20 (scarichi) a Z = +1,25 (punta) |
| Altezza cima del casco | circa Y = 1,42 |
| Ruote (aggiunte dal gioco) | raggio 0,30, larghezza 0,25, centro a X = ±0,73: lasciare libero lo spazio |

## Oggetti nel GLB (nomi esatti)

Il gioco deforma il kart in base alle statistiche, perciò i pezzi devono essere separati.

1. **`Scocca`**: telaio, muso, fiancate, sedile, motore, scarichi, paraurti, volante, assali. Una mesh sola. Contiene una shape key chiamata **`muso_stretto`**: a 1 il muso (tutto ciò che sta oltre Z = +0,25) si stringe progressivamente fino al 50% della larghezza in punta e si allunga di 0,14 in avanti; dietro Z = +0,25 non cambia niente.
2. **`Pilota`**: busto, braccia verso il volante, casco con visiera. Seduto in posizione, origine in (0, 0, 0). Niente gambe visibili.
3. **`Ruota`**: una sola ruota, centrata nell'origine, **raggio 1 e larghezza 1** (da X = -0,5 a X = +0,5), asse di rotazione X. Il gioco la copia quattro volte e la scala.
4. **`RuotaTassellata`**: stesse regole, versione fuoristrada con tasselli grossi verde acido che sporgono fino a raggio 1,15.

## Materiali (nomi esatti, massimo due)

1. **`Vernice`**: solo le parti che prendono il colore del giocatore (carrozzeria, cresta del casco). La texture deve essere **in scala di grigi molto chiara** (bianco con ombre, graffi e bordi consumati), perché il gioco la moltiplica per il colore scelto. Compare in `Scocca` e `Pilota`.
2. **`Dettagli`**: tutto il resto, con i suoi colori: gomma, metallo, sedile, tuta, visiera, striscia crema sul cofano, tasselli.

Entrambi usano **un unico atlante 1024x1024** come colore base (baseColorTexture), JPEG o WebP dentro il GLB. Nessuna normal map, metallic map o roughness map: luci, ombre di contatto e riflessi larghi vanno dipinti nella texture. Niente colori per vertice, niente luci, niente telecamere nel GLB.

## Limiti

| Oggetto | Triangoli massimi |
| --- | --- |
| `Scocca` | 4500 |
| `Pilota` | 2000 |
| `Ruota` | 700 |
| `RuotaTassellata` | 1100 |

In gara ci sono otto kart insieme su un telefono, quindi questi limiti sono rigidi. Facce solo verso l'esterno, normali coerenti, smooth shading con spigoli vivi dove serve.

## Controlli prima di consegnare

Riaprire il GLB in Blender e verificare: nomi, misure, orientamento, triangoli, shape key, due materiali, un'immagine sola, peso del file. Guardare i render di controllo e correggere ciò che non va: pezzi staccati, compenetrazioni, texture stirate, parti piatte o senza dettaglio.

## La collezione (`assets/collezione.glb`)

Cinque kart e cinque personaggi in un file solo (massimo 1,6 MB), con un secondo atlante 1024x1024 condiviso e gli stessi due materiali. Orientamento, assali, posto di guida e volante sono quelli del Basico, così ogni personaggio entra in ogni kart. `<id>` è quello di `src/sim/roster.js`.

| Oggetto | Regole | Triangoli massimi |
| --- | --- | --- |
| `Scocca_<id>` | come `Scocca`, con `muso_stretto` | 4500 |
| `Ruota_<id>` | come `Ruota`: raggio 1, larghezza 1, lato bello verso +X; le misure vere sono in `KART_LOOK` | 950 |
| `Pilota_<id>` | come `Pilota`, ma senza il braccio destro | 2800 |
| `Braccio_<id>` | braccio destro (X negativa), origine nella spalla: (-0,205, 0,695, -0,105) | 250 |

Ogni scocca e ogni personaggio deve avere qualcosa in `Vernice`: è così che in gara si riconosce il giocatore.
