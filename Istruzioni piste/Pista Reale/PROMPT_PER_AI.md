# Specifica Pista Karting per AI: "Circuito Reale"
> Pista regale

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
- **Tema / Ambientazione**: Un giardino molto curato, castello sullo sfondo dove segnato nelle note
- **Tipologia / Giri**: Circuito chiuso (3 giri) · Senso Orario
- **Metriche**: Lunghezza **1984m** · Quota min/max **0.0m / 10.0m** (Dislivello 10.0m) · Pendenza max **2.2%**
- **Protezioni**: 50% lati protetti (Guardrail/Muro) · 42% lati esposti al vuoto (`void_drop`) · Sovrappassi: **1** · Salti nel vuoto: **2**
- **Bordi laterali**: ogni lato ha una _barriera_ (`leftEdge`/`rightEdge`) e una _banchina_ di terreno (`leftShoulder`/`rightShoulder`: `terrain` + `widthM`). La banchina è la fascia di terreno (erba, sterrato, sabbia, acqua, lava, vuoto…) tra il bordo pista e la barriera: con `widthM = 0` la barriera sta direttamente sul bordo; con barriera `none` la pista finisce direttamente sul terreno indicato.

**Note dell’autore:**
Un giardino del castello molto curato, circuito elegante e raffinato. sezione nel vuoto è un ponte su un crepaccio altissimo

## 3. Sezioni della Pista (`S1`, `S2`...)
_Nessuna sezione nominata definita._

## 4. Altimetria, Sovrappassi, Rampe & Salti nel Vuoto
### Incroci Ponte / Sottopasso
- **Incrocio #1**: **Pista Principale** (quota `+9.8m` @ s=151m) passa sopra **Pista Principale** (quota `+6.1m` @ s=1854m) → Luce verticale netta **3.7m**.

### Tratti con Configurazione Specifica (Superfici, Guardrail/Vuoto, Rampe)
- **Nodo #1 → #2** (z: 7.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #2 → #3** (z: 8.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #3 → #4** (z: 9.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #4 → #5** (z: 10.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #5 → #6** (z: 9.6m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #6 → #7** (z: 9.1m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #7 → #8** (z: 8.5m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #8 → #9** (z: 8.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #9 → #10** (z: 7.6m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #10 ⇢ #11: VUOTO** — la pista si interrompe (z: 5.0m → 0.0m), nessun asfalto né barriera tra i due nodi; il nodo #11 inizia un pezzo di circuito staccato.
- **Nodo #11 → #12** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #12 → #13** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #13 → #14** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #14 → #15** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #15 → #16** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #16 → #17** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #17 → #18** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #18 → #19** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #19 → #20** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #20 → #21** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #21 → #22** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #22 → #23** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #23 → #24** (z: 0.0m, largh. 15+15m → 16+15m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 19m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #24 → #25** (z: 0.0m, largh. 16+15m → 15+15m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 19m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #25 → #26** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 19m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #26 → #27** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 19m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #27 → #28** (z: 0.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #28 → #29** (z: 0.0m, largh. 15+15m → 15.5+15m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Guardrail dopo 10m di Erba / Prato`, Bordo DX: `Guardrail dopo 10m di Erba / Prato`
- **Nodo #29 ⇢ #30: VUOTO** — la pista si interrompe (z: 0.0m → 5.0m), nessun asfalto né barriera tra i due nodi; il nodo #30 inizia un pezzo di circuito staccato. — _Sezione di vuoto, al tratto prima presente una rampa per saltare sulla strada sopraelevata succesiva_
- **Nodo #30 → #31** (z: 5.0m, largh. 20+20m → 15+15m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #31 → #32** (z: 5.5m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`
- **Nodo #32 → #1** (z: 7.0m, largh. 30m, banking 0°): **Asfalto** · Pianeggiante · Bordo SX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`, Bordo DX: `Aperto dopo 14m di Vuoto (Caduta + Respawn)`

## 5. Scorciatoie e Percorsi Secondari (`SC1`...)
_Nessuna scorciatoia secondaria definita._

## 6. Zone Terreno, Sterrato & Caduta nel Vuoto (`Z1`...)
### Z1: Prato 1 (Prato / Erba Fuoripista)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0.58x` · **Aderenza**: `0.72x` · **Respawn**: No · **Tagliabile con Boost/Fungo**
- **Comportamento**: Prato laterale attraversabile con boost per tagliare le curve.


## 7. Nemici (Logica IA & Comportamento) e Ostacoli
### E1: Thwomp
- **Archetipo**: Blocco Cadente (stile Thwomp)
- **Posizione 3D**: `[-75, 0, -100]` (s ≈ 1332m lungo la pista, offset laterale -0.2m, raggio 3m)
- **Movimento**: Statico / Scatta sul posto · **Velocità**: 6 m/s · **Raggio trigger**: 12m · **Effetto impatto**: Schiacciamento (Flatten)
- **Descrizione Comportamento per AI**: Cade dall'alto come i thwomp


## 8. Elementi di Gameplay (Partenza, Checkpoint, Cubi Oggetto, Boost, Rampe, Note)
| ID | Tipo | Nome | Posizione 3D | s (m) | Dettagli & Note AI |
|---|---|---|---|---|---|
| **J3** | Rampa | Rampa 1 | `[-105, 0, 20]` | 1132m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. Copre tutta la larghezza della pista e se non imboccata troppo storta fa atterrare sul piano rialzato successivo |
| **IB3** | Cubi | Cubi 1 | `[-107, 1, 30]` | 1132m | Formazione: row_5, mobili · Fila di cubi oggetto sospesi per aria da raccogliere durante il salto |
| **SF1** | Partenza | Linea Partenza / Traguardo | `[121.938, 0, -23.975]` | 416m | Linea di partenza e traguardo con griglia a 2 file. |
| **N7** | Nota AI | Nota AI 1 | `[-125, 5.669, 90]` | 1768m | Qui, con il ponte deve essere alto il giusto in modo tale da permettere di saltarci sopra usando quel power up che fa fare due salti, ed effettuare quindi una scorciatoia |
| **J2** | Rampa | Rampa 2 | `[54.1, 5, 94.1]` | 822m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. larga tutta la larghezza del tracciato |
| **IB2** | Cubi | Cubi 2 | `[80.6, 0, 75.9]` | 856m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB5** | Cubi | Cubi 3 | `[4.3, 0, -66.6]` | 1187m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **N1** | Nota AI | Nota AI 2 | `[110, 0, -70]` | 1151m | Qua collegare i due gard rail per "chiudere" e non far uscire il giocatore dalla mappa. permettere comunque la scorciatoia sull'erba |
| **IB4** | Cubi | Cubi 4 | `[120, 0, -79]` | 1134m | Formazione: single · Fila di cubi oggetto lungo la carreggiata. |
| **N6** | Nota AI | Nota AI 3 | `[-165, 0, -40]` | 1655m | Qua rendi progressivo la diminuzione della dimemsione della banchina. l'ho resa più grande per permettere di fare un po di tagli con i boost |
| **N4** | Nota AI | Nota AI 4 | `[-175, 0, -110]` | 1444m | Qua rendi progressivo la diminuzione della dimemsione della banchina. l'ho resa più grande per permettere di fare un po di tagli con i boost |
| **B2** | Boost | Boost 1 | `[-229.3, 0, -112.1]` | 1502m | Forza: medium (1.2s) · Pannello boost standard. |
| **J4** | Rampa | Rampa 3 | `[-181.3, 0, -10.9]` | 1635m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. |
| **B3** | Boost | Boost 2 | `[-245.1, 0, -55.559]` | 1555m | Forza: medium (1.2s) · Pannello boost standard. |
| **B4** | Boost | Boost 3 | `[-212.1, 0, -11.8]` | 1605m | Forza: medium (1.2s) · Pannello boost standard. |
| **N5** | Nota AI | Nota AI 5 | `[-225, 0, -70]` | 1538m | Questa grande curva rendila parabolica |
| **IB6** | Cubi | Cubi 5 | `[-235.067, 0, -85.025]` | 1525m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **IB1** | Cubi | Cubi 6 | `[-164.616, 7.385, 202.635]` | 21m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **N2** | Nota AI | Nota AI 6 | `[0, 0, 0]` | 1239m | Qua metti un castello |
| **N3** | Nota AI | Nota AI 7 | `[-30, 0, -130]` | 1305m | Qua metti degli spalti per chi assiste alla gara |
| **B1** | Boost | Boost 4 | `[-65.257, 7.07, 224.717]` | 645m | Forza: medium (1.2s) · Pannello boost standard. |
| **J1** | Rampa | Rampa 4 | `[-49.95, 6.836, 210.049]` | 667m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. |