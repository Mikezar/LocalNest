# LocalNest

LocalNest vectorizes the documents on your own disks and lets you search them with hybrid search, combining keyword and semantic retrieval, all on your machine. You browse your files and add the ones you want; LocalNest indexes them for search, and your files never leave your computer.

## Main idea

**Index. Search. Experiment.** LocalNest turns the documents scattered across your disks (PDF, Word, Markdown, text) into a vector index on your own computer, and searches it with hybrid search: keyword and semantic retrieval combined. No cloud account, no paid AI API, nothing uploaded.

The second half of the idea is the **Retrieval Lab**: rather than assuming semantic or hybrid search is better, you compare keyword, semantic and hybrid search on a labeled set of your own queries and measure the difference.

**Principles**

- **Local-first and private.** Single user, runs on localhost.
- **Originals stay untouched.** LocalNest only reads your files; it never edits, moves, copies or deletes them.
- **Measured, not claimed.** Search quality is shown with metrics on a fixed corpus.
- **Deliberately small.** No authentication, backups, distributed workers or model training in the core release.

## Architecture

```mermaid
flowchart TB
    ui["React UI, in your browser<br/>Storage, Search, Lab, Settings"]

    subgraph backend["LocalNest backend: FastAPI, one process"]
        api["API<br/>browse, index, jobs, search, lab"]
        worker["Background worker<br/>parse with Docling, chunk, embed"]
        search["Search engine<br/>keyword (FTS5) + semantic (Qdrant)"]
        lab["Retrieval Lab<br/>Precision@K, Recall@K, MRR, nDCG"]
    end

    subgraph disk["On your disk"]
        files[("Your files<br/>read only")]
        sqlite[("SQLite<br/>source of truth")]
        qdrant[("Qdrant<br/>embeddings")]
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

Everything runs on your machine: the browser talks to one FastAPI process, its worker reads your files once to index them, and search reads only from SQLite and Qdrant.

**Where data lives** (all under `%LOCALAPPDATA%\LocalNest` by default):

- **Your files**: read only, never changed.
- **SQLite** (`localnest.db`): documents, jobs, extracted text and chunks. This is the source of truth.
- **Qdrant** (`vectors/`): the embeddings. It can always be rebuilt from SQLite.
- **Models** (`models/`): downloaded model weights, kept out of Git.

## Run locally

You need Python 3.15 or later and Node.js. Clone the repo, then start the backend and the frontend in two terminals.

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

### 1 · Foundation (done)

- [x] Set up the FastAPI service, settings, tests and linting

### 2 · Library Explorer (done)

- [x] Browse folders and search file names

### 3a · Catalog and sync (in progress)

- [x] Add files and folders (save their details for indexing and sync)
- [ ] Detect changed and missing files
- [ ] Update or remove added files

### 3b · Processing and vectors (next)

- [ ] Check that Docling and PyTorch run on Python 3.15
- [ ] Parse, chunk and embed one file end to end
- [ ] Index whole folders, with progress
- [ ] Index changed files again

### 4 · Search Engine

- [ ] Add keyword search
- [ ] Add semantic search
- [ ] Combine both into hybrid search

### Release v0.1 (first release)

- [ ] Publish as an installable package: `pipx install localnest`
- [ ] Write the docs and record a demo

### 5 · Custom models

- [ ] Use any embedding model, by name or from a local folder
- [ ] Keep each model in its own index

### 6 · Retrieval Lab (v0.2)

- [ ] Build a set of test queries with expected results
- [ ] Compare search methods and models with metrics

### 7 · C# Lab SDK

- [ ] Version the API under `/api/v1` and publish its OpenAPI spec
- [ ] Ship a NuGet package: a generated client plus a small, readable Lab layer
- [ ] Run Lab experiments from C# and assert on the metrics in xUnit or NUnit tests
- [ ] Start LocalNest headless for tests and CI, without the UI
