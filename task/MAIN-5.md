# MAIN-5 — Add automated API tests and CI quality gate for BookManagementApp

## Links
- **Jira:** https://priyankapri425.atlassian.net/browse/MAIN-5
- **Confluence (Architecture / HLD+LLD):** https://priyankapri425.atlassian.net/wiki/spaces/Main/pages/1146884/MAIN-5+Add+automated+API+tests+and+CI+quality+gate+for+BookManagementApp+Architecture+HLD+LLD
- **HLD link:** https://priyankapri425.atlassian.net/wiki/spaces/Main/pages/1146884/MAIN-5+Add+automated+API+tests+and+CI+quality+gate+for+BookManagementApp+Architecture+HLD+LLD
- **LLD link:** https://priyankapri425.atlassian.net/wiki/spaces/Main/pages/1146884/MAIN-5+Add+automated+API+tests+and+CI+quality+gate+for+BookManagementApp+Architecture+HLD+LLD
- **PR link:** https://github.com/dpriyanka-droid/codemie-capstone/pull/5

## Repo / Branches
- **Repository:** https://github.com/dpriyanka-droid/codemie-capstone
- **Source branch:** `MAIN-5`
- **Base branch:** `main` (the repo’s default branch; `Main` was not a valid base and returned a 422)

## Context
- Confluence architecture page created in space **Main** (Page ID: `1146884`).
- PR #5 currently has only a minimal README whitespace change; implementation specifics are marked **TBD** until code is added to the PR.

## Notes / Updates
- Verified against code: `tests/test_api.py` (pytest + TestClient) covers list/add/edit/delete; `tests/conftest.py` gives each test a temp SQLite file; `.github/workflows/ci.yml` runs Ruff, pytest and Playwright on PRs/pushes to `main` (Python 3.12, `requirements-dev.txt`).
- Confluence update remains open (cannot be done from the repo).

## Checklist
- [x] Add pytest-based API tests for core CRUD endpoints
- [x] Decide/implement DB isolation strategy for tests (e.g., temp SQLite db) (**TBD**)
- [x] Add CI quality gate (GitHub Actions) to run tests on PR/push (**TBD**)
- [x] Confirm workflow filename, Python versions, and test dependencies (**TBD**)
- [ ] Update Confluence page with final implementation details once PR includes code
