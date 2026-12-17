import fs from 'node:fs';
import path from 'node:path';

const LESSONS = path.join(import.meta.dirname, 'lessons');

// elenco aggiornato dei file .md delle lezioni, senza estensione: serve a ritrovare i file rinominati (vedi loadCourse in lessons.js)
function lessonFiles() {
  return fs.readdirSync(LESSONS, { withFileTypes: true }).filter(d => d.isDirectory())
    .flatMap(d => fs.readdirSync(path.join(LESSONS, d.name)).filter(f => f.endsWith('.md')).map(f => d.name + '/' + f.slice(0, -3)));
}
const lessonList = { name: 'lesson-list',
  configureServer(server) {
    server.middlewares.use('/lessons/files.json', (req, res) => {
      res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(lessonFiles()));
    });
  } };

// appType 'mpa': un file che manca dà errore 404; altrimenti Vite risponderebbe con index.html al posto del file
export default { appType: 'mpa', plugins: [lessonList] };
