# LENS

**Learn & Experiment with Neural Systems**

LENS è un'app web per studiare l'algebra lineare e le reti neurali guardando i calcoli mentre avvengono. Unisce un corso a schede, con grafici interattivi, e due ambienti in cui provare liberamente tensori e reti neurali.

L'interfaccia e le lezioni sono in italiano.

## Cosa contiene

### Il corso

75 schede con formule, esempi numerici ed esercizi con soluzioni.

| Percorso | Argomenti | Schede |
| --- | --- | --- |
| Algebra lineare | Introduzione, vettori, matrici, tensori | 60 |
| Reti neurali | Dal singolo neurone all'addestramento di una rete | 9 |
| PyTorch | Tipi di dato, dispositivi, memoria, gradienti | 6 |

### Sperimenta con i tensori

- Crea tensori dall'ordine 0 (scalare) all'ordine 5 e osservali in 3D.
- Modifica i valori a mano o incollali in notazione NumPy.
- Applica operazioni come trasposizione, reshape, broadcasting, riduzioni lungo un asse e prodotti tra tensori. Per ognuna è indicato l'equivalente NumPy.
- Seleziona singoli elementi, fibre o strati.

### Sperimenta con le reti neurali

- Parti da una rete pronta o creane una su misura, fino a 6 strati e 8 neuroni per strato.
- Cambia ingressi, pesi, bias e funzioni di attivazione (ReLU, sigmoide, tanh).
- Segui i calcoli del forward pass neurone per neurone, oppure in forma di matrici.

I progressi nel corso e le reti create restano salvati nel browser.

## Avvio

LENS è scritta in HTML, CSS e JavaScript, senza framework, e funziona interamente nel browser. Node.js serve solo ad avviarla sul proprio PC: fa girare [Vite](https://vite.dev/), il server locale che fornisce i file al browser.

### 1. Installa il necessario

- [Node.js](https://nodejs.org/) 22 o successivo
- [pnpm](https://pnpm.io/installation) 10, che si installa dal terminale dopo Node.js:

  ```bash
  npm install -g pnpm@10
  ```

Per controllare che siano installati:

```bash
node -v
pnpm -v
```

### 2. Scarica LENS

Con [Git](https://git-scm.com/downloads):

```bash
git clone https://github.com/Mongermonkey/lens.git
cd lens
```

Senza Git: in alto in questa pagina scegli **Code → Download ZIP**, estrai il file e apri il terminale nella cartella che contiene `package.json`.

### 3. Installa le dipendenze e avvia

```bash
pnpm install
pnpm run dev
```

L'app si apre nel browser. Se non succede, apri l'indirizzo che compare nel terminale, di solito `http://localhost:5173`. Per fermarla premi `Ctrl+C` nel terminale.

Le volte successive basta `pnpm run dev`.

### Aggiornare LENS

Se hai usato Git, dalla cartella del progetto:

```bash
git pull
pnpm install
```

### Se qualcosa non funziona

- **PowerShell dice che l'esecuzione di script è disabilitata:** usa il Prompt dei comandi (`cmd`), oppure scrivi `npm.cmd` e `pnpm.cmd` al posto di `npm` e `pnpm`.
- **`Cannot find package` all'avvio, dopo aver spostato o copiato la cartella:** elimina `node_modules` ed esegui di nuovo `pnpm install`.

## Struttura del progetto

```text
lens/
├── index.html         pagina dell'app
├── dashboard.js       pagina iniziale e navigazione
├── app.js             visualizzazione 3D e operazioni sui tensori
├── plane.js           piano cartesiano interattivo
├── lessons.js         lezioni e scene interattive
├── network.js         ambiente per le reti neurali
├── vite.config.mjs    configurazione di Vite
├── lessons/           testi delle lezioni (Markdown) e course.json
└── vendor/            KaTeX e Marked
```

## Aggiungere o modificare una lezione

1. Crea o modifica un file `.md` in una sottocartella di `lens/lessons/`.
2. Se la scheda è nuova, aggiungi il suo percorso, senza `.md`, alla sezione giusta di `lens/lessons/course.json`. Comparirà da sola nell'indice e nella dashboard.

Oltre al normale Markdown, nei file puoi usare:

| Sintassi | Risultato |
| --- | --- |
| `$…$` e `$$…$$` | formule, nel testo o su una riga a parte |
| `::: ml` … `:::` | riquadro sul Machine Learning |
| `::: code` … `:::` | riquadro con il codice |
| <code>&#124;&#124;…&#124;&#124;</code> | soluzione di un esercizio |

I grafici interattivi delle schede sono definiti in `lens/lessons.js`.

## Librerie usate

- [Vite](https://vite.dev/): server di sviluppo
- [KaTeX](https://katex.org/): formule matematiche
- [Marked](https://marked.js.org/): conversione del Markdown
