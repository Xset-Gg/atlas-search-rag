# Atlas Search

## Enterprise RAG Platform for AI-Powered Document Intelligence and Hybrid Knowledge Retrieval

Atlas Search is a local-first research workspace for indexing PDF, DOCX, TXT, and CSV files, finding relevant passages, and asking questions with answers grounded in those files. Search results and answers include source passages so users can inspect the evidence. When the indexed documents do not support an answer, the assistant refuses rather than filling gaps from outside knowledge.

The project runs on one machine with a SQLite database. Its default embedding and answer paths work without a paid API key or a downloaded model. An OpenAI-compatible chat-completions provider and sentence-transformers models are optional.

## Contents

- [Features](#features)
- [Technology](#technology)
- [Architecture](#architecture)
- [How retrieval and answers work](#how-retrieval-and-answers-work)
- [Installation and startup](#installation-and-startup)
- [Configuration](#configuration)
- [API](#api)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Security and privacy](#security-and-privacy)
- [Known limitations](#known-limitations)
- [Future improvements](#future-improvements)
- [Author and license](#author-and-license)

## Features

- Upload up to 20 files per request; PDF, DOCX, TXT, and CSV files are supported, with a configurable per-file size limit (25 MB by default).
- Validate extensions and basic file signatures, sanitize filenames, and reject empty, binary, unsupported, or duplicate files. Duplicate detection uses SHA-256.
- Process uploads in a bounded background worker pool. Track progress, failures, and processing logs.
- Search with hybrid BM25 keyword and dense-vector retrieval, or choose keyword-only or semantic-only retrieval. Results expose relevance, BM25, dense, and reciprocal-rank-fusion scores.
- Ask follow-up questions in saved conversations. Answers are extractive by default; an optional LLM can synthesize only from retrieved passages. Unsupported questions are refused.
- Open numbered citations to preview the original extracted chunks, with page information where available.
- Review database-backed usage analytics and run retrieval evaluations against labeled questions.
- Use a responsive research workspace with Overview, AI Search, a searchable document library, Collections, Analytics, Settings, and processing logs.
- Save recent searches and collection membership in the current browser. Collections are local UI organization only; they are not stored in the backend or shared across browsers.

## Technology

| Layer | Technologies |
|---|---|
| Frontend | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, Framer Motion, Recharts, Lucide |
| Backend | Python 3.10+, FastAPI, Uvicorn, Pydantic |
| Persistence | SQLite with WAL mode, foreign keys, and application-managed schema migration |
| Text and files | pypdf, python-docx, Python CSV/text processing |
| Retrieval | NumPy, in-project BM25, normalized dense-vector dot products, Reciprocal Rank Fusion, lexical coverage reranking |
| Optional models | sentence-transformers for embeddings and/or cross-encoder reranking; an OpenAI-compatible chat completions API |

## Architecture

```text
Browser
  └── Next.js frontend (frontend/, default port 3001)
        └── JSON and multipart HTTP requests (NEXT_PUBLIC_API_URL)
              └── FastAPI backend (backend/, default port 8001)
                    ├── document validation and background ingestion
                    ├── parsers, chunking, embeddings, retrieval, and RAG answers
                    └── SQLite database and local uploaded files (data/)
```

The frontend API client is in `frontend/lib/api.ts`. The backend mounts its routers beneath `/api`. The database defaults to `data/rag.db`; uploaded originals are stored under `data/uploads/`. The retrieval layer builds an in-memory index snapshot from ready documents and their chunks/vectors, and invalidates that snapshot when ingestion or deletion changes the index.

## How retrieval and answers work

### 1. Document ingestion

The upload endpoint streams files to storage with a size cap. It sanitizes the client-supplied filename, checks the extension and file signature/content, calculates a SHA-256 digest, and rejects duplicates already in the database. Accepted documents are recorded as queued and submitted to a bounded `ThreadPoolExecutor`; parsing and indexing do not run on the upload request thread.

The worker records job state and progress, then parses, cleans, chunks, embeds, and stores the result. A failed parse or processing step is recorded on the document and in processing logs. On application startup, queued or interrupted processing documents are requeued; jobs left running are marked as interrupted.

### 2. Text extraction and chunking

- **PDF:** `pypdf` extracts text page by page; page numbers are retained for citations. Password-protected or image-only/scanned PDFs are not OCR-processed.
- **DOCX:** `python-docx` extracts paragraphs and table rows.
- **TXT:** UTF-8 (including BOM) is preferred, with Windows-1252/Latin-1 fallback decoding.
- **CSV:** rows are converted into readable records with their column names; groups of up to 25 data rows form parsing sections.

Text is Unicode-normalized and cleaned of control characters, soft hyphens, and common line-wrap artifacts. Sentence-aware chunking defaults to 160 words with 30 words of overlap. Long sentences are hard-split to respect the configured chunk budget. Chunks preserve PDF page numbers and CSV row structure.

### 3. Embedding and indexing

The default `hashing` embedder is deterministic and model-free. It hashes analyzed terms, adjacent term pairs, and character trigrams into normalized NumPy vectors (512 dimensions by default). This captures lexical and sub-word similarity, not deep semantic meaning.

Set `EMBEDDING_BACKEND=sentence-transformers` and install the optional package to use the configured sentence-transformers model. The implementation reports a fallback reason and uses hashing if that model cannot be loaded. Vectors are stored as float32 BLOBs in SQLite alongside chunks.

### 4. Hybrid retrieval and reranking

For a query, the backend analyzes terms using the same tokenization, stop-word removal, and light stemming used for documents. Hybrid mode ranks candidates independently with:

1. **BM25**, using term frequency and inverse document frequency.
2. **Dense similarity**, using the dot product of normalized query and document vectors.
3. **Reciprocal Rank Fusion (RRF)**, which combines the two ranked lists.
4. **Reranking**, which sorts candidates by relevance and then fused score.

The default lexical reranker scores query-term coverage and query-bigram coverage. An optional sentence-transformers cross-encoder can replace it. The API also supports `keyword` and `semantic` modes. Candidate count, top-k, RRF constant, and minimum relevance are configurable.

### 5. Grounded answer generation and citations

The answer pipeline retrieves passages in hybrid mode and applies a minimum-relevance gate. If no passage is relevant enough, it returns a refusal with no citations.

Without an LLM, Atlas selects up to three query-relevant sentences from the retrieved passages and labels them with passage numbers. It marks answers as partial when the selected sentences cover too little of the query. If `LLM_API_KEY` is configured, the backend sends the question and selected passages to the configured OpenAI-compatible `/chat/completions` endpoint, instructing the model to answer only from those passages and cite them. An insufficient-context response is refused; provider/network errors fall back to the local extractive answer and are reported in the response.

Citations map back to document IDs, chunk IDs, filenames, page numbers, and snippets. The frontend can open the corresponding document preview and highlight the cited chunk.

## Installation and startup

### Requirements

- Windows 11 with PowerShell 5.1 or PowerShell 7 (the supplied scripts target Windows).
- Python 3.10 or later.
- Node.js 18.18 or later and npm.

### Recommended Windows PowerShell setup

From the project root:

```powershell
Copy-Item .env.example .env
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

`start.ps1` creates the Python virtual environment, installs backend and frontend dependencies when needed, builds the frontend for the configured API URL, and starts both services. The example configuration uses:

- Frontend: <http://localhost:3001>
- Backend health: <http://localhost:8001/api/health>
- Interactive API documentation: <http://localhost:8001/docs>

Stop only the processes recorded by the startup script with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\stop.ps1
```

The startup script checks for port conflicts and does not terminate programs it did not start. If you use different ports, update `BACKEND_PORT` and `FRONTEND_PORT` in `.env`; the script derives the API URL and CORS origins from those ports.

### Run the services separately

First install the backend dependencies and create a virtual environment from the project root:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

In **Terminal 1**, start the API from the project root:

```powershell
$env:CORS_ORIGINS = "http://localhost:3001,http://127.0.0.1:3001"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8001
```

In **Terminal 2**, install and run the frontend:

```powershell
Set-Location .\frontend
npm ci
$env:NEXT_PUBLIC_API_URL = "http://localhost:8001/api"
npm run dev
```

`npm run dev` and `npm run start` use port 3001. For a production frontend, run `npm run build` first, then `npm run start`; set `NEXT_PUBLIC_API_URL` before building because Next.js embeds this public URL at build time.

### Try the sample documents

The `sample_docs/` directory contains small, fictional employee, cold-chain, inventory, roadmap, and shipping examples in all four supported file formats. Upload them from the Document Library page. The PDF and DOCX samples can be regenerated with:

```powershell
.\.venv\Scripts\python.exe .\scripts\generate_samples.py
```

That command requires the development dependencies in `requirements-dev.txt` (including `reportlab`).

## Configuration

Copy `.env.example` to `.env`. The checked-in example contains only local defaults and a blank optional API key; put real credentials only in your ignored `.env` or process environment.

| Variable | Default | Purpose |
|---|---:|---|
| `BACKEND_PORT` | `8001` | Port used by `start.ps1` for Uvicorn. |
| `FRONTEND_PORT` | `3001` | Port used by `start.ps1` for Next.js. |
| `RAG_DATA_DIR` | `data` | Directory for `rag.db` and uploaded originals; relative paths resolve from the project root. |
| `MAX_UPLOAD_MB` | `25` | Maximum size of one uploaded file. |
| `CHUNK_WORDS` | `160` | Target maximum words per chunk; must be at least 20. |
| `CHUNK_OVERLAP_WORDS` | `30` | Word overlap between neighboring chunks; must be less than `CHUNK_WORDS`. |
| `EMBEDDING_BACKEND` | `hashing` | `hashing` or optional `sentence-transformers`. |
| `EMBEDDING_DIM` | `512` | Vector size for the hashing embedder (minimum 64). |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | Model name when the sentence-transformers embedder is enabled. |
| `RERANKER_BACKEND` | `lexical` | `lexical` or optional `cross-encoder`. |
| `RERANKER_MODEL` | `cross-encoder/ms-marco-MiniLM-L-6-v2` | Model name when cross-encoder reranking is enabled. |
| `TOP_K` | `5` | Maximum result passages returned by search and used by answers. |
| `CANDIDATE_POOL` | `20` | Number of candidates considered before reranking. |
| `RRF_K` | `60` | Reciprocal Rank Fusion constant. |
| `MIN_RELEVANCE` | `0.4` | Relevance below which search/answer requests are refused. |
| `MAX_CONTEXT_CHARS` | `3000` | Maximum retrieved context characters sent to answer generation. |
| `LLM_API_KEY` | *(blank)* | Optional credential; blank keeps answer generation local/extractive. |
| `LLM_API_BASE` | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `LLM_MODEL` | `gpt-4o-mini` | Chat-completions model identifier. |
| `LLM_TIMEOUT_S` | `30` | Optional provider request timeout. |
| `JOB_WORKERS` | `2` | Maximum concurrent document-processing workers. |
| `CORS_ORIGINS` | Derived by startup script | Comma-separated allowed browser origins. |
| `LOG_LEVEL` | `INFO` | Python console logging level. |
| `NEXT_PUBLIC_API_URL` | Derived by startup script | Frontend API base URL; set before a manual frontend build. |

Sentence-transformers and cross-encoder support require the optional `sentence-transformers` package and model downloads; these are not installed by the default requirements.

## API

All routes are mounted under `/api`. Open `/docs` on the backend to explore the live OpenAPI schema.

| Method and route | Purpose |
|---|---|
| `GET /api/health` | Backend, database, embedding, reranker, answer-mode, and limit status. |
| `GET /api/documents` | List indexed and processing documents. |
| `POST /api/documents` | Upload one or more files as multipart field `files`. |
| `GET /api/documents/{id}` | Document details and jobs. |
| `GET /api/documents/{id}/preview` | Extracted chunks for document preview. |
| `DELETE /api/documents/{id}` | Delete a document and its chunks, vectors, jobs, stored file, and related evaluation cases. |
| `POST /api/search` | Ranked search; accepts `query`, `top_k`, and `mode` (`hybrid`, `keyword`, or `semantic`). |
| `GET /api/conversations` | List saved conversations. |
| `POST /api/conversations` | Create a conversation. |
| `GET /api/conversations/{id}` | Read conversation messages and citations. |
| `POST /api/conversations/{id}/messages` | Add a user question and return a grounded answer. |
| `DELETE /api/conversations/{id}` | Delete a conversation. |
| `GET /api/stats` | Overview metrics, 14-day activity, recent jobs, and latest evaluation. |
| `GET /api/analytics?days=30` | Database-backed analytics for 1–365 days. |
| `GET /api/jobs`, `GET /api/jobs/{id}` | Background processing job status. |
| `GET /api/logs` | Processing logs; supports `limit` and `level` filters. |
| `GET/POST /api/evaluation/cases` | List or create labeled retrieval evaluation cases. |
| `DELETE /api/evaluation/cases/{id}` | Delete an evaluation case. |
| `POST /api/evaluation/run` | Evaluate retrieval against saved cases. |
| `GET /api/evaluation/runs` | List evaluation runs. |

## Testing

Install the test dependencies and run the backend suite from the project root:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q backend\tests
```

The backend tests use temporary data directories and cover text processing, all four file formats, uploads and validation, background ingestion, search modes, grounded answers and refusals, mocked LLM success/fallback, analytics, evaluation, deletion, and database migration.

Run frontend checks from `frontend/`:

```powershell
npm ci
npm run typecheck
$env:NEXT_PUBLIC_API_URL = "http://localhost:8001/api"
npm run build
```

The optional scripts in `tests/e2e/` are Python browser tests and may require a separately installed Chrome/Playwright environment; they are not part of the backend pytest suite.

## Project structure

```text
.
├── backend/
│   ├── app/
│   │   ├── api/                 # FastAPI route groups
│   │   ├── analytics.py         # Database-backed metrics, jobs, and logs
│   │   ├── db.py                # SQLite schema, transactions, migrations
│   │   ├── documents.py         # Upload validation, storage, preview, delete
│   │   ├── embeddings.py        # Hashing and optional transformer embeddings
│   │   ├── ingestion.py         # Background parse/chunk/embed/store pipeline
│   │   ├── rag.py               # Relevance gate, answer generation, citations
│   │   ├── retrieval.py         # BM25, dense ranking, RRF, reranking
│   │   └── text_processing.py   # Parsers, cleaning, analysis, chunking
│   └── tests/                   # Backend API and text-processing tests
├── frontend/
│   ├── app/                     # App Router pages and global styles
│   ├── components/              # Shared shell, UI primitives, preview drawer
│   └── lib/                     # API client, types, formatters, hooks
├── sample_docs/                 # Small fictional example source documents
├── scripts/                     # Sample document generation
├── tests/e2e/                   # Optional browser test scripts
├── .env.example                 # Safe local configuration template
├── requirements*.txt            # Python runtime and development dependencies
├── start.ps1 / stop.ps1         # Windows service lifecycle scripts
└── package.json                 # Root convenience scripts
```

## Security and privacy

- The supplied startup script binds Uvicorn to `127.0.0.1`; this project has **no authentication or authorization**. Do not expose it to an untrusted network without adding an appropriate security layer.
- Documents, extracted text, vectors, conversations, queries, evaluation cases, and logs are stored locally in SQLite and the configured data directory. Treat that directory as private.
- Keep `.env`, API keys, databases, logs, and uploaded files out of commits. `.gitignore` excludes these local artifacts; review staged files before publishing.
- When optional LLM mode is enabled, the configured provider receives the user question and retrieved passage text. Review that provider’s retention and privacy terms before sending sensitive content.
- Upload validation and local binding reduce risk but do not replace malware scanning, authentication, backups, or deployment hardening.

## Known limitations

- Hashing embeddings provide lexical/sub-word similarity rather than neural semantic understanding.
- Scanned PDFs have no OCR support and may fail with no extractable text.
- SQLite and the in-memory retrieval snapshot are intended for a single-machine, small-team workload, not horizontally scaled concurrent deployments.
- There is no user identity, authorization, tenant isolation, or server-side collection feature. Collection membership and recent searches live only in browser local storage.
- The optional LLM is a separate provider integration; without a key, answers are extractive and may not synthesize facts across multiple passages.
- Analytics reflect requests recorded in the local database; they are not synthetic benchmark or production telemetry.

## Future improvements

Potential follow-on work includes authentication and role-based access, server-side collections, OCR for scanned files, streaming answers, configurable retention and export, and a production deployment option with a shared database and scalable vector index.

## Author and license

Created and maintained by [Xset-Gg](https://github.com/Xset-Gg).

Released under the [MIT License](LICENSE).
