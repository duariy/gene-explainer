// Run with: node find.test.js
const assert = require('assert');
global.window = {};
require('./data/genes.js'); require('./data/plain.js');
const F = require('./find.js');
const genes = F.readGenes(window.GENE_DATA), get = s => genes.find(g => g.symbol === s), names = list => list.map(g => g.symbol);

assert.equal(names(F.goesBy(genes, 'p53'))[0], 'TP53');
assert.deepEqual(names(F.goesBy(genes, 'MRP7')).sort(), ['ABCC10', 'CFTR']);
assert.ok(F.goesBy(genes, 'p40').length >= 9);
assert.equal(names(F.goesBy(genes, 'CAP1'))[0], 'CAP1');
assert.ok(names(F.goesBy(genes, 'cap1')).includes('PRSS8'));
assert.deepEqual(F.goesBy(genes, '  '), []);

assert.equal(F.chromosomeOf('7q31.2'), '7'); assert.equal(F.chromosomeOf('Xq28'), 'X');
assert.equal(F.chromosomeOf('mitochondria'), 'MT'); assert.equal(F.chromosomeOf('13cen'), '13'); assert.equal(F.chromosomeOf('not on reference assembly'), '');
assert.ok(genes.filter(g => !g.chromosome).length < 10);

const cf = F.findGenes(genes, { disease: 'cystic fibrosis' });
assert.ok(cf.some(f => f.gene.symbol === 'CFTR'));
assert.equal(F.findGenes(genes, { q: 'cystic fibrosis' })[0].gene.symbol, 'CFTR');
assert.equal(F.findGenes(genes, { q: 'CFTR' })[0].gene.symbol, 'CFTR');
assert.ok(get('CFTR').active.some(a => a.tissue === 'pancreas') && !get('CFTR').active.some(a => a.tissue === 'lung'));
assert.equal(F.findGenes(genes, { q: 'zzzzzz' }).length, 0);
assert.ok(F.findGenes(genes, { q: '.*(' }).length === 0);

// Every filter holds for the same review
const f = { tissue: 'liver', inheritance: 'AR', levels: [0], chromosome: '1' }, r = F.findGenes(genes, f);
assert.ok(r.length > 0);
for (const { gene, reviews } of r) assert.ok(gene.chromosome === '1' && gene.active.some(a => a.tissue === 'liver') && reviews.length && reviews.every(x => x.inheritance === 'AR' && x.level === 0));
const split = genes.filter(g => g.reviews.some(x => x.inheritance === 'AR') && g.reviews.some(x => x.level === 5) && !g.reviews.some(x => x.level === 5 && x.inheritance === 'AR'));
const both = new Set(F.findGenes(genes, { inheritance: 'AR', levels: [5] }).map(x => x.gene.symbol));
assert.ok(split.length && split.every(g => !both.has(g.symbol)));

const all = genes.flatMap(g => g.reviews);
assert.ok(all.every(x => F.LEVELS[x.level] && F.INHERITANCE[x.inheritance] && /^\d{4}-\d\d-\d\d$/.test(x.date) && x.panel));
assert.ok(window.PLAIN[get('CFTR').entrez][2][0].startsWith('The CFTR gene provides instructions'));
console.log('All checks passed:', genes.length, 'genes,', all.length, 'reviews');
