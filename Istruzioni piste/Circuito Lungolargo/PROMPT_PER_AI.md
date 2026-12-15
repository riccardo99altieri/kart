# Specifica Pista Karting per AI: "Circuito lungolargo nello spazio"
> Pista lunga e larga 

## 1. Istruzioni Operative per l’Agente AI (Antigravity / Claude Code)
Questo pacchetto contiene tutto il necessario per implementare il circuito nel progetto di gioco:
- `01_mappa_blueprint_2d.png`: Planimetria 2D con superfici, guardrail, zone di vuoto e ID univoci (`S1`, `E1`, `CP1`, `Z1`, `SC1`...).
- `02_mappa_altimetria_2d.png`: Mappa termica delle altitudini e incroci ponte/sottopasso.
- `03_profilo_altimetrico.png`: Grafico longitudinale Distanza vs Altitudine con pendenze e salti.
- `04_anteprima_3d.png`: Vista isometrica 3D di riferimento per volumi e quote.
- `track_data.json`: Geometria campionata esatta in metri (`sampledGeometry.mainTrack`, `branches`, `zones`, `entities`) pronta per generare mesh/spline procedurali o posizionare prefab.

- **Engine target**: Generico (Engine-Agnostic)
- **Convenzione Coordinate (Y-Up)**: `[X, Y, Z]` dove `Y` è l’altitudine verticale (+alto), `X` Est, `Z` Sud.
- **Passo di campionamento JSON**: ogni **4m** | **Larghezza riferimento Kart**: 1.5m.

## 2. Panoramica & Note Generali di Game Design
- **Tema / Ambientazione**: Ambientata nello spazio, Pista fatta di oro. 
- **Tipologia / Giri**: Tracciato Point-to-Point (A → B) · Percorso A → B
- **Metriche**: Lunghezza **1541m** · Quota min/max **-2.7m / 7.5m** (Dislivello 10.2m) · Pendenza max **19.2%**
- **Protezioni**: 0% lati protetti (Guardrail/Muro) · 0% lati esposti al vuoto (`void_drop`) · Sovrappassi: **0** · Salti nel vuoto: **1**
- **Bordi laterali**: ogni lato ha una _barriera_ (`leftEdge`/`rightEdge`) e una _banchina_ di terreno (`leftShoulder`/`rightShoulder`: `terrain` + `widthM`). La banchina è la fascia di terreno (erba, sterrato, sabbia, acqua, lava, vuoto…) tra il bordo pista e la barriera: con `widthM = 0` la barriera sta direttamente sul bordo; con barriera `none` la pista finisce direttamente sul terreno indicato.

**Note dell’autore:**
Deve essere una pista a giro unico (se vuoi dividila in tre sezioni per far capire quanto manca). 
non devi seguire esattamente le dimensioni presentate in questo progetto: è importante che la realizzi facendola risultare lunga (durata di percorrenza un po' più lunga rispetto alla media dei tre giri delle altre piste)  e larga.

## 3. Sezioni della Pista (`S1`, `S2`...)
_Nessuna sezione nominata definita._

## 4. Altimetria, Sovrappassi, Rampe & Salti nel Vuoto
- Nessun incrocio verticale rilevato tra tratti.

### Tratti con Configurazione Specifica (Superfici, Guardrail/Vuoto, Rampe)
- **Nodo #1 → #2** (z: 0.0m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #2 → #3** (z: 0.3m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #3 → #4** (z: 7.5m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #4 → #5** (z: 0.0m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #5 → #6** (z: -2.0m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #6 → #7** (z: -1.9m, largh. 40m, banking 0°): **Vuoto / Salto (No Strada)** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #7 → #8** (z: -2.0m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`
- **Nodo #8 → #1** (z: 7.0m, largh. 40m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto`, Bordo DX: `Aperto`

## 5. Scorciatoie e Percorsi Secondari (`SC1`...)
### SC1: Scorciatoia 1
- **Tipo**: Scorciatoia · **Requisito**: Stella / Invincibilità consigliata · **Guadagno stimato**: ~1.5s
- **Descrizione per AI**: Nessuna descrizione aggiuntiva.


## 6. Zone Terreno, Sterrato & Caduta nel Vuoto (`Z1`...)
_Nessuna zona speciale definita._

## 7. Nemici (Logica IA & Comportamento) e Ostacoli
### E1: Pianta Piranha
- **Archetipo**: Blocco Cadente (stile Thwomp)
- **Posizione 3D**: `[-305, 2.555, -125]` (s ≈ 634m lungo la pista, offset laterale 0.9m, raggio 3m)
- **Movimento**: Statico / Scatta sul posto · **Velocità**: 6 m/s · **Raggio trigger**: 12m · **Effetto impatto**: Testacoda (Spin Out)
- **Descrizione Comportamento per AI**: Resta ancorata sul bordo e scatta verso il centro pista a intervalli di 2.5s o quando un kart entra nel raggio di attivazione. Se colpisce il kart lo fa testacoda (spin_out).

### E3: Nemico lento camminante
- **Archetipo**: Granchio / Creatura Pattuglia
- **Posizione 3D**: `[-210, 2.447, -35]` (s ≈ 762m lungo la pista, offset laterale 1.7m, raggio 3m)
- **Movimento**: Statico / Scatta sul posto · **Velocità**: 6 m/s · **Raggio trigger**: 12m · **Effetto impatto**: Testacoda (Spin Out)
- **Waypoints pattuglia**: W1=[-190, 2.4, -35], W2=[-200, 2.4, -20], W3=[-210, 2.4, -35], W4=[-215, 2.5, -40], W5=[-230, 2.5, -45], W6=[-205, 2.5, -60]
- **Descrizione Comportamento per AI**: _Nessuna descrizione fornita._

### E2: nemico camminante
- **Archetipo**: Granchio / Creatura Pattuglia
- **Posizione 3D**: `[-220, 2.506, -60]` (s ≈ 730m lungo la pista, offset laterale -2.5m, raggio 3m)
- **Movimento**: Pattuglia Avanti-Indietro (su Waypoint) · **Velocità**: 6 m/s · **Raggio trigger**: 12m · **Effetto impatto**: Testacoda (Spin Out)
- **Waypoints pattuglia**: W1=[-220, 2.5, -70], W2=[-245, 2.5, -55], W3=[-205, 2.5, -50], W4=[-210, 2.4, -30], W5=[-180, 2.4, -25], W6=[-210, 2.5, -65]
- **Descrizione Comportamento per AI**: _Nessuna descrizione fornita._

### E4: Nemico camminante
- **Archetipo**: Granchio / Creatura Pattuglia
- **Posizione 3D**: `[-170, 2.317, -20]` (s ≈ 804m lungo la pista, offset laterale -12.5m, raggio 3m)
- **Movimento**: Pattuglia Avanti-Indietro (su Waypoint) · **Velocità**: 6 m/s · **Raggio trigger**: 12m · **Effetto impatto**: Testacoda (Spin Out)
- **Waypoints pattuglia**: W1=[-200, 2.4, -10], W2=[-195, 2.4, -50], W3=[-240, 2.5, -80], W4=[-235, 2.5, -50], W5=[-160, 2.3, -15], W6=[-185, 2.3, 0]
- **Descrizione Comportamento per AI**: _Nessuna descrizione fornita._

### O1: Ostacolo 1 (Ostacolo)
- **Posizione 3D**: `[-664.138, 1.41, -124.3]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O2: Ostacolo 2 (Ostacolo)
- **Posizione 3D**: `[-541.8, 2.055, -163.554]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O4: Ostacolo 3 (Ostacolo)
- **Posizione 3D**: `[-272.4, 2.555, -116.9]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O3: Ostacolo 4 (Ostacolo)
- **Posizione 3D**: `[-286.9, 2.556, -97.1]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O5: Ostacolo 5 (Ostacolo)
- **Posizione 3D**: `[309.3, 1, 31.8]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O7: Ostacolo 6 (Ostacolo)
- **Posizione 3D**: `[434.8, 3, 17.3]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O6: Ostacolo 7 (Ostacolo)
- **Posizione 3D**: `[431.113, 2.925, -6.9]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.

### O8: Ostacolo 8 (Ostacolo)
- **Posizione 3D**: `[470.326, 3.539, -3.512]` · **Tipo**: Pilastro / Barile · **Distruttibile**: Sì (Stella/Bomba) · **Effetto**: Testacoda (Spin Out)
- **Dettagli**: Ostacolo sulla pista; causa testacoda all’urto.


## 8. Elementi di Gameplay (Partenza, Checkpoint, Cubi Oggetto, Boost, Rampe, Note)
| ID | Tipo | Nome | Posizione 3D | s (m) | Dettagli & Note AI |
|---|---|---|---|---|---|
| **IB1** | Cubi | Cubi 1 | `[-761.426, 0.783, -67.725]` | 136m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB2** | Cubi | Cubi 2 | `[-615.5, 1.7, -141.2]` | 300m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB4** | Cubi | Cubi 3 | `[-265.37, 2.548, -95.309]` | 684m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB5** | Cubi | Cubi 4 | `[-148.926, 2.107, 18.725]` | 847m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB9** | Cubi | Cubi 5 | `[85.002, -2.198, 80.007]` | 1117m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **IB11** | Cubi | Cubi 6 | `[344.8, 1.6, 24]` | 1382m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **SF1** | Partenza | Linea Partenza / Traguardo | `[-885, 0, -10]` | 0m | Linea di partenza e traguardo con griglia a 2 file. |
| **B1** | Boost | Boost 1 | `[-807.2, 0.4, -54.7]` | 85m | Forza: medium (1.2s) · Pannello boost standard. |
| **B2** | Boost | Boost 2 | `[-743.664, 0.85, -62.8]` | 156m | Forza: medium (1.2s) · Pannello boost standard. |
| **B3** | Boost | Boost 3 | `[-499.141, 2.336, -174]` | 423m | Forza: medium (1.2s) · Pannello boost standard. |
| **B4** | Boost | Boost 4 | `[-464.1, 2.444, -196.2]` | 458m | Forza: medium (1.2s) · Pannello boost standard. |
| **J1** | Rampa | Rampa 1 | `[-424.9, 2.5, -185.7]` | 498m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. |
| **J2** | Rampa | Rampa 2 | `[-114.2, 1.8, 29.6]` | 889m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. serve per atterrare sulla scorciatoia |
| **B5** | Boost | Boost 5 | `[-385.137, 2.507, -174.664]` | 539m | Forza: medium (1.2s) · Pannello boost standard. |
| **B6** | Boost | Boost 6 | `[-347.744, 2.531, -140.5]` | 581m | Forza: medium (1.2s) · Pannello boost standard. |
| **B7** | Boost | Boost 7 | `[-337.7, 2.537, -161.5]` | 591m | Forza: medium (1.2s) · Pannello boost standard. |
| **IB6** | Cubi | Cubi 7 | `[-105.082, 1.493, 65.081]` | 910m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB8** | Cubi | Cubi 8 | `[0.271, -2.813, 96.546]` | 1030m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB3** | Cubi | Cubi 9 | `[-575.974, 1.966, -157.568]` | 343m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB10** | Cubi | Cubi 10 | `[220.196, -0.252, 50.89]` | 1255m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **J3** | Rampa | Rampa 3 | `[106.063, -1.919, 75.499]` | 1138m | Angolo 23°, Trick OK · Rampa che copre tutta la larghezza del tracciato. fare in modo che anche senza trick si riesca a sorpassare il gap |
| **IB7** | Cubi | Cubi 11 | `[-30, -2.674, 58]` | 1005m | Formazione: single · Fila di cubi oggetto lungo la carreggiata. |
| **B8** | Boost | Boost 8 | `[-114.985, 1.675, 54.986]` | 896m | Forza: medium (1.2s) · Pannello boost standard. |
| **B9** | Boost | Boost 9 | `[164, -1.254, 76.8]` | 1196m | Forza: medium (1.2s) · Pannello boost standard. |
| **B10** | Boost | Boost 10 | `[204.9, -0.6, 43.6]` | 1239m | Forza: medium (1.2s) · Pannello boost standard. |
| **B11** | Boost | Boost 11 | `[257.411, 0.191, 56.2]` | 1293m | Forza: medium (1.2s) · Pannello boost standard. |
| **B12** | Boost | Boost 12 | `[311.392, 1.038, 20.3]` | 1348m | Forza: medium (1.2s) · Pannello boost standard. |
| **B13** | Boost | Boost 13 | `[364.9, 1.9, 31.6]` | 1403m | Forza: high (2s) · Pannello boost potente |
| **B14** | Boost | Boost 14 | `[434.8, 3, 4.3]` | 1474m | Forza: medium (1.2s) · Pannello boost standard. |