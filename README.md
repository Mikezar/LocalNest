# LocalNest

LocalNest is a local search lab. You build a corpus from the documents on your own disks, index it several ways with different embedding models and chunk sizes, and measure which search works best on your own documents: keyword, semantic or hybrid. Your documents never leave your computer.

## Main idea

Rather than assuming one search setup is best, LocalNest lets you test it on your own data. The lab works in four steps:

1. **Corpus.** Browse your disks and add the documents you want to search (PDF, Word, Markdown, text). Every index is built from this same set, so comparisons are fair.
2. **Indexes.** An index is one way of processing the corpus: an embedding model plus a chunk size. Create several to compare them.
3. **Compare.** Run the same query against several indexes with keyword, semantic or hybrid search, side by side.
4. **Evaluate.** Label which results are relevant for a set of queries, and score every index with Precision@K, Recall@K, MRR and nDCG.

**Models** are configured once and used by any number of indexes:

- **Built in:** `all-MiniLM-L6-v2`, a small, fast English model. It is always available and can't be removed.
- **From Hugging Face:** search for embedding models and add the ones you want. For now, only models within these limits can be added:
  - sentence-transformers models that produce embeddings
  - an Apache 2.0 or MIT licence
  - not gated (no account or accepted terms needed) and no custom code
  - up to 600M parameters and 2.5 GB of weights, so they run on a CPU
- **Pinned:** every model is stored with the exact Hugging Face revision it was added at, so an index always uses the same weights, even if the model changes upstream.
- **Downloaded on demand:** adding a model only stores its details. The weights are downloaded the first time an index that uses the model is built.

**Principles**

- **Local and private.** Single user, runs on localhost. Your documents, chunks and vectors stay on your machine. The only network access is to Hugging Face, to search for models and download their weights once.
- **Originals stay untouched.** LocalNest only reads your files; it never edits, moves, copies or deletes them.
- **Measured, not claimed.** Search quality is shown with metrics on a fixed corpus.
- **Reproducible.** Models are pinned to a revision, and an index's model and chunk size never change after it is created.
- **Deliberately small.** No authentication, backups, distributed workers or model training in the core release.

**What works today:** adding files to the corpus, removing them again and syncing them with changes on disk, creating indexes and building them in the background (parsing, chunking and embedding every file), seeing each file's status and chunks per index, previewing it, and adding models from Hugging Face. Search and compare is the next milestone; see the roadmap.

## Architecture

```mermaid
flowchart TB
    ui["React UI, in your browser<br/>Corpus, Indexes, Compare, Evaluate, Models"]
    hub(["Hugging Face Hub<br/>model search and weights"])

    subgraph backend["LocalNest backend: FastAPI, one process"]
        api["API<br/>corpus, models, indexes, jobs, search, evaluation"]
        worker["Background worker<br/>per index: parse with Docling, chunk, embed"]
        search["Search engine<br/>keyword (FTS5) + semantic (Qdrant), per index"]
        lab["Evaluation<br/>Precision@K, Recall@K, MRR, nDCG"]
    end

    subgraph disk["On your disk"]
        files[("Your files<br/>read only")]
        sqlite[("SQLite<br/>source of truth")]
        qdrant[("Qdrant<br/>one collection per index")]
        models[("Model weights<br/>downloaded once")]
    end

    ui -- "HTTP /api, localhost only" --> api
    api -- "search and add models" --> hub
    hub -- "weights, first build only" --> models
    api --> worker
    api --> search
    api --> lab
    lab --> search
    files -- "read" --> worker
    models --> worker
    worker --> sqlite
    worker --> qdrant
    search --> sqlite
    search --> qdrant
```

The browser talks to one FastAPI process. Its worker reads your files and processes them once for every index, and search reads only from SQLite and Qdrant. Hugging Face is contacted only for the Models page and for the first download of a model's weights.

**Where data lives** (under `%LOCALAPPDATA%\LocalNest` by default):

- **Your files**: read only, never changed.
- **SQLite** (`localnest.db`): the corpus, models, index setups, jobs, and each index's chunks and per-file status; later also query sets and labels. This is the source of truth.
- **Qdrant** (`vectors/`): the embeddings, one collection per index. It can always be rebuilt from SQLite.
- **Model weights**: downloaded from Hugging Face the first time they're needed and cached locally.

## Run locally

You need Python 3.14 or later and Node.js, and an internet connection when you search for or add models. Clone the repo, then start the backend and the frontend in two terminals.

**Backend** (first terminal)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -e .
.venv\Scripts\fastapi dev
```

**Frontend** (second terminal)

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The database is created and kept up to date automatically when the backend starts. On macOS or Linux, use `.venv/bin/` instead of `.venv\Scripts\`.

**Configuration** (optional environment variables)

| Variable | Default | Purpose |
| --- | --- | --- |
| `LOCALNEST_DATA_DIR` | `%LOCALAPPDATA%\LocalNest` | Where the database and other data are stored |
| `LOCALNEST_WORKER_ENABLED` | `true` | Runs the background worker that processes jobs |
| `LOCALNEST_WORKER_POLL_INTERVAL` | `5.0` | Seconds the worker waits between checks when idle |

**Checks**

- Backend, from `backend`: install the dev tools once with `.venv\Scripts\pip install -e ".[dev]"`, then `ruff check .`, `mypy src tests`, `pytest`
- Frontend, from `frontend`: `npm run lint`, `npm run test -- --run`, `npm run build`

## Roadmap

Indexes now build from the corpus. Search and comparison come next.

### At a glance

| Phase | Status | Goal |
| --- | --- | --- |
| 1 · Foundation | 🟢 Done | Backend service, tests and tooling |
| 2 · Library Explorer | 🟢 Done | Browse folders and find files |
| 3 · Indexes and models | 🟢 Done | Index setups and Hugging Face models |
| 4 · Corpus | 🟢 Done | Add, remove and sync files with disk |
| 5 · Indexing | 🔵 In progress | Reliable, verifiable index builds |
| 6 · Search and compare | ⚪ Next | Keyword, semantic and hybrid search side by side |
| 7 · Local and cloud embedding providers | ⚪ Planned | One interface for local and cloud models |
| 8 · Evaluation | ⚪ Planned | Labelled queries, Hit@5 and latency |
| 9 · Import and export | ⚪ Planned | Reproducible, shareable comparisons |
| **Release v0.1** | 🔶 First release | CI, installable package, GitHub Releases |
| 10 · Ranking experiments | ⚪ Planned | Fusion weights and reranking |
| 11 · Custom models and providers | ⚪ Planned | Models from disk, custom runtimes |
| 12 · Image similarity search | ⚪ Planned | Find similar images |
| 13 · Multimodal search | ⚪ Planned | Text and images in one vector space |
| 14 · Advanced evaluation | ⚪ Planned | Graded labels, Recall@K, MRR, nDCG |
| 15 · C# Lab SDK and search regression checks | ⚪ Planned | Saved experiments from C# and CI |

### 🟢 Shipped

**1 · Foundation**

- [x] Backend service, tests and tooling

**2 · Library Explorer**

- [x] Browse folders and find files

**3 · Indexes and models**

- [x] Choose an embedding model and chunk size for each index
- [x] Add embedding models from Hugging Face

**4 · Corpus**

- [x] Add files and folders
- [x] Remove files from the corpus
- [x] Keep the corpus in sync with changes on disk

### 🔵 In progress

**5 · Indexing**

- [x] Build every index from the corpus
- [x] Show each file's status and chunks per index
- [ ] Retry failed jobs and verify each index is complete

### ⚪ Toward v0.1

**6 · Search and compare** · Next

- [ ] Run keyword, semantic and hybrid search with reciprocal rank fusion
- [ ] Compare ranked results and matching passages side by side

**7 · Local and cloud embedding providers**

- [ ] Connect local models and opt-in cloud APIs through one interface
- [ ] Compare providers on identical passages using separate indexes

**8 · Evaluation**

- [ ] Save queries and label the expected document for each
- [ ] Measure Hit@5 and latency, then inspect gains and losses

**9 · Import and export**

- [ ] Compare saved rankings from other search systems
- [ ] Export results and settings to reproduce a comparison

**🔶 Release v0.1** · First release

- [ ] Run frontend and backend checks on pull requests in GitHub Actions
- [ ] On version tags, build and test the installable package
- [ ] Publish passing builds to GitHub Releases with a quickstart and demo

### ⚪ After v0.1

**10 · Ranking experiments**

- [ ] Tune the balance between keyword and vector results
- [ ] Measure the effect of reranking on the same queries

**11 · Custom models and providers**

- [ ] Load embedding models from disk for offline experiments
- [ ] Add adapters for custom runtimes and provider-specific APIs

**12 · Image similarity search**

- [ ] Index image files and find similar images using a reference image
- [ ] Inspect thumbnails and open the original files

**13 · Multimodal search**

- [ ] Embed text and images in a shared vector space
- [ ] Find images by description and passages by image

**14 · Advanced evaluation**

- [ ] Grade relevant documents and images for each query
- [ ] Compare Recall@K, MRR and nDCG across runs

**15 · C# Lab SDK and search regression checks**

- [ ] Run saved experiments from C# or the command line
- [ ] Flag search regressions in CI
