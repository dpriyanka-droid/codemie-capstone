# Low-Level Design

## Backend

`app.py` defines the FastAPI application and its SQLite-backed operations.

- Database initialization creates a `books` table if it does not exist.
- Each book has an auto-incrementing `id`, a required `title`, a required `author`, and a `status` that defaults to `Want to Read`.
- `GET /` serves the frontend page.
- `GET /api/books` returns books ordered by newest ID first. Optional query parameters `sort` (`title`, `author`, `status`) and `order` (`asc` default, `desc`) are validated as `Literal` types, so unknown values return `422`. The `ORDER BY` clause is looked up in a fixed whitelist (`ORDER_BY_CLAUSES`) keyed by the validated pair; request input is never interpolated into SQL. Text columns sort with `COLLATE NOCASE` and `id DESC` as tie-breaker; `order` is ignored without `sort`.
- `POST /api/books` validates and inserts a book, then returns the created record.
- `PUT /api/books/{book_id}` replaces a book's `title`, `author`, and `status` using the same body and validation as `POST` (shared `clean_book` helper), returns the updated record, or returns `404` if the book does not exist.
- `DELETE /api/books/{book_id}` removes a book or returns `404` if it does not exist.
- SQL statements use parameters for book values and IDs.

## Frontend

- `static/index.html` contains the add-book form and book list.
- `static/style.css` styles the page and adapts the form for narrow screens.
- `static/app.js` loads the list, submits new books, edits books, and removes books through the API. Each card has an Edit button that loads the book into the form (heading becomes "Edit book", submit becomes "Save changes", and a Cancel button appears); saving sends `PUT`, and the form returns to add mode afterwards.
- The list displays each book's title, author, and reading status. A "Sort by" select above the list (Newest first, or title/author/status in either direction) reloads the list with the matching `sort` and `order` query; the choice is kept while books are added, edited, or removed.
- API failures are displayed in the page's status message.
- Validation errors (`422`) from adding or saving a book show the server's specific message; a `404` on remove or save refreshes the list and reports that the book was already removed.

## Testing and CI

- Linting and formatting: Ruff, configured in `pyproject.toml`.
- API tests: `tests/test_api.py` uses pytest and FastAPI `TestClient`. The fixture in `tests/conftest.py` points `app.DATABASE_PATH` at a temporary SQLite file for each test.
- End-to-end tests: `tests/e2e/` holds Playwright API and UI specs (`*.api.spec.ts`, `*.ui.spec.ts`). `playwright.config.ts` starts `tests/e2e/serve_e2e.py` on a dedicated port with a temporary database, runs serially, and defaults to Chromium (`E2E_ALL_BROWSERS=1` adds Firefox and WebKit).
- CI: `.github/workflows/ci.yml` runs on pull requests to `main` and pushes to `main`, with read-only permissions. The `lint-and-test` job runs Ruff and pytest; the `e2e` job runs the Playwright suite and uploads its report.

## Data storage

SQLite database file: `books.db` beside `app.py`.

| Column | Type | Details |
|---|---|---|
| `id` | INTEGER | Primary key, auto-incrementing |
| `title` | TEXT | Required |
| `author` | TEXT | Required |
| `status` | TEXT | Required; defaults to `Want to Read` |
