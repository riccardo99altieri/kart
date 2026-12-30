# Kart

Gioco di kart per smartphone, installabile come app. Versione beta: dieci circuiti (Grand'8, Isola di Monza, Picco di La Thuile, Circuito Lungolargo, Circuito Reale, Bagno, Notti al Luna Park, Laguna Secca, Monza Centro e Nello Spazio), sei personaggi, sei kart, tredici strumenti (cinque anche in versione tripla). Personaggi e kart hanno modello e texture definitivi, piste e strumenti sono ancora a colori pieni.

**Per giocare:** https://riccardo99altieri.github.io/kart/

Dal telefono si installa col pulsante "Installa" nella schermata iniziale (su iPhone: Condividi, poi Aggiungi alla schermata Home). Dopo la prima apertura funziona anche senza rete. Su PC si usano frecce (o A/D) per sterzare, Q/E o Shift/↓ per derapare, spazio per lo strumento, B per lanciarlo all'indietro, V per lanciarlo in avanti, Esc per la pausa.

**Controller** (Xbox, PlayStation, Switch…, collegato al PC o al telefono): si comporta come i pulsanti sullo schermo, quindi i kart vanno allo stesso modo. Basta premere un tasto perché il gioco lo riconosca.

| Controller | Sullo schermo |
| --- | --- |
| levetta sinistra (o croce) | frecce normali |
| grilletto destro tenuto + levetta | frecce DRIFT |
| grilletto sinistro | strumento (con una levetta in giù o in su: lancio indietro o avanti) |
| uno qualsiasi tra A B X Y | acrobazia |
| Start | pausa |
| nei menu: levetta o croce, A, B | spostarsi, scegliere, tornare indietro |

Alla partenza c'è il conto alla rovescia (3, 2, 1, via): tenendo premuto lo schermo (o un tasto qualsiasi di guida, o A sul controller) sale la lancetta dei giri, lasciando scende. Al via conta dov'è: più è alta e più il turbo è forte, col massimo nel verde scuro; nel rosso il motore scoppia e si resta fermi quasi due secondi. Vale anche per la CPU. In rete il conto parte quando tutti hanno caricato la gara (al massimo 15 secondi). I numeri sono in `START` (`src/sim/config.js`), le regole in `src/sim/start.js`.

Il fulmine rimpicciolisce e manda in testacoda tutti gli altri.

Il pulsante dello strumento si tocca per usarlo; i laser (verde e rosso) si possono anche lanciare all'indietro trascinando il pulsante verso il basso e rilasciando: il rosso, lanciato così, non insegue nessuno e va dritto come un verde. La macchia d'olio con un tocco si butta per terra appena dietro al kart; trascinando il pulsante verso l'alto si lancia in avanti: vola in parabola e si spiaccica una ventina di metri più avanti (da lì in poi ci si può scivolare anche da sé). Lo scudo è una bolla che dura 30 secondi e para un colpo (olio, laser, fulmine, ostacoli); lo scudo forte, più raro, dura 60 secondi e ne para due.

**Prima di correre** si sceglie in tre passi: il personaggio, il kart e l'assetto (20 punti da distribuire, anche partendo da un assetto salvato). Personaggi e kart spostano qualche punto da una statistica all'altra, sempre a somma zero; così una statistica può superare 10 o scendere sotto 0.

| Personaggio | Peso | Vel. | Acc. | Der. | | Kart | Peso | Vel. | Acc. | Der. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pilota | | | | | | Basico | | | | |
| Bullone | +2 | −1 | −1 | | | Nuvoletta | −4 | | +4 | |
| Nonna Turbo | | +2 | −1 | −1 | | Razzo | −1 | +3 | −2 | |
| Cra Cra | −1 | −1 | +2 | | | Vasca | +3 | −2 | −2 | +1 |
| Tentacolo | −1 | | −1 | +2 | | Ciabatta | −2 | −1 | | +3 |
| Bu | −3 | +1 | +1 | +1 | | Moka | +1 | | +2 | −3 |

**Modalità:** "Partita veloce" (contro 7 piloti della CPU), "Gran premio", "Multiplayer" e "Prova a tempo". Nella prova a tempo sei solo in pista contro il cronometro: i cubi strumento non ci sono e si parte sempre con tre scatti nitro in mano (come i tre funghi di Mario Kart), da usare dove servono. Il cronometro è in alto a destra, a ogni giro appare il tempo parziale, e il miglior tempo di ogni circuito resta salvato sul telefono.

**Gran premio:** prima si sceglie la difficoltà, poi la coppa, poi il kart. Ogni Gran premio è fatto di tre gare contro gli stessi sette avversari: Fuori Porta (Grand'8, Laguna Secca, Picco di La Thuile), Sogni d'Oro (Bagno, Notti al Luna Park, Circuito Lungolargo) e Corona Ferrea (Isola di Monza, Monza Centro, Circuito Reale). I punti sono 10, 8, 6, 5, 4, 3, 2, 1; a pari punti contano i piazzamenti migliori, poi l'ultima gara. Dopo la prima gara si parte nell'ordine della classifica generale. Alla fine c'è la premiazione, e la medaglia (oro, argento, bronzo) resta nella schermata delle coppe, una per ogni difficoltà. Con l'oro si vincono anche le stelle: una vincendo tutte e tre le gare, due o tre vincendole tutte con un certo distacco sul secondo (facile 5 e 10 secondi, normale 3 e 6, difficile 2 e 4). Uscendo a metà si perdono i punti.

**Multiplayer (tra amici):** uno crea la stanza e manda il codice di cinque lettere (o il link d'invito), gli altri entrano: fino a 8 piloti, coi posti liberi riempiti dalla CPU se si vuole. Chi ospita sceglie il circuito e dà il via. Non c'è un server del gioco: i telefoni si collegano direttamente tra loro e la gara vera corre sul telefono di chi ospita, quindi se lui esce la stanza si chiude. Per incontrarsi (e, se le reti non si parlano, per fare da ponte) si usa il servizio pubblico e gratuito di PeerJS. Serve a tutti la stessa versione del gioco.

Ogni push su `main` fa girare i test e ripubblica il gioco da solo. Per provarlo in locale: doppio clic su `Avvia gioco.cmd`.

| Comando | A cosa serve |
| --- | --- |
| `npm run dev` | sviluppo, con aggiornamento immediato |
| `npm test` | controlla le regole del gioco e fa correre 100 gare |
| `node tools/check-kart.mjs` | controlla misure, nomi e peso dei modelli di kart e personaggi |
| `npm run balance` | torneo tra 16 build: la posizione media ideale è 4,50 per tutte. `node tools/balance.mjs 320 0.85 piloti` (o `kart`, o `estremi`) confronta personaggi, kart e statistiche spinte oltre 10 |
| `node tools/snake.mjs` | quanto rende lo zigzag continuo in rettilineo |
| `node tools/plot-track.mjs <id\|all>` | disegna un circuito in SVG e avvisa se i raccordi non ci stanno |
| `node tools/check-online.mjs` | prova il Multiplayer con due Chrome e una gara vera in rete (`--ponte`: passando dal server ponte) |
| `node tools/check-app.mjs` | prova la versione pubblicabile in Chrome (dopo `npm run build`) |

## Dove mettere le mani

- `src/sim/config.js`: tutti i numeri (sterzo, derapata, velocità, durate, effetto delle statistiche). Dopo ogni modifica alle statistiche rilancia `npm run balance`.
- `src/sim/roster.js`: personaggi e kart, con i punti che spostano. `src/sim/stats.js` li somma all'assetto e decide cosa succede oltre 10 e sotto 0.
- `src/sim/items.js`: strumenti e probabilità in base alla posizione (`odds`: primo, metà gruppo, ultimo).
- `src/sim/tracks.js`: i circuiti, descritti da vertici con un raggio di curva (`r`) e, dove serve, una quota (`y`). Un circuito può avere una scorciatoia (`shortcut`), rampe (`ramps`), fasce di terreno diverso (`areas`), barriere a quote diverse (`barriers`) e zone d'acqua dove si vola (`gaps`). Il Bagno è a più piani (`layers`, in `src/sim/layers.js`): una vasca larga dove si guida dove si vuole, terreni che rallentano (acqua, dentifricio) e uno scarico che passa sotto il pavimento, con muri e quote suoi. Dopo ogni modifica lancia `node tools/plot-track.mjs all`.
- Isola di Monza (`isola`, grafica in `src/render/monzaView.js`) ricalca il vero circuito di Monza. La scorciatoia è un tunnel che passa sotto la pista (`shortcut.under`: muri e quota suoi fino a `surfaceFrom`), con pannelli turbo dentro (`shortcut.pads`) e l'ingresso solo in volo, dal tratto di prima variante senza guardrail (`openEdges`); `shortcut.dare` dice alla CPU da che distanza decidere, mirare e accendere il turbo. Con `sea: true` chi cade fa un tuffo. Un tema può avere una luce sua (`light`) e una scenografia che si muove (`group.userData.update`).
- Notti al Luna Park (`luna`, grafica in `src/render/lunaView.js`) ha un vero e proprio salto nel vuoto: dove `openEdges` toglie il guardrail non c'è neanche il muro, quindi si può volare dalla corsia alta delle montagne russe a quella bassa, oppure cadere. Il vecchio circuito di prova, piatto, vive ancora in `tools/sim.mjs` come banco per i test di fisica.
- Laguna Secca (`laguna`, grafica in `src/render/lagunaView.js`) ricalca il vero circuito di Laguna Seca, Cavatappi compreso, sul fondo di una laguna prosciugata. Ha due scorciatoie: il pontile spezzato del Cavatappi (una rampa, `ramps`, che si prende senza strumenti) e il traghetto arenato (`shortcut.jump`), dove si arriva solo col turbo. `shortcut.pavedTo` dice fin dove la scorciatoia è liscia: il ponte della nave sì, il fango dopo la prua no.
- Monza Centro (`centro`) segue le vie vere, in scala 1:1: le coordinate sono metri dalla cartina. La grafica è divisa in `centroView.js` (terreno, strade, ponti, parapetti), `centroCity.js` (palazzi e facciate), `centroLandmarks.js` (Duomo, Arengario, Santa Maria in Strada, ponte dei Leoni...), `centroLife.js` (gente, mercato, piccioni, montagne) e `centroWater.js` (il Lambro). Le piante dei 358 palazzi stanno in `centroMap.js`, generato da `node tools/centro-map.mjs <file.json>`, che arretra le case dove la strada del gioco è più larga del vero: **va rilanciato se cambia il percorso** (in testa al file c'è la richiesta da fare a OpenStreetMap). La scorciatoia (via Italia fino a sotto l'Arengario) è acciottolata: conviene solo con un turbo. Dal dosso del ponte di San Gerardino, con l'acrobazia al momento giusto, si salta il Lambro. Dati della cartina © OpenStreetMap contributors, licenza [ODbL](https://www.openstreetmap.org/copyright).
- Nello Spazio (`cosmo`) è la pista arcobaleno: quasi tutta senza sponde, chi esce cade. La strada iridescente (un solo shader per strada, anello, scorciatoia e turbo) sta in `src/render/cosmoView.js`, il resto in `cosmoScene.js`. Il giro della morte è `loop` (geometria in `src/sim/loop.js`, guida in `src/sim/kart.js`): là sopra il kart si muove in metri lungo l'anello (`u`) e di lato (`lat`), olio e laser compresi, e chi viene colpito si stacca e cade. `rails` mette le poche sponde, `holes` i buchi nella strada, `shortcut.ramps` le rampe sulla scorciatoia. Rampe e scorciatoie `human`, e i turbo `wild`, la CPU li lascia a chi guida; `aiLine` regola quanto guarda avanti. Un Thwomp può oscillare (`sway`) e schiacciare (`effect: 'flatten'`).
- Le piste disegnate nell'editor (come il Picco di La Thuile, istruzioni in `Istruzioni piste/`) usano `spline: true`: i vertici sono i nodi della curva, con la quota di ognuno. Hanno in più il cannone che spara i kart in quota (`cannon`), i burroni dove si cade e si riparte dall'ultimo punto sicuro (`voids`), il ponte che scavalca la strada (`overpass`), il guardrail che si sfonda con un turbo forte e fa cadere sulla strada di sotto (`fragile`), pannelli turbo (`pads`), trampolini (`jumps`), ostacoli (`props`) e file di casse messe per punto (`boxRows` con `at`). La grafica di montagna è in `src/render/mountainView.js`.
- `src/gp.js`: i Gran premi: circuiti, punti, medaglie e distacchi per le stelle (`CUPS`, `POINTS`, `STAR_GAPS`). La scelta è in `src/ui/gpMenu.js`, la classifica tra le gare in `src/ui/gpBoard.js`. Le coppe si modellano in `src/render/cups.js`, la premiazione è in `src/render/podiumView.js`: `FLY` è il percorso della telecamera, `LOOKS` cielo e colori di ogni Gran premio. Per aggiungerne uno servono una voce in `CUPS`, una coppa, un `LOOKS` e i colori del titolo in `src/style.css` (`#gp-name`).
- `src/net/`: il Multiplayer. `room.js` è la stanza, `netplay.js` la gara in rete (chi ospita comanda, gli amici prevedono in anticipo e si correggono), `snapshot.js` la fotografia della gara che viaggia, `peer.js` il collegamento tra i telefoni. Se aggiungi un campo ai kart o agli strumenti che cambia la fisica, va messo anche in `snapshot.js`.
- L'ambientazione di ogni pista sta nel suo file di `src/render/`: `farmView.js` (Grand'8), `mountainScene.js` (Picco), `spaceScene.js` (Lungolargo), `royalScene.js` (Circuito Reale), `bathroomScene.js` (Bagno), `cosmoScene.js` (Nello Spazio). Gli attrezzi comuni sono in `scenery.js`: cielo, nuvole, pubblico, bandiere, acqua, petali, fuochi d'artificio, cartelli. Quasi tutto si muove nella scheda grafica con un solo orologio (`time.value`); `scatter(..., far)` spegne le cose piccole da lontano. Tutto quello che è decorazione sta fuori dai muri, perché non ha collisioni.
- `src/sim/`: le regole, senza grafica. `src/render/`: il 3D. `src/ui/`: garage, comandi (`input.js` dita e tastiera, `gamepad.js` controller) e schermata di gara.

## Modelli (Blender)

Il kart sta in `assets/kart-basico.glb`, generato da Gemini in Antigravity con lo script `assets/sorgenti/crea_kart.py`, che gira in Blender senza interfaccia. Le regole che un modello deve seguire sono in `assets/SPECIFICHE-KART.md`: pezzi separati e nomi fissi, perché il gioco lo deforma in base alle statistiche (`buildLook()` in `src/sim/stats.js`, `src/render/kartView.js`). Una skin nuova deve seguire le stesse regole.

Gli altri cinque kart (con le loro ruote) e i cinque personaggi stanno tutti in `assets/collezione.glb`, generato da `assets/sorgenti/crea_collezione.py`, che riusa attrezzi e texture del Basico e salva due fogli di controllo in `assets/controllo/`. Per aggiungerne uno: una funzione nello script, una riga in `src/sim/roster.js` e, per i kart, ruote e fiammate in `KART_LOOK` (`src/render/kartModel.js`). Le foto delle schede le scatta il gioco.

## Font

I titoli e i numeri usano Parkir Liar di Khurasan (gratis anche per uso commerciale, vedi `src/fonts/LICENZA.txt`). Non ha le vocali accentate né il simbolo º: per quelle il browser ripiega da solo su Lilita One. Il testo piccolo resta Nunito.
