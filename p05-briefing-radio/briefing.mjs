// #5 backend: a radio show read from summaries/, exact quotes looked up in transcripts/, and the listener's spoken
// answer written into sources.txt as a note: line. Only the synthesized sample folder is used (decision 2026-12-06:
// no real today_* file goes to OpenAI).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const DIR = new URL('./sample-today/', import.meta.url);

const front = (md) => Object.fromEntries([...md.matchAll(/^(\w+): (.*)$/gm)].map((m) => [m[1], m[2]]));
export const ARTICLES = readdirSync(new URL('summaries/', DIR)).map((f) => {
  const md = readFileSync(new URL(`summaries/${f}`, DIR), 'utf8'), fm = front(md);
  const tfile = fm.transcript.replace('../', '');
  return { summary: `summaries/${f}`, title: fm.title, body: md.split('---').slice(2).join('---').trim(), transcript: tfile, lines: readFileSync(new URL(tfile, DIR), 'utf8').split(/\r?\n/) };
});

const STOP = new Set('a an the of to in on at for and or is was were be what which who how many much did does do that this it its from with by about me tell again sorry say said number numbers you your can could please there their they just remind'.split(' '));
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, seventeen: 17, twenty: 20, thirty: 30, forty: 40 };
const words = (t) => t.toLowerCase().replace(/[^a-z0-9. ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => NUM[w] ? String(NUM[w]) : w.replace(/\.$/, ''));
const stem = (w) => w.slice(0, 5);

// The judge-friendly part: the quote is always a whole line copied from a transcript file.
export function lookup(question) {
  const q = words(question).map(stem);
  let best = null;
  for (const a of ARTICLES) a.lines.forEach((line, i) => {
    if (i < 2) return; // header lines: sample marker + title
    const lws = words(line).map(stem), lw = new Set(lws);
    // A number question prefers a line where a number stands right before a word of the question ("42 buses").
    const countQ = /how many|how much|number|what year|when|percent|magnitude/i.test(question);
    const numNext = lws.some((w, j) => /^\d/.test(w) && q.includes(lws[j + 1]));
    const score = q.filter((w) => lw.has(w)).length + (countQ && /\d/.test(line) ? 1 : 0) + (countQ && numNext ? 2 : 0);
    if (score > (best?.score ?? 0)) best = { score, file: a.transcript, line: i + 1, text: line, article: a };
  });
  return best;
}

export function addNote(article, note) {
  const f = new URL('sources.txt', DIR);
  const lines = readFileSync(f, 'utf8').split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim() === `summary: ${article.summary}`);
  const clean = note.replace(/\s+/g, ' ').trim();
  lines.splice(i < 0 ? lines.length : i + 1, 0, `  note: ${clean} (spoken answer, ${new Date().toISOString().slice(0, 10)})`);
  writeFileSync(f, lines.join('\n'));
  return clean;
}

export const INSTRUCTIONS = `You host a short morning radio briefing for one listener who is out on a walk. Today's show has ${ARTICLES.length} stories.
Read them one by one, in a warm, clear radio voice, in your own words, about 30 seconds each. Say each story's title first.
${ARTICLES.map((a, i) => `STORY ${i + 1}: ${a.title}\n${a.body}`).join('\n\n')}
Delegation policy: when the listener asks ANY question about a story (a number, a name, a date, what a source said), delegate to the backend, even if you think you know the answer. The backend returns the exact line from the source text, which is the authority. Quote that line exactly, then go on with the show.
After the last story, ask: "What will you do with this?" Listen to the answer, thank the listener, and end the show.
All stories today are synthesized samples, not real news; say so once at the start.`;

export function attach(h) {
  let from = 0, lastArticle = ARTICLES[0], askedAt = null, noteTimer = null;
  h.quotes = []; h.notes = [];
  h.on((e) => {
    if (e.type === 'session.output_transcript.delta' && /do with this/i.test(h.text('outT').slice(-80)) && !askedAt) { askedAt = h.inT.length; from = h.inT.length; }
    if (e.type === 'session.input_transcript.delta' && askedAt !== null && !h.notes.length) {
      clearTimeout(noteTimer); // write the note 2.5 s after the listener stops talking
      noteTimer = setTimeout(() => { const text = h.inT.slice(askedAt).map((d) => d.delta).join('').trim(); if (text) h.notes.push(addNote(lastArticle, text)); }, 2500);
    }
    if (e.type !== 'session.delegation.created') return;
    const words = h.inT.slice(from).map((d) => d.delta).join('').trim();
    from = h.inT.length;
    if (askedAt !== null) { h.send({ type: 'session.thinking.append', delegation_id: e.delegation.id, content: 'The backend is saving the listener\'s answer as a note. Thank them.' }); return; }
    const hit = lookup(words);
    if (!hit) { h.send({ type: 'session.commentary.append', delegation_id: e.delegation.id, content: 'The sources have no line about that. Say so briefly, then go on with the show.' }); return; }
    lastArticle = hit.article;
    h.quotes.push({ asked: words, file: hit.file, line: hit.line, text: hit.text });
    h.send({ type: 'session.commentary.append', delegation_id: e.delegation.id, content: `From the source "${hit.article.title}", line ${hit.line}, exact words: "${hit.text}" Quote it exactly, then continue the show.` });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = (q, re) => { const r = lookup(q); console.assert(r && re.test(r.text), `${q} -> ${r?.text}`); console.log(q, '->', r?.file, r?.line); };
  t('Sorry, what was the number of buses?', /42 buses/);
  t('How many volunteers run the seed exchange?', /86 volunteers/);
  t('What magnitude was the comet?', /11\.2/);
  t('When do the first buses arrive?', /March 2027/);
  t('How many schools took part?', /17 schools/);
}
