"""Downloads the public gene data and writes data/genes.js and data/plain.js.

Run it from the project folder to refresh the data: python3 build/build_data.py
It needs only Python. Pass a folder name to keep the downloads and reuse them next time.
"""
import csv, datetime, json, os, re, sys, tempfile, urllib.request
import xml.etree.ElementTree as ET

SOURCES = {
    'hgnc.tsv': 'https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt',
    'clingen.csv': 'https://search.clinicalgenome.org/kb/gene-validity/download',
    'hpa.json': 'https://www.proteinatlas.org/api/search_download.php?search=&format=json&columns=g,eg,chr,pc,up,rnats,rnatsm,scml&compress=no',
    'ghr.xml': 'https://medlineplus.gov/download/ghr-summaries.xml',
}
LEVELS = ['Definitive', 'Strong', 'Moderate', 'Limited', 'Disputed', 'Refuted', 'No Known Disease Relationship']
SPECIFICITY = ['Tissue enriched', 'Group enriched', 'Tissue enhanced', 'Low tissue specificity', 'Not detected']
TISSUES = {'skin 1': 'skin', 'stomach 1': 'stomach', 'endometrium 1': 'endometrium'}
REPORT = 'https://search.clinicalgenome.org/kb/gene-validity/'

folder = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
def path(name):
    file = os.path.join(folder, name)
    if not os.path.exists(file):
        print('Downloading', name)
        urllib.request.urlretrieve(SOURCES[name], file)
    return file

csv.field_size_limit(10 ** 7)
with open(path('hgnc.tsv'), encoding='utf-8') as f:
    hgnc = [g for g in csv.DictReader(f, delimiter='\t') if g['status'] == 'Approved']

# Expert reviews, grouped by gene
panels, reviews = [], {}
with open(path('clingen.csv'), encoding='utf-8') as f:
    rows = [r for r in csv.reader(f) if len(r) == 10]
start = next(i for i, r in enumerate(rows) if r[0] == 'GENE SYMBOL')
for symbol, gene, disease, _, inheritance, _, level, url, date, panel in rows[start + 1:]:
    if not gene.startswith('HGNC:'):
        continue
    panel = panel.replace(' Gene Curation Expert Panel', '')
    if panel not in panels:
        panels.append(panel)
    assert url.startswith(REPORT), url
    reviews.setdefault(gene, []).append([disease, inheritance, LEVELS.index(level), date[:10], url[len(REPORT):], panels.index(panel)])

with open(path('hpa.json'), encoding='utf-8') as f:
    atlas = {g['Ensembl']: g for g in json.load(f)}

# Plain-language summaries, matched by NCBI Gene number
with open(path('ghr.xml'), encoding='utf-8') as f:
    text = re.sub(r'\sxmlns(:\w+)?="[^"]*"', '', f.read())
root = ET.fromstring(re.sub(r'<(/?)\w+:', r'<\1', text))
plain = {}
for g in root.iter('gene-summary'):
    entrez = next((k.findtext('key') for k in g.iter('db-key') if k.findtext('db') == 'NCBI Gene'), None)
    paragraphs = [re.sub(r'\s+', ' ', ''.join(p.itertext())).strip() for html in g.iter('html') for p in html]
    if entrez and any(paragraphs):
        plain[entrez] = [g.findtext('ghr-page').rsplit('/', 1)[1], g.findtext('reviewed') or '', [p for p in paragraphs if p]]

tissues, genes = [], []
for g in hgnc:
    if g['locus_group'] != 'protein-coding gene' and g['hgnc_id'] not in reviews:
        continue
    a = atlas.get(g['ensembl_gene_id'], {})
    active = sorted(((float(v), TISSUES.get(t, t)) for t, v in (a.get('RNA tissue specific nTPM') or {}).items()), reverse=True)
    for _, t in active:
        if t not in tissues:
            tissues.append(t)
    specificity = a.get('RNA tissue specificity')
    genes.append([
        g['symbol'], g['name'], g['location'], g['alias_symbol'], g['prev_symbol'], int(g['hgnc_id'][5:]),
        g['entrez_id'], g['ensembl_gene_id'], g['uniprot_ids'].split('|')[0],
        SPECIFICITY.index(specificity) if specificity in SPECIFICITY else -1,
        [[tissues.index(t), v] for v, t in active],
        sorted(reviews.get(g['hgnc_id'], []), key=lambda r: (r[2], r[0].lower())),
    ])
genes.sort(key=lambda g: g[0])
assert len(genes) > 19000 and sum(len(g[11]) for g in genes) == sum(map(len, reviews.values()))

updated = datetime.date.fromtimestamp(os.path.getmtime(path('clingen.csv'))).isoformat()
def write(name, variable, value):
    os.makedirs('data', exist_ok=True)
    with open(f'data/{name}', 'w', encoding='utf-8') as f:
        f.write(f'window.{variable}=' + json.dumps(value, ensure_ascii=False, separators=(',', ':')) + ';\n')
write('genes.js', 'GENE_DATA', {'updated': updated, 'tissues': tissues, 'panels': panels, 'genes': genes})
write('plain.js', 'PLAIN', plain)
print(len(genes), 'genes,', sum(map(len, reviews.values())), 'reviews,', len(plain), 'plain summaries')
