"""API tests for the BookManagementApp endpoints."""

import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app as app_module

BOOKS_URL = "/api/books"


def create_book(client: TestClient, **overrides: str) -> dict:
    payload = {"title": "Dune", "author": "Frank Herbert", **overrides}
    response = client.post(BOOKS_URL, json=payload)
    assert response.status_code == 201
    return response.json()


def test_isolated_database_is_used(client: TestClient, tmp_path: Path) -> None:
    assert app_module.DATABASE_PATH.parent == tmp_path
    assert app_module.DATABASE_PATH.exists()
    assert app_module.DATABASE_PATH.name != "books.db"


def test_home_serves_frontend(client: TestClient) -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]


def test_static_assets_are_served(client: TestClient) -> None:
    response = client.get("/static/app.js")

    assert response.status_code == 200


def test_list_books_empty(client: TestClient) -> None:
    response = client.get(BOOKS_URL)

    assert response.status_code == 200
    assert response.json() == []


def test_add_book_returns_created_record(client: TestClient) -> None:
    response = client.post(
        BOOKS_URL, json={"title": "Dune", "author": "Frank Herbert", "status": "Reading"}
    )

    assert response.status_code == 201
    body = response.json()
    assert isinstance(body["id"], int)
    assert body["title"] == "Dune"
    assert body["author"] == "Frank Herbert"
    assert body["status"] == "Reading"


def test_add_book_defaults_status(client: TestClient) -> None:
    body = create_book(client)

    assert body["status"] == "Want to Read"


def test_add_book_blank_status_falls_back_to_default(client: TestClient) -> None:
    body = create_book(client, status="   ")

    assert body["status"] == "Want to Read"


def test_add_book_strips_whitespace(client: TestClient) -> None:
    body = create_book(client, title="  Dune  ", author="  Frank Herbert ")

    assert body["title"] == "Dune"
    assert body["author"] == "Frank Herbert"


def test_list_books_returns_newest_first(client: TestClient) -> None:
    first = create_book(client, title="First")
    second = create_book(client, title="Second")

    response = client.get(BOOKS_URL)

    assert response.status_code == 200
    assert [book["id"] for book in response.json()] == [second["id"], first["id"]]


def test_added_book_is_persisted_in_temp_database(client: TestClient) -> None:
    created = create_book(client)

    with closing(sqlite3.connect(app_module.DATABASE_PATH)) as connection:
        row = connection.execute(
            "SELECT title FROM books WHERE id = ?", (created["id"],)
        ).fetchone()

    assert row == ("Dune",)


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"title": "Dune"},
        {"author": "Frank Herbert"},
        {"title": "", "author": "Frank Herbert"},
        {"title": "Dune", "author": ""},
        {"title": "x" * 201, "author": "Frank Herbert"},
        {"title": "Dune", "author": "x" * 121},
        {"title": "Dune", "author": "Frank Herbert", "status": "x" * 41},
        {"title": 123, "author": ["not", "a", "string"]},
    ],
    ids=[
        "empty-body",
        "missing-author",
        "missing-title",
        "empty-title",
        "empty-author",
        "title-too-long",
        "author-too-long",
        "status-too-long",
        "wrong-types",
    ],
)
def test_add_book_rejects_invalid_payload(client: TestClient, payload: dict) -> None:
    response = client.post(BOOKS_URL, json=payload)

    assert response.status_code == 422
    assert client.get(BOOKS_URL).json() == []


@pytest.mark.parametrize(
    "payload",
    [
        {"title": "   ", "author": "Frank Herbert"},
        {"title": "Dune", "author": "   "},
    ],
    ids=["whitespace-title", "whitespace-author"],
)
def test_add_book_rejects_whitespace_only_fields(client: TestClient, payload: dict) -> None:
    response = client.post(BOOKS_URL, json=payload)

    assert response.status_code == 422
    assert response.json()["detail"] == "Title and author are required."
    assert client.get(BOOKS_URL).json() == []


def test_add_book_rejects_malformed_json(client: TestClient) -> None:
    response = client.post(
        BOOKS_URL, content="{not json", headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 422


def test_add_book_stores_sql_metacharacters_literally(client: TestClient) -> None:
    title = "x'); DROP TABLE books;--"

    created = create_book(client, title=title)

    assert created["title"] == title
    assert [book["title"] for book in client.get(BOOKS_URL).json()] == [title]


def test_update_book_returns_updated_record(client: TestClient) -> None:
    created = create_book(client)

    response = client.put(
        f"{BOOKS_URL}/{created['id']}",
        json={"title": "Emma", "author": "Jane Austen", "status": "Finished"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "id": created["id"],
        "title": "Emma",
        "author": "Jane Austen",
        "status": "Finished",
    }
    assert client.get(BOOKS_URL).json() == [response.json()]


def test_update_book_only_changes_the_target(client: TestClient) -> None:
    other = create_book(client, title="Other")
    target = create_book(client, title="Target")

    client.put(f"{BOOKS_URL}/{target['id']}", json={"title": "Changed", "author": "Someone"})

    books = {book["id"]: book for book in client.get(BOOKS_URL).json()}
    assert books[other["id"]] == other
    assert books[target["id"]]["title"] == "Changed"


def test_update_book_strips_whitespace_and_defaults_status(client: TestClient) -> None:
    created = create_book(client, status="Reading")

    response = client.put(
        f"{BOOKS_URL}/{created['id']}",
        json={"title": "  Emma ", "author": " Jane Austen  ", "status": "   "},
    )

    assert response.status_code == 200
    assert response.json()["title"] == "Emma"
    assert response.json()["author"] == "Jane Austen"
    assert response.json()["status"] == "Want to Read"


@pytest.mark.parametrize(
    ("payload", "detail"),
    [
        ({}, None),
        ({"title": "Emma"}, None),
        ({"title": "", "author": "Jane Austen"}, None),
        ({"title": "x" * 201, "author": "Jane Austen"}, None),
        ({"title": "Emma", "author": "x" * 121}, None),
        ({"title": "Emma", "author": "Jane Austen", "status": "x" * 41}, None),
        ({"title": "   ", "author": "Jane Austen"}, "Title and author are required."),
        ({"title": "Emma", "author": "   "}, "Title and author are required."),
    ],
    ids=[
        "empty-body",
        "missing-author",
        "empty-title",
        "title-too-long",
        "author-too-long",
        "status-too-long",
        "whitespace-title",
        "whitespace-author",
    ],
)
def test_update_book_rejects_invalid_payload(
    client: TestClient, payload: dict, detail: str | None
) -> None:
    created = create_book(client)

    response = client.put(f"{BOOKS_URL}/{created['id']}", json=payload)

    assert response.status_code == 422
    if detail is not None:
        assert response.json()["detail"] == detail
    assert client.get(BOOKS_URL).json() == [created]


def test_update_missing_book_returns_404(client: TestClient) -> None:
    response = client.put(f"{BOOKS_URL}/9999", json={"title": "Emma", "author": "Jane Austen"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Book not found."
    assert client.get(BOOKS_URL).json() == []


def test_update_with_non_integer_id_returns_422(client: TestClient) -> None:
    response = client.put(f"{BOOKS_URL}/abc", json={"title": "Emma", "author": "Jane Austen"})

    assert response.status_code == 422


def test_update_book_stores_sql_metacharacters_literally(client: TestClient) -> None:
    created = create_book(client)
    title = "x'); DROP TABLE books;--"

    response = client.put(f"{BOOKS_URL}/{created['id']}", json={"title": title, "author": "A"})

    assert response.status_code == 200
    assert [book["title"] for book in client.get(BOOKS_URL).json()] == [title]


def test_delete_book_removes_it(client: TestClient) -> None:
    keep = create_book(client, title="Keep")
    remove = create_book(client, title="Remove")

    response = client.delete(f"{BOOKS_URL}/{remove['id']}")

    assert response.status_code == 204
    assert response.content == b""
    assert [book["id"] for book in client.get(BOOKS_URL).json()] == [keep["id"]]


def test_delete_missing_book_returns_404(client: TestClient) -> None:
    response = client.delete(f"{BOOKS_URL}/9999")

    assert response.status_code == 404
    assert response.json()["detail"] == "Book not found."


def test_delete_twice_returns_404_second_time(client: TestClient) -> None:
    created = create_book(client)
    client.delete(f"{BOOKS_URL}/{created['id']}")

    response = client.delete(f"{BOOKS_URL}/{created['id']}")

    assert response.status_code == 404


def test_delete_with_non_integer_id_returns_422(client: TestClient) -> None:
    response = client.delete(f"{BOOKS_URL}/abc")

    assert response.status_code == 422


def test_unknown_route_returns_404(client: TestClient) -> None:
    assert client.get("/api/unknown").status_code == 404


def test_unsupported_method_returns_405(client: TestClient) -> None:
    assert client.put(BOOKS_URL, json={}).status_code == 405


# --- Sorting (GET /api/books?sort=...&order=...) ---


def seed_sortable_books(client: TestClient) -> None:
    create_book(client, title="banana", author="Zed", status="Reading")
    create_book(client, title="Apple", author="Yan", status="Finished")
    create_book(client, title="cherry", author="Xia", status="Want to Read")


def listed_titles(client: TestClient, query: str = "") -> list[str]:
    response = client.get(f"{BOOKS_URL}{query}")
    assert response.status_code == 200
    return [book["title"] for book in response.json()]


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("?sort=title", ["Apple", "banana", "cherry"]),
        ("?sort=title&order=asc", ["Apple", "banana", "cherry"]),
        ("?sort=title&order=desc", ["cherry", "banana", "Apple"]),
        ("?sort=author", ["cherry", "Apple", "banana"]),
        ("?sort=author&order=desc", ["banana", "Apple", "cherry"]),
        ("?sort=status", ["Apple", "banana", "cherry"]),
        ("?sort=status&order=desc", ["cherry", "banana", "Apple"]),
    ],
)
def test_list_books_sorts_by_requested_field(
    client: TestClient, query: str, expected: list[str]
) -> None:
    seed_sortable_books(client)

    assert listed_titles(client, query) == expected


def test_sort_is_case_insensitive(client: TestClient) -> None:
    create_book(client, title="b lower")
    create_book(client, title="A upper")

    assert listed_titles(client, "?sort=title") == ["A upper", "b lower"]


def test_sort_ties_fall_back_to_newest_first(client: TestClient) -> None:
    create_book(client, title="Same", author="One")
    create_book(client, title="Same", author="Two")

    response = client.get(f"{BOOKS_URL}?sort=title")

    assert [book["author"] for book in response.json()] == ["Two", "One"]


def test_sorted_list_keeps_the_same_fields(client: TestClient) -> None:
    created = create_book(client)

    assert client.get(f"{BOOKS_URL}?sort=title").json() == [created]


def test_without_sort_params_order_is_newest_first(client: TestClient) -> None:
    seed_sortable_books(client)

    assert listed_titles(client) == ["cherry", "Apple", "banana"]
    # order alone does not change the default newest-first listing.
    assert listed_titles(client, "?order=desc") == ["cherry", "Apple", "banana"]


@pytest.mark.parametrize(
    "query",
    [
        "?sort=id",
        "?sort=rating",
        "?sort=",
        "?sort=Title",
        "?sort=title&order=up",
        "?sort=title&order=",
        "?sort=title&order=ASC",
        "?sort=title;DROP TABLE books",
        "?sort=title%20DESC,%20id",
    ],
)
def test_list_books_rejects_invalid_sort_params(client: TestClient, query: str) -> None:
    create_book(client)

    response = client.get(f"{BOOKS_URL}{query}")

    assert response.status_code == 422
    # The books table is untouched by a rejected request.
    assert len(client.get(BOOKS_URL).json()) == 1
