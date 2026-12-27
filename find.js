// Searching and filtering. No page code here, so it can be tested on its own.
const LEVELS = [
  { name: 'Definitive', bars: 4, means: 'Shown repeatedly, and it has held up over time.' },
  { name: 'Strong', bars: 3, means: 'Well supported by several independent findings.' },
  { name: 'Moderate', bars: 2, means: 'Some convincing evidence, but more is needed.' },
  { name: 'Limited', bars: 1, means: 'Only a little evidence so far.' },
  { name: 'Disputed', bars: 0, means: 'Newer evidence has put the claim in doubt.' },
  { name: 'Refuted', bars: 0, means: 'The evidence against the claim outweighs the evidence for it.' },
  { name: 'No known link', bars: 0, means: 'Reviewed, but no evidence for a link was found.' }
];
const INHERITANCE = {
  AD: ['Autosomal dominant', 'one changed copy can be enough'],
  AR: ['Autosomal recessive', 'usually both copies are changed'],
  XL: ['X-linked', 'the gene is on the X chromosome'],
  SD: ['Semidominant', 'two changed copies usually have a stronger effect than one'],
  MT: ['Mitochondrial', 'passed down through the mother'],
  UD: ['Not determined', 'the pattern is not settled']
};
const CHROMOSOMES = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), 'X', 'Y', 'MT'];

/** p53, P-53 and P 53 all count as the same nickname. */
const tidy = text => text.toUpperCase().replace(/[\s\-_.]/g, '');

function chromosomeOf(location) {
  if (/^mito/i.test(location)) return 'MT';
  const match = location.match(/^(\d+|X|Y)(?=[pqc ]|$)/);
  return match ? match[1] : '';
}

/** Turns the compact data file into gene objects. */
function readGenes(data) {
  return data.genes.map(([symbol, name, location, aliases, old, hgnc, entrez, ensembl, uniprot, specificity, active, reviews]) => {
    const nicknames = [...new Set([...aliases.split('|'), ...old.split('|')].filter(Boolean))];
    return {
      symbol, name, location, nicknames, hgnc, entrez, ensembl, uniprot, specificity,
      chromosome: chromosomeOf(location),
      active: active.map(([tissue, amount]) => ({ tissue: data.tissues[tissue], amount })),
      reviews: reviews.map(([disease, inheritance, level, date, report, panel]) => ({
        disease, inheritance, level, date, panel: data.panels[panel],
        url: 'https://search.clinicalgenome.org/kb/gene-validity/' + report
      })),
      key: tidy(symbol), nicknameKeys: nicknames.map(tidy)
    };
  });
}

/** Everyone who goes by this name: the official owner first, then genes with it as a nickname. */
function goesBy(genes, text) {
  const key = tidy(text);
  if (!key) return [];
  const official = genes.filter(g => g.key === key);
  return [...official, ...genes.filter(g => g.key !== key && g.nicknameKeys.includes(key))];
}

/** The reviews that match every review filter at once, so "recessive" and "definitive" describe the same disease. */
function matchingReviews(gene, filters) {
  const disease = (filters.disease || '').trim().toLowerCase(), levels = filters.levels || [];
  return gene.reviews.filter(r =>
    (!disease || r.disease.toLowerCase().includes(disease)) &&
    (!filters.inheritance || r.inheritance === filters.inheritance) &&
    (!levels.length || levels.includes(r.level)));
}

function findGenes(genes, filters) {
  const text = (filters.q || '').trim(), key = tidy(text), words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const aboutReviews = Boolean((filters.disease || '').trim() || filters.inheritance || (filters.levels || []).length);
  const rank = gene => {
    if (!key) return 1;
    if (gene.key === key) return 5;
    if (gene.nicknameKeys.includes(key)) return 4;
    if (gene.key.startsWith(key)) return 3;
    if (text.length < 3) return 0;
    const name = gene.name.toLowerCase();
    if (words.every(w => name.includes(w))) return 2;
    return gene.reviews.some(r => words.every(w => r.disease.toLowerCase().includes(w))) ? 1 : 0;
  };
  const found = [];
  for (const gene of genes) {
    if (filters.chromosome && gene.chromosome !== filters.chromosome) continue;
    if (filters.tissue && !gene.active.some(a => a.tissue === filters.tissue)) continue;
    const reviews = matchingReviews(gene, filters);
    if (aboutReviews && !reviews.length) continue;
    const score = rank(gene);
    if (score) found.push({ gene, reviews, score });
  }
  return found.sort((a, b) => b.score - a.score || a.gene.symbol.localeCompare(b.gene.symbol, 'en', { numeric: true }));
}

if (typeof module !== 'undefined') module.exports = { LEVELS, INHERITANCE, CHROMOSOMES, tidy, chromosomeOf, readGenes, goesBy, matchingReviews, findGenes };
