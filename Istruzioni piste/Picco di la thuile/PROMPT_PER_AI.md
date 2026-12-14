# Specifica Pista Karting per AI: "Picco di la Thuile"
> Circuito di montagna, con grande salita con cannone che ti spara in alto e conseguente discesa. 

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
- **Tema / Ambientazione**: Montagna, rocce e sterrato
- **Tipologia / Giri**: Circuito chiuso (3 giri) · Senso Orario
- **Metriche**: Lunghezza **1445m** · Quota min/max **-4.1m / 346.4m** (Dislivello 350.5m) · Pendenza max **350.8%**
- **Protezioni**: 100% lati protetti (Guardrail/Muro) · 0% lati esposti al vuoto (`void_drop`) · Sovrappassi: **1** · Salti nel vuoto: **0**

**Note dell’autore:**
Circuito ispirato alle montagne di dk da mario kart double dash. tanta verticalità, discesa dopo la salita col cannone

## 3. Sezioni della Pista (`S1`, `S2`...)
| ID | Sezione | Nodi | Quota Inizio → Fine | Superficie | Bordi SX / DX | Tema & Difficoltà |
|---|---|---|---|---|---|---|
| **S1** | Circuito Principale | #1→#8 | 67.5m → 280.0m | Sterrato | Guardrail / Guardrail | Asfalto Classico (facile) |

- **S1 — Circuito Principale**: Circuito base completo per testare la fisica del kart.

## 4. Altimetria, Sovrappassi, Rampe & Salti nel Vuoto
### Incroci Ponte / Sottopasso
- **Incrocio #1**: **Pista Principale** (quota `+116.0m` @ s=1124m) passa sopra **Pista Principale** (quota `+77.2m` @ s=1353m) → Luce verticale netta **38.8m**.

### Tratti con Configurazione Specifica (Superfici, Guardrail/Vuoto, Rampe)
- **Nodo #1 → #2** (z: 67.5m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #2 → #3** (z: 0.0m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #3 → #4** (z: 0.0m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #4 → #5** (z: 0.0m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #5 → #6** (z: 345.0m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #6 → #7** (z: 334.0m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #7 → #8** (z: 333.5m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #9 → #10** (z: 239.0m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #10 → #11** (z: 220.0m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #11 → #12** (z: 190.0m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #12 → #13** (z: 144.5m, largh. 18m, banking 0°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #13 → #14** (z: 91.5m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #14 → #15** (z: 50.0m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`
- **Nodo #15 → #1** (z: 73.5m, largh. 18m, banking -5°): **Sterrato / Terra** · Pianeggiante · Bordo SX: `Guardrail`, Bordo DX: `Guardrail`

## 5. Scorciatoie e Percorsi Secondari (`SC1`...)
### SC1: Scorciatoia 1
- **Tipo**: Scorciatoia · **Requisito**: Fungo / Boost richiesto · **Guadagno stimato**: ~1.5s
- **Descrizione per AI**: Una parte di gard rail è più fragile, e se sfondata con un boost permette di saltare direttamente sulla pista sottostante tagliando una parte di percorso.

### SC2: Scorciatoia 2
- **Tipo**: Scorciatoia · **Requisito**: Fungo / Boost richiesto · **Guadagno stimato**: ~1.5s
- **Descrizione per AI**: Nessuna descrizione aggiuntiva.


## 6. Zone Terreno, Sterrato & Caduta nel Vuoto (`Z1`...)
### Z1: Zona 1 (Zona Caduta nel Vuoto)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0x` · **Aderenza**: `0x` · **Respawn**: Sì
- **Comportamento**: Baratro/vuoto: entrando si cade e il Lakitu/sistema rimette in pista.

### Z2: Zona 2 (Zona Caduta nel Vuoto)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0x` · **Aderenza**: `0x` · **Respawn**: Sì
- **Comportamento**: Baratro/vuoto: entrando si cade e il Lakitu/sistema rimette in pista.

### Z3: Zona 3 (Zona Caduta nel Vuoto)
- **Quota**: 0m · **Moltiplicatore Velocità**: `0x` · **Aderenza**: `0x` · **Respawn**: Sì
- **Comportamento**: Baratro/vuoto: entrando si cade e il Lakitu/sistema rimette in pista.


## 7. Nemici (Logica IA & Comportamento) e Ostacoli
### O1: Ostacolo 1 (Ostacolo)
- **Posizione 3D**: `[-55.458, 61.373, 66.047]` · **Tipo**: Pilastro / Barile · **Distruttibile**: No (Fisso) · **Effetto**: Effetto Custom
- **Dettagli**: Ostacolo sulla pista;


## 8. Elementi di Gameplay (Partenza, Checkpoint, Cubi Oggetto, Boost, Rampe, Note)
| ID | Tipo | Nome | Posizione 3D | s (m) | Dettagli & Note AI |
|---|---|---|---|---|---|
| **SF1** | Partenza | Linea Partenza / Traguardo | `[-20.1, 0, 44.9]` | 50m | Partenza sul rettilineo principale inferiore. |
| **CP1** | Checkpoint | Checkpoint Opposto | `[0, 0, -60]` | 970m | Ordine #1 (Respawn) · Checkpoint di metà giro sul rettilineo superiore. |
| **IB3** | Cubi | Cubi Oggetto Rettilineo | `[0, 0, -60]` | 970m | Formazione: row_4 · Fila di 4 cubi oggetto al centro del rettilineo nord. |
| **G1** | Planata | Planata 1 | `[65, 0, 45]` | 175m | Angolo 18°, Trick OK · Cannone che ti spara in all'elemento chiamato "rampa" successivo |
| **J1** | Rampa | Rampa 1 | `[190, 345, 20]` | 549m | Angolo 22°, Trick OK · Atterraggio dopo volo con cannone |
| **IB6** | Cubi | Cubi 2 | `[-82.882, 74.819, 44.243]` | 1416m | Formazione: row_5 · Fila di cubi oggetto lungo la carreggiata. |
| **B1** | Boost | Boost 1 | `[-10.267, 174.65, -68.713]` | 982m | Forza: medium (1.2s) · Pannello boost standard. |
| **J2** | Rampa | Rampa 2 | `[5.133, 182.534, -65.875]` | 965m | Angolo 22°, Trick OK · Rampa di lancio con possibilità di trick in volo. se la prendi salti il pannelo boost poco più avanti. |
| **IB1** | Cubi | Cubi 3 | `[200.691, 326.477, -46.409]` | 668m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **IB2** | Cubi | Cubi 4 | `[40.3, 199.721, -69.01]` | 925m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **IB4** | Cubi | Cubi 5 | `[-158.618, 74.309, 21.989]` | 1206m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |
| **IB5** | Cubi | Cubi 6 | `[-155.039, 62.183, -30.05]` | 1288m | Formazione: row_4 · Fila di cubi oggetto lungo la carreggiata. |