const genes = readGenes(window.GENE_DATA), bySymbol = new Map(genes.map(g => [g.symbol, g]));
const $ = id => document.getElementById(id), form = $('filters');
const PAGE = 40;
let shown = PAGE;

// ---------- Small helpers ----------

/** Makes an element. Text is always added as plain text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
}
const link = (text, href) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const geneLink = gene => el('a', { className: 'symbol', href: '#gene=' + encodeURIComponent(gene.symbol) }, gene.symbol);
const capital = text => text[0].toUpperCase() + text.slice(1);
const longDate = date => new Date(date + 'T12:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const plural = (n, word, many = word + 's') => `${n.toLocaleString('en-CA')} ${n === 1 ? word : many}`;
let messageTimer;
function say(text) { $('message').textContent = text; clearTimeout(messageTimer); if (text) messageTimer = setTimeout(() => say(''), 5000); }

function levelBadge(level) {
  const { name, bars } = LEVELS[level];
  const mark = bars ? el('span', { className: 'bars', ariaHidden: 'true' }, [1, 2, 3, 4].map(n => el('i', { className: n <= bars ? 'on' : '' })))
    : el('span', { className: 'cross', ariaHidden: 'true' }, name === 'No known link' ? '–' : '×');
  return el('span', { className: 'level' }, mark, name);
}

/** Copies text, then shows it worked on the button itself for a moment. */
async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); }
  catch { window.prompt('Copy this:', text); return; }
  button.textContent = 'Copied ✓';
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { button.textContent = 'Copy citation'; }, 2000);
}

// ---------- Sources and citations ----------

const DATA_DATE = window.GENE_DATA.updated;
/** Facts in the data file were read on DATA_DATE. Facts loaded live were read today. */
const cite = {
  review: (g, r) => `ClinGen ${r.panel} Gene Curation Expert Panel. (${longDate(r.date)}). ${g.symbol} and ${r.disease}: ${LEVELS[r.level].name.replace('No known link', 'No known disease relationship')} (gene–disease validity). Clinical Genome Resource. Retrieved ${longDate(DATA_DATE)}, from ${r.url}`,
  atlas: g => `Human Protein Atlas. (n.d.). ${g.symbol}: tissue expression. Retrieved ${longDate(DATA_DATE)}, from ${atlasPage(g)}`,
  names: g => `HUGO Gene Nomenclature Committee. (n.d.). Symbol report for ${g.symbol}. Retrieved ${longDate(DATA_DATE)}, from ${namesPage(g)}`,
  plain: (g, p) => `MedlinePlus Genetics. (${p.reviewed || 'n.d.'}). ${g.symbol} gene. National Library of Medicine. Retrieved ${longDate(DATA_DATE)}, from ${p.url}`,
  ncbi: g => `National Center for Biotechnology Information. (n.d.). ${g.symbol}: ${g.name} [Homo sapiens]. NCBI Gene. Retrieved ${longDate(today())}, from ${ncbiPage(g)}`,
  uniprot: g => `UniProt Consortium. (n.d.). ${g.symbol}, human (${g.uniprot}). UniProtKB. Retrieved ${longDate(today())}, from ${uniprotPage(g)}`
};
const atlasPage = g => `https://www.proteinatlas.org/${g.ensembl}-${g.symbol}/tissue`;
const namesPage = g => `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:${g.hgnc}`;
const ncbiPage = g => `https://www.ncbi.nlm.nih.gov/gene/${g.entrez}`;
const uniprotPage = g => `https://www.uniprot.org/uniprotkb/${g.uniprot}`;
function source(name, url, citation, extra) {
  return el('p', { className: 'source' }, el('span', {}, 'Source: ', link(name, url)), extra && el('span', {}, extra),
    el('button', { type: 'button', className: 'plain', ariaLive: 'polite', onclick: event => copy(citation, event.currentTarget) }, 'Copy citation'));
}

// ---------- Descriptions ----------

let plainFile;
/** The plain-language summaries are a separate file, loaded the first time a gene is opened. */
function loadPlain() {
  return plainFile ||= new Promise((resolve, reject) => {
    document.head.append(el('script', { src: 'data/plain.js', onload: () => resolve(window.PLAIN), onerror: () => { plainFile = null; reject(new Error('Not loaded')); } }));
  });
}
async function plainFor(gene) {
  const entry = (await loadPlain())[gene.entrez];
  if (!entry) return null;
  const [page, reviewed, paragraphs] = entry;
  const when = reviewed && new Date(reviewed + '-15T12:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long' });
  return { url: 'https://medlineplus.gov/genetics/gene/' + page, reviewed: when, paragraphs };
}
const live = new Map();
function getJSON(url) {
  if (!live.has(url)) {
    const request = fetch(url, { signal: AbortSignal.timeout(12000) }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    request.catch(() => live.delete(url));
    live.set(url, request);
  }
  return live.get(url);
}
async function ncbiSummary(gene) {
  return gene.entrez ? (await getJSON(`https://mygene.info/v3/gene/${gene.entrez}?fields=summary`)).summary || '' : '';
}
async function uniprotFunction(gene) {
  if (!gene.uniprot) return '';
  const entry = await getJSON(`https://rest.uniprot.org/uniprotkb/${gene.uniprot}.json?fields=cc_function`);
  const text = (entry.comments || []).filter(c => c.commentType === 'FUNCTION' && !c.molecule).flatMap(c => c.texts.map(t => t.value)).join(' ');
  return text.replace(/\s*\((?:PubMed:\d+(?:, )?)+\)/g, '');
}

// ---------- Finding genes ----------

function readForm() {
  const data = new FormData(form);
  return { q: data.get('q').trim(), tissue: data.get('tissue'), chromosome: data.get('chromosome'), disease: data.get('disease').trim(), inheritance: data.get('inheritance'), levels: data.getAll('levels').map(Number) };
}
function fillForm(params) {
  for (const name of ['q', 'tissue', 'chromosome', 'disease', 'inheritance']) form.elements[name].value = params.get(name) || '';
  const levels = (params.get('levels') || '').split(',');
  for (const box of form.querySelectorAll('[name=levels]')) box.checked = levels.includes(box.value);
}
function toHash(filters) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value.length) params.set(name, Array.isArray(value) ? value.join(',') : value);
  return params.toString();
}

/** Explains nicknames. Returns the genes it listed, so the results don't repeat them. */
function showWhich(filters) {
  const owners = filters.q ? goesBy(genes, filters.q) : [], box = $('which');
  const official = owners.length && owners[0].key === tidy(filters.q);
  box.hidden = !owners.length || (official && owners.length === 1);
  if (box.hidden) return [];
  if (owners.length === 1) {
    box.replaceChildren(el('p', {}, `“${filters.q}” is a nickname. The official symbol is `, geneLink(owners[0]), '.'));
    return [];
  }
  box.replaceChildren(
    el('h3', {}, 'Which one did you mean?'),
    el('p', {}, official ? `${owners[0].symbol} is an official symbol, but people have also used “${filters.q}” for ${plural(owners.length - 1, 'other gene')}.` : `${owners.length} genes have been called “${filters.q}”. Check which one your reading is about.`),
    el('ul', {}, owners.map((g, i) => el('li', {}, geneLink(g), ` ${g.name}`, official && i === 0 ? el('span', { className: 'soft' }, ' (official symbol)') : null))));
  return owners;
}

function resultRow({ gene, reviews }) {
  const best = reviews[0], more = reviews.length - 1;
  return el('li', {},
    el('div', {}, geneLink(gene), ' ', gene.name),
    best ? el('div', { className: 'row' }, levelBadge(best.level), el('span', {}, best.disease + (more ? `, and ${plural(more, 'more review')}` : ''))) : el('div', { className: 'soft small' }, 'No expert disease review yet'),
    gene.active.length > 0 && el('div', { className: 'soft small' }, 'Unusually active in: ' + gene.active.slice(0, 4).map(a => a.tissue).join(', ') + (gene.active.length > 4 ? ' and more' : '')));
}

function showResults() {
  const filters = readForm(), active = toHash(filters) !== '';
  $('starters').hidden = active;
  $('found').hidden = !active;
  if (!active) return;
  const onlyText = Object.entries(filters).every(([name, value]) => name === 'q' || !value.length);
  const listed = onlyText ? showWhich(filters) : [];
  if (!onlyText) $('which').hidden = true;
  const found = findGenes(genes, filters).filter(f => !listed.includes(f.gene));
  $('count').textContent = found.length ? listed.length ? plural(found.length, 'other possible match', 'other possible matches') : plural(found.length, 'gene') : listed.length ? '' : 'No genes match. Try removing a filter. If you searched for a disease, experts may not have reviewed it yet, or it may go by another name.';
  $('list').replaceChildren(...found.slice(0, shown).map(resultRow));
  $('show-more').hidden = found.length <= shown;
}

// ---------- One gene ----------

function descriptionSection(gene) {
  const body = el('div', {}, el('p', { className: 'soft' }, 'Loading…')), section = el('section', {}, el('h3', {}, 'What it does'), body);
  (async () => {
    const [plain, ncbi, protein] = await Promise.allSettled([plainFor(gene), ncbiSummary(gene), uniprotFunction(gene)]);
    const parts = [];
    if (plain.value) parts.push(...plain.value.paragraphs.map(p => el('p', {}, p)), source('MedlinePlus Genetics', plain.value.url, cite.plain(gene, plain.value), plain.value.reviewed && `Last reviewed ${plain.value.reviewed}`));
    const technical = [];
    if (ncbi.value) technical.push(el('p', {}, ncbi.value), source('NCBI Gene', ncbiPage(gene), cite.ncbi(gene)));
    if (protein.value) technical.push(el('p', {}, protein.value), source('UniProt', uniprotPage(gene), cite.uniprot(gene)));
    if (technical.length) {
      if (plain.value) parts.push(el('details', {}, el('summary', {}, 'More technical descriptions'), technical));
      else parts.push(el('p', { className: 'soft' }, 'There’s no plain-language summary for this gene, so these are written for researchers.'), ...technical);
    }
    if ([plain, ncbi, protein].some(r => r.status === 'rejected')) parts.push(el('p', { className: 'note' }, 'Some descriptions didn’t load. Check your connection, then ', el('button', { type: 'button', className: 'plain', onclick: () => section.replaceWith(descriptionSection(gene)) }, 'try again')));
    else if (!parts.length) parts.push(el('p', {}, 'None of the sources here describe what this gene does. Many genes are still poorly understood.'));
    body.replaceWith(...parts);
  })();
  return section;
}

function claimsSection(gene) {
  const section = el('section', {}, el('h3', {}, 'How sure are we about its diseases?'));
  if (!gene.reviews.length) {
    section.append(el('p', { className: 'note' }, 'ClinGen’s expert panels haven’t reviewed this gene yet. That doesn’t mean it has no link to disease.'),
      el('p', {}, link(`Search ClinGen for ${gene.symbol}`, `https://search.clinicalgenome.org/kb/genes/HGNC:${gene.hgnc}`)));
    return section;
  }
  section.append(el('p', {}, 'Expert panels at ClinGen weighed the evidence for each link below.'),
    el('ul', { className: 'claims' }, gene.reviews.map(r => {
      const [pattern, meaning] = INHERITANCE[r.inheritance];
      return el('li', {}, levelBadge(r.level), el('div', {}, el('strong', {}, capital(r.disease)), el('p', {}, LEVELS[r.level].means),
        el('p', { className: 'soft' }, r.level < 4 ? `${pattern}: ${meaning}.` : `Inheritance pattern in the claim: ${pattern.toLowerCase()}.`),
        source('ClinGen report', r.url, cite.review(gene, r), `Reviewed ${longDate(r.date)}`)));
    })));
  return section;
}

function tissueSection(gene) {
  const section = el('section', {}, el('h3', {}, 'Where it’s unusually active'));
  if (gene.active.length) {
    const most = gene.active[0].amount;
    section.append(el('p', {}, 'These tissues use this gene much more than others do. It can still matter in tissues that aren’t listed.'),
      ...gene.active.map(a => { const bar = el('span', { title: `${a.amount} nTPM` }); bar.style.width = Math.max(1, a.amount / most * 100) + '%'; return el('div', { className: 'tissue' }, el('span', {}, capital(a.tissue)), bar); }));
  } else {
    section.append(el('p', {}, gene.specificity === 3 ? 'No tissue stands out. It’s used at fairly similar levels wherever it’s active.' : gene.specificity === 4 ? 'It wasn’t detected in the tissues that were tested.' : 'The Human Protein Atlas has no tissue result for this gene here.'));
  }
  if (gene.ensembl && gene.specificity >= 0) section.append(source('Human Protein Atlas', atlasPage(gene), cite.atlas(gene)));
  return section;
}

function namesSection(gene) {
  const section = el('section', {}, el('h3', {}, 'Other names'));
  section.append(el('p', {}, gene.nicknames.length ? gene.nicknames.join(', ') : 'No other names are listed.'));
  const shared = gene.nicknames.map(n => [n, goesBy(genes, n).filter(g => g !== gene)]).filter(([, others]) => others.length);
  if (shared.length) section.append(el('div', { className: 'note' }, el('p', {}, 'Careful, other genes use some of these names too:'),
    shared.map(([name, others]) => el('p', {}, `${name}: `, others.flatMap((g, i) => [i ? ', ' : '', el('a', { href: '#gene=' + encodeURIComponent(g.symbol) }, g.symbol)])))));
  section.append(source('HGNC', namesPage(gene), cite.names(gene)));
  return section;
}

function saveButton(gene) {
  const button = el('button', { type: 'button' }), label = () => { button.textContent = shelf[gene.symbol] === undefined ? 'Save to my shelf' : 'Remove from my shelf'; };
  button.onclick = () => { shelf[gene.symbol] === undefined ? addToShelf(gene) : removeFromShelf(gene); label(); };
  label();
  return button;
}

function showGene(symbol) {
  const gene = bySymbol.get(symbol), page = $('gene');
  if (!gene) { page.replaceChildren(el('p', {}, `There’s no gene called “${symbol}” here. `, el('a', { href: '#q=' + encodeURIComponent(symbol) }, 'Search for it'))); return; }
  document.title = `${gene.symbol} | Gene Explainer`;
  page.replaceChildren(
    el('div', { className: 'title' },
      el('a', { href: '#' + lastSearch }, lastSearch ? '← Back to results' : '← Find genes'),
      el('h2', { tabIndex: -1 }, gene.symbol), el('p', { className: 'full' }, capital(gene.name)),
      el('p', { className: 'soft' }, gene.chromosome === 'MT' ? 'In the mitochondria, outside the main chromosomes' : gene.chromosome ? `Chromosome ${gene.chromosome}, position ${gene.location}` : 'Chromosome position not listed'),
      el('div', { className: 'row' }, saveButton(gene))),
    claimsSection(gene), descriptionSection(gene), tissueSection(gene), namesSection(gene));
}

// ---------- Shelf ----------

const SHELF_KEY = 'gene-explainer-shelf';
/** Saved genes and their notes: { CFTR: 'my note' }. Kept only in this browser. */
let shelf = {};
function readShelf() {
  try { shelf = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(SHELF_KEY)) || {}).filter(([s, note]) => bySymbol.has(s) && typeof note === 'string')); }
  catch { shelf = {}; }
}
readShelf();
const countShelf = () => { $('shelf-count').textContent = Object.keys(shelf).length; };
function storeShelf() {
  countShelf();
  try { localStorage.setItem(SHELF_KEY, JSON.stringify(shelf)); return true; }
  catch { say('Your browser wouldn’t save this. It will be lost when you close the page.'); return false; }
}
function addToShelf(gene) { shelf[gene.symbol] = ''; if (storeShelf()) say(`${gene.symbol} is on your shelf.`); }
function removeFromShelf(gene) {
  if (shelf[gene.symbol] && !confirm(`Remove ${gene.symbol} and its note?`)) return false;
  delete shelf[gene.symbol];
  if (storeShelf()) say(`${gene.symbol} was removed.`);
  return true;
}

const tissueText = g => g.active.length ? g.active.map(a => a.tissue).join(', ') : g.specificity === 3 ? 'No tissue stands out' : g.specificity === 4 ? 'Not detected' : 'No result';
const reviewText = r => `${LEVELS[r.level].name}: ${r.disease} (${INHERITANCE[r.inheritance][0].toLowerCase()})`;

function compareTable(saved) {
  const row = (title, cell) => el('tr', {}, el('th', { scope: 'row' }, title), saved.map(g => el('td', {}, cell(g))));
  return el('div', { className: 'scroll', tabIndex: 0, role: 'region', ariaLabel: 'Comparison table' }, el('table', {},
    el('thead', {}, el('tr', {}, el('td', {}), saved.map(g => el('th', { scope: 'col' }, geneLink(g))))),
    el('tbody', {},
      row('Full name', g => capital(g.name)), row('Location', g => g.location), row('Unusually active in', g => capital(tissueText(g))),
      row('Disease reviews', g => g.reviews.length ? g.reviews.slice(0, 5).map(r => el('div', {}, reviewText(r))).concat(g.reviews.length > 5 ? el('div', {}, `and ${g.reviews.length - 5} more`) : []) : 'Not reviewed yet'))));
}

function showShelf() {
  const saved = Object.keys(shelf).map(s => bySymbol.get(s)), page = $('shelf');
  document.title = 'My shelf | Gene Explainer';
  const back = el('a', { href: '#' + lastSearch }, lastSearch ? '← Back to results' : '← Find genes'), heading = el('h2', { tabIndex: -1 }, 'My shelf');
  if (!saved.length) { page.replaceChildren(back, heading, el('p', {}, 'Nothing here yet. Open a gene and choose “Save to my shelf” to compare genes and keep notes.')); return; }
  page.replaceChildren(back, heading,
    el('p', { className: 'soft' }, 'Your shelf and notes are saved only in this browser. Clearing its data erases them.'),
    el('div', { className: 'row' }, el('button', { type: 'button', onclick: event => downloadNotes(saved, event.target) }, 'Download notes with references')),
    saved.length > 1 ? el('section', {}, el('h3', {}, 'Compare'), compareTable(saved)) : el('p', {}, 'Save a second gene to compare them side by side.'),
    ...saved.map(g => el('div', { className: 'saved' }, el('div', {}, geneLink(g), ' ', capital(g.name)),
      el('label', {}, `Notes on ${g.symbol}`, el('textarea', { value: shelf[g.symbol], oninput: event => { shelf[g.symbol] = event.target.value; storeShelf(); } })),
      el('button', { type: 'button', className: 'plain start', onclick: () => { if (removeFromShelf(g)) { showShelf(); $('shelf').querySelector('h2').focus(); } } }, 'Remove'))));
}

/** Everything on the shelf as text, with numbered references that match the facts. */
async function notesText(saved) {
  const references = [], number = text => { let i = references.indexOf(text); if (i < 0) i = references.push(text) - 1; return `[${i + 1}]`; };
  const lines = ['My gene notes', longDate(today()), ''];
  let missing = false;
  for (const g of saved) {
    lines.push(`${g.symbol}: ${g.name} ${number(cite.names(g))}`, '');
    if (shelf[g.symbol].trim()) lines.push('My notes', shelf[g.symbol].trim(), '');
    let description = '';
    try {
      const plain = await plainFor(g);
      if (plain) description = `${plain.paragraphs.join('\n')} ${number(cite.plain(g, plain))}`;
      else { const summary = await ncbiSummary(g); if (summary) description = `${summary} ${number(cite.ncbi(g))}`; }
    } catch { missing = true; description = '(This didn’t load. Download again when you’re online.)'; }
    if (description) lines.push('What it does (quoted from the source)', description, '');
    lines.push('Disease links', ...(g.reviews.length ? g.reviews.map(r => `- ${reviewText(r)} ${number(cite.review(g, r))}`) : ['- Not reviewed by ClinGen yet']), '');
    if (g.specificity >= 0) lines.push(`Unusually active in: ${tissueText(g)} ${number(cite.atlas(g))}`, '');
    lines.push('');
  }
  lines.push('References', ...references.map((r, i) => `[${i + 1}] ${r}`), '', 'Check these against the reference style your course uses.');
  return { text: lines.join('\n'), missing };
}
async function downloadNotes(saved, button) {
  button.disabled = true;
  const { text, missing } = await notesText(saved);
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  el('a', { href: url, download: 'gene-notes.txt' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  button.disabled = false;
  say(missing ? 'Downloaded, but some descriptions didn’t load.' : 'Notes downloaded.');
}

// ---------- Moving around ----------

let lastSearch = '';
/** The address holds the current gene or filters, so Back works and searches can be shared. */
function route(first) {
  const hash = location.hash.slice(1), params = new URLSearchParams(hash);
  const view = params.get('view') === 'shelf' ? 'shelf' : params.has('gene') ? 'gene' : 'find';
  for (const id of ['find', 'gene', 'shelf']) $(id).hidden = id !== view;
  if (view === 'find') { document.title = 'Gene Explainer'; if (hash !== lastSearch) shown = PAGE; lastSearch = hash; fillForm(params); showResults(); }
  else {
    if (view === 'gene') showGene(params.get('gene')); else showShelf();
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (first !== true) $(view).querySelector('h2')?.focus({ preventScroll: true });
  }
}
let typing;
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => {
    if ($('find').hidden) return;
    shown = PAGE;
    lastSearch = toHash(readForm());
    history.replaceState(null, '', '#' + lastSearch);
    showResults();
  }, 150);
});
$('clear').onclick = () => { fillForm(new URLSearchParams()); form.dispatchEvent(new Event('input')); };
$('show-more').onclick = () => { const next = shown; shown += PAGE; showResults(); $('list').children[next]?.querySelector('a').focus(); };
window.addEventListener('hashchange', route);
window.addEventListener('storage', event => { if (event.key === SHELF_KEY) { readShelf(); countShelf(); if (!$('shelf').hidden) showShelf(); } });

// ---------- Fill in the choices ----------

const option = (value, text) => el('option', { value }, text);
form.elements.tissue.append(...[...window.GENE_DATA.tissues].sort().map(t => option(t, capital(t))));
form.elements.chromosome.append(...CHROMOSOMES.map(c => option(c, c === 'MT' ? 'Mitochondria' : c)));
form.elements.inheritance.append(...Object.entries(INHERITANCE).map(([code, [name]]) => option(code, name)));
$('levels').append(...LEVELS.map((level, i) => el('label', { title: level.means }, el('input', { type: 'checkbox', name: 'levels', value: i }), levelBadge(i))));
$('diseases').append(...[...new Set(genes.flatMap(g => g.reviews.map(r => r.disease)))].sort().map(d => option(d)));
$('updated').textContent = `Gene list, reviews and tissue data from ${longDate(DATA_DATE)}.`;
if (matchMedia('(max-width: 760px)').matches) $('more').open = false;
countShelf();
route(true);
