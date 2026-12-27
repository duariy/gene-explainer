# Gene Explainer

A website for students that finds human genes by question, shows how strong the evidence is and keeps the sources.

**[Try the Gene Explainer](https://duariy.github.io/gene-explainer/)**

<img src="demo.gif" width="800" alt="Finding genes whose link to Brugada syndrome is disputed, opening ANK2, searching the nickname p40, then comparing ANK2 and CFTR on the study shelf.">

*The recording is trimmed and partly sped up.*

## Why I made it

I had never properly studied biology before my first bioinformatics course, so all the new symbols and facts felt like an overload. There are great websites that explain them but they can be hard to find if you don't know they exist. So I picked out the ones I knew had what I needed and brought their information together in one place.

## What it does

- **Find by filters:** choose a tissue, chromosome, disease, inheritance pattern and strength of evidence. You don't need a gene name to start.
- **Sort out nicknames:** search "p40" and it lists all nine genes that have used that name.
- **Show how sure experts are:** each reviewed disease link is labelled, from Definitive to Refuted.
- **Keep the source with the fact:** every section links to the original record and has a citation to copy.
- **Save a study shelf:** compare genes, write notes and download them with numbered references.

## Where the information comes from

| Source | Used for |
| --- | --- |
| [HGNC](https://www.genenames.org/) | Official symbols, names and nicknames |
| [ClinGen](https://clinicalgenome.org/) | Expert reviews of gene and disease links |
| [Human Protein Atlas](https://www.proteinatlas.org/) (CC BY 4.0) | Tissues where a gene is unusually active |
| [MedlinePlus Genetics](https://medlineplus.gov/genetics/) | Plain-language descriptions |
| [NCBI Gene](https://www.ncbi.nlm.nih.gov/gene), through [MyGene.info](https://mygene.info/) | Technical descriptions |
| [UniProt](https://www.uniprot.org/) (CC BY 4.0) | Protein descriptions |

The descriptions are the databases' own words. None of them are written by AI.

## Good to know

- It is for studying only. It is not medical advice and can't explain a genetic test result.
- "Unusually active" means much more active than in most other tissues. A gene can still matter elsewhere. CFTR is a good example: it is linked to cystic fibrosis, which affects the lungs, but it stands out in the pancreas.

## Future improvements

The site doesn't do these yet. I plan to add them:

- Cover more diseases. ClinGen has reviewed about 3,100 genes so far, and the rest say "not reviewed yet".
- Refresh the data automatically. Right now it is a copy from the date shown at the bottom of the page.
- Add genes from other species. Right now it covers human genes only.

## Privacy

Saved genes and notes stay in your browser. Opening a gene asks MyGene.info and UniProt for its description, so they see which gene you opened. The page loads its fonts from Google Fonts.

## Run it

Open `index.html` in a browser. There is nothing to install.

To refresh the data, run `python3 build/build_data.py`. To check the search and filters, run `node find.test.js`.

## Files

- `index.html`, `style.css`: the page and its look
- `find.js`: searching and filtering
- `app.js`: the gene pages, citations and study shelf
- `build/build_data.py`: downloads the public data and writes the `data` folder
