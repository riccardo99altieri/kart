# Specifica Pista Karting per AI: "Bagno"
> Stanza da bagno

## 1. Istruzioni Operative per l’Agente AI (Antigravity / Claude Code)
Questo pacchetto contiene tutto il necessario per implementare il circuito nel progetto di gioco:
- `01_mappa_blueprint_2d.png`: Planimetria 2D con superfici, guardrail, zone di vuoto e ID univoci (`S1`, `E1`, `CP1`, `Z1`, `SC1`...).
- `02_mappa_altimetria_2d.png`: Mappa termica delle altitudini e incroci ponte/sottopasso.
- `03_profilo_altimetrico.png`: Grafico longitudinale Distanza vs Altitudine con pendenze e salti.
- `04_anteprima_3d.png`: Vista isometrica 3D di riferimento per volumi e quote.
- `track_data.json`: Geometria campionata esatta in metri (`sampledGeometry.mainTrack`, `branches`, `zones`, `entities`) pronta per generare mesh/spline procedurali o posizionare prefab.

- **Engine target**: Generico (Engine-Agnostic)
- **Convenzione Coordinate (Y-Up)**: `[X, Y, Z]` dove `Y` è l’altitudine verticale (+alto), `X` Est, `Z` Sud.
- **Passo di campionamento JSON**: ogni **4m** | **Larghezza riferimento Kart**: 2.2m.

## 2. Panoramica & Note Generali di Game Design
- **Tema / Ambientazione**: Non specificato
- **Tipologia / Giri**: Circuito chiuso (3 giri) · Senso Orario
- **Metriche**: Lunghezza **2858m** · Quota min/max **-11.7m / 30.3m** (Dislivello 42.0m) · Pendenza max **69.5%**
- **Protezioni**: 95% lati protetti (Guardrail/Muro) · 0% lati esposti al vuoto (`void_drop`) · Sovrappassi: **3** · Salti nel vuoto: **2**
- **Bordi laterali**: ogni lato ha una _barriera_ (`leftEdge`/`rightEdge`) e una _banchina_ di terreno (`leftShoulder`/`rightShoulder`: `terrain` + `widthM`). La banchina è la fascia di terreno (erba, sterrato, sabbia, acqua, lava, vuoto…) tra il bordo pista e la barriera: con `widthM = 0` la barriera sta direttamente sul bordo; con barriera `none` la pista finisce direttamente sul terreno indicato.

**Note dell’autore:**
In questa pista i kart si "rimpiccioliscono", correndo dentro una stanza da bagno. rendila realistica aggiungendo l'arredo tipico; si parte nella vasca da bagno e poi dopo si passa anche sull'asse del gabinetto

## 3. Sezioni della Pista (`S1`, `S2`...)
_Nessuna sezione nominata definita._

## 4. Altimetria, Sovrappassi, Rampe & Salti nel Vuoto
### Incroci Ponte / Sottopasso
- **Incrocio #1**: **Pista Principale** (quota `+19.4m` @ s=1707m) passa sopra **Pista Principale** (quota `+-5.7m` @ s=2087m) → Luce verticale netta **25.2m**.
- **Incrocio #2**: **Pista Principale** (quota `+20.0m` @ s=1792m) passa sopra **Scorciatoia 1** (quota `+-5.7m` @ s=54m) → Luce verticale netta **25.7m**.
- **Incrocio #3**: **Pista Principale** (quota `+-8.7m` @ s=2278m) passa sopra **Scorciatoia 1** (quota `+-9.9m` @ s=319m) → Luce verticale netta **1.2m**.

### Tratti con Configurazione Specifica (Superfici, Guardrail/Vuoto, Rampe)
- **Nodo #1 → #2** (z: 0.0m, largh. 25m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #2 ⇢ #3: VUOTO** — la pista si interrompe (z: 30.0m → 0.0m), nessun asfalto né barriera tra i due nodi; il nodo #3 inizia un pezzo di circuito staccato.
- **Nodo #3 ⇢ #4: VUOTO** — la pista si interrompe (z: 0.0m → 0.0m), nessun asfalto né barriera tra i due nodi; il nodo #4 inizia un pezzo di circuito staccato.
- **Nodo #4 → #5** (z: 0.0m, largh. 25m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #5 → #6** (z: 30.0m, largh. 25m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #17 → #18** (z: 19.5m, largh. 25m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Aperto`
- **Nodo #26 → #27** (z: -11.0m, largh. 25m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Aperto`
- **Nodo #30 → #31** (z: -11.7m, largh. 25m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Aperto`

## 5. Scorciatoie e Percorsi Secondari (`SC1`...)
### SC1: Scorciatoia 1
- **Tipo**: Scorciatoia · **Requisito**: Nessuno (Percorso libero) · **Guadagno stimato**: ~1.5s
- **Descrizione per AI**: Tubo. ci si accede cadendo nel water. si esce poi dentro alla vasca da bagno, dallo scarico dell'acqua.


## 6. Zone Terreno, Sterrato & Caduta nel Vuoto (`Z1`...)
### Z1: Vasca da bagno (Pozza / Acqua Bassa)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0.8x` · **Aderenza**: `0.75x` · **Respawn**: No · **Tagliabile con Boost/Fungo**
- **Comportamento**: Si parte dentro una vasca da bagno, all'interno, con acqua bassa che fa andare un pochino più lenti.

### Z2: Area 2 (Area Sterrato Fuoripista)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0.55x` · **Aderenza**: `0.7x` · **Respawn**: No
- **Comportamento**: Water.

### Z3: Area 3 (Area Sterrato Fuoripista)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0.2x` · **Aderenza**: `0.7x` · **Respawn**: No · **Tagliabile con Boost/Fungo**
- **Comportamento**: Zona che rallenta, serve per farti passare tra i due punti senza gard rail, ma serve un boost altrimenti si perde tempo, quindi metti un terreno che rallenta di molto


## 7. Nemici (Logica IA & Comportamento) e Ostacoli
### O2: Ostacolo 1 (Ostacolo)
- **Posizione 3D**: `[-735.5, -7.594, 357.3]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Rimbalzo / Spinta Indietro
- **Dettagli**: Paperella Gialla di plastica gigante

### O1: Ostacolo 2 (Ostacolo)
- **Posizione 3D**: `[-780.9, -13.6, 202.6]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Rimbalzo / Spinta Indietro
- **Dettagli**: Paperella di plastica gialla gigante


## 8. Elementi di Gameplay (Partenza, Checkpoint, Cubi Oggetto, Boost, Rampe, Note)
| ID | Tipo | Nome | Posizione 3D | s (m) | Dettagli & Note AI |
|---|---|---|---|---|---|
| **SF1** | Partenza | Linea Partenza / Traguardo | `[-730.533, -11.933, 275.155]` | 345m | Linea di partenza e traguardo con griglia a 2 file. |
| **J2** | Rampa | Rampa 1 | `[-595.7, -6.3, 138.8]` | 1063m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo se presa bene, in derapara, ti fa tagliare un po' di curva |
| **IB6** | Cubi | Cubi 1 | `[-590.5, -7.283, 133.1]` | 1065m | Formazione: single · Fila di cubi oggetto lungo la carreggiata. |
| **N3** | Nota AI | Nota AI 1 | `[-360.2, 20.867, -229.5]` | 2002m | Qui si può cadere a destra e finnire dentro al water. sembra che si cada e si muoia, ma in realtà porta ad un tunnel - scorciatoia. deve essere leggermente più breve della strada normale se guidato normalmente. più lento però se si prende la scorciatoia indicata al punto nota N2 |
| **N4** | Nota AI | Nota AI 2 | `[-685.5, -11.045, -84.7]` | 2505m | Scorciatoia a cui faccio riferimento nella nota N1 |
| **N1** | Nota AI | Nota AI 3 | `[-892.6, 5.493, 122.8]` | 132m | In questa sezione ignora la "pista", dentro la vasca da bagno tutta la vasca è percorribile |
| **IB3** | Cubi | Cubi 2 | `[-663.3, -8.061, 294.1]` | 399m | Formazione: row_5, mobili · Fila di cubi oggetto lungo la carreggiata. |
| **IB2** | Cubi | Cubi 3 | `[-838.9, -13.388, 228]` | 247m | Formazione: row_5, mobili · Fila di cubi oggetto lungo la carreggiata. |
| **IB1** | Cubi | Cubi 4 | `[-803.357, -12.235, 169.879]` | 217m | Formazione: single, mobili |
| **IB4** | Cubi | Cubi 5 | `[-717.3, 2.244, 402.1]` | 461m | Formazione: single, mobili |
| **IB10** | Cubi | Cubi 6 | `[-756.1, -11.653, 12.1]` | 2611m | Formazione: single · Fila di cubi oggetto lungo la carreggiata. |
| **IB9** | Cubi | Cubi 7 | `[-604.2, -11.443, 7.6]` | 2564m | Formazione: single |
| **IB8** | Cubi | Cubi 8 | `[-595.8, -9.825, -191.9]` | 2403m | Formazione: single · Fila di cubi oggetto lungo la carreggiata. |
| **B3** | Boost | Boost 1 | `[-717.1, -13.711, 176.9]` | 272m | Forza: medium (1.2s) · Pannello boost standard. |
| **B4** | Boost | Boost 2 | `[-786.7, -12.441, 300.7]` | 334m | Forza: medium (1.2s) · Pannello boost standard. |
| **B1** | Boost | Boost 3 | `[-829.154, -7.666, 131.626]` | 171m | Forza: medium (1.2s) · Pannello boost standard. |
| **B5** | Boost | Boost 4 | `[-709.6, -9.6, 305.3]` | 382m | Forza: medium (1.2s) · Pannello boost standard. |
| **B2** | Boost | Boost 5 | `[-827.6, -13.2, 187.1]` | 238m | Forza: medium (1.2s) · Pannello boost standard. |
| **IB5** | Cubi | Cubi 9 | `[-486.023, -6.636, 411.155]` | 753m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB7** | Cubi | Cubi 10 | `[-345.099, 10.949, -65.061]` | 1607m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **B6** | Boost | Boost 6 | `[-375.437, -3.559, 136.066]` | 1369m | Forza: medium (1.2s) · Pannello boost standard. |
| **J1** | Rampa | Rampa 2 | `[-854.351, 30.457, 84.481]` | 100m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. |
| **N2** | Nota AI | Nota AI 4 | `[-681.7, 22.944, 413.6]` | 478m | Alla fine della vasca rendila un po' "conica" per convogliare le macchine sulla salita che li fa uscire dalla vasca |