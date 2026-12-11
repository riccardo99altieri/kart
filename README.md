# Kart

Gioco di kart per smartphone, installabile come app. Versione beta: un circuito di prova, un kart, undici strumenti (cinque anche in versione tripla), grafica a colori pieni senza texture.

**Per giocare:** https://riccardo99altieri.github.io/kart/

Dal telefono si installa col pulsante "Installa" nel garage (su iPhone: Condividi, poi Aggiungi alla schermata Home). Dopo la prima apertura funziona anche senza rete. Su PC si usano frecce (o A/D), spazio per lo strumento, Esc per la pausa.

Ogni push su `main` fa girare i test e ripubblica il gioco da solo. Per provarlo in locale: doppio clic su `Avvia gioco.cmd`.

| Comando | A cosa serve |
| --- | --- |
| `npm run dev` | sviluppo, con aggiornamento immediato |
| `npm test` | controlla le regole del gioco e fa correre 100 gare |
| `npm run balance` | torneo tra 16 build: la posizione media ideale è 4,50 per tutte |
| `node tools/snake.mjs` | quanto rende lo zigzag continuo in rettilineo |
| `node tools/check-app.mjs` | prova la versione pubblicabile in Chrome (dopo `npm run build`) |

## Dove mettere le mani

- `src/sim/config.js`: tutti i numeri (sterzo, derapata, velocità, durate, effetto delle statistiche). Dopo ogni modifica alle statistiche rilancia `npm run balance`.
- `src/sim/items.js`: strumenti e probabilità in base alla posizione (`odds`: primo, metà gruppo, ultimo).
- `src/sim/tracks.js`: il circuito, descritto da vertici con un raggio di curva.
- `src/sim/`: le regole, senza grafica. `src/render/`: il 3D. `src/ui/`: garage, comandi e schermata di gara.

## Modelli definitivi (Blender)

Il kart cambia forma con le statistiche, quindi una skin va consegnata a pezzi separati: scocca, muso, quattro ruote, pilota. Misure, assali e proporzioni sono in `src/render/kartView.js` e `buildLook()` in `src/sim/stats.js`.
