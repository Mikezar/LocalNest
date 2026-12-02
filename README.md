# LocalNest

LocalNest is a local search lab. You build a corpus from the documents on your own disks, index it several ways (different embedding models and chunk sizes), and measure which search works best on your own documents: keyword, semantic or hybrid. Everything runs on your machine, and your files never leave your computer.

## Main idea

**Collect. Index. Compare.** Rather than assuming one search setup is best, LocalNest lets you test it on your own data:

- **Corpus**: browse your disks and add the documents you want (PDF, Word, Markdown, text).
- **Indexes**: create several setups of the same corpus, each with its own embedding model and chunk size.
- **Compare**: run the same query against several indexes with keyword, semantic or hybrid search, side by side.
- **Evaluate**: label which results are relevant for a set of queries, and score every index with Precision@K, Recall@K, MRR and nDCG.

No cloud account, no paid AI API, nothing uploaded.

**Principles**

- **Local-first and private.** Single user, runs on localhost.
- **Originals stay untouched.** LocalNest only reads your files; it never edits, moves, copies or deletes them.
- **Measured, not claimed.** Search quality is shown with metrics on a fixed corpus.
- **Deliberately small.** No authentication, backups, distributed workers or model training in the core release.

## Architecture

```mermaid
flowchart TB
    ui["React UI, in your browser<br/>Corpus, Indexes, Compare, Evaluate"]

    subgraph backend["LocalNest backend: FastAPI, one process"]
        api["API<br/>corpus, indexes, jobs, search, evaluation"]
        worker["Background worker<br/>per index: parse with Docling, chunk, embed"]
        search["Search engine<br/>keyword (FTS5) + semantic (Qdrant), per index"]
        lab["Evaluation<br/>Precision@K, Recall@K, MRR, nDCG"]
    end

    subgraph disk["On your disk"]
        files[("Your files<br/>read only")]
        sqlite[("SQLite<br/>source of truth")]
        qdrant[("Qdrant<br/>one collection per index")]
        models[("Models<br/>cached weights")]
    end

    ui -- "HTTP /api, localhost only" --> api
    api --> worker
    api --> search
    api --> lab
    lab --> search
    files -- "read once" --> worker
    worker --> sqlite
    worker --> qdrant
    models --> worker
    search --> sqlite
    search --> qdrant
```

Everything runs on your machine: the browser talks to one FastAPI process, its worker reads your files and processes them once for every index, and search reads only from SQLite and Qdrant.

**Where data lives** (all under `%LOCALAPPDATA%\LocalNest` by default):

- **Your files**: read only, never changed.
- **SQLite** (`localnest.db`): the corpus, index setups, jobs, chunks per index, query sets and labels. This is the source of truth.
- **Qdrant** (`vectors/`): the embeddings, one collection per index. It can always be rebuilt from SQLite.
- **Models** (`models/`): downloaded model weights, kept out of Git.

## Run locally

You need Python 3.14 or later and Node.js. Clone the repo, then start the backend and the frontend in two terminals.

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

![LocalNest roadmap: 1 Foundation and 2 Library Explorer are done; 3a Corpus: catalog and sync is in progress; next come 3b Index setups, 4 Indexing, 5 Search and compare, 6 Evaluation, Release v0.1, 7 More models and 8 C# Lab SDK](docs/images/roadmap.png)
