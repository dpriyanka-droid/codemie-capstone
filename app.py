import sqlite3
from contextlib import asynccontextmanager, closing
from pathlib import Path
from typing import Annotated, Literal, get_args

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "books.db"

SortField = Literal["title", "author", "status"]
SortOrder = Literal["asc", "desc"]

# Whitelist of ORDER BY clauses. User input only selects a key; it is never put into SQL.
# Text columns sort case-insensitively (SQLite's NOCASE folds ASCII letters only), with the
# newest book first as a stable tie-breaker.
ORDER_BY_CLAUSES: dict[tuple[SortField, SortOrder], str] = {
    (field, order): f"{field} COLLATE NOCASE {order.upper()}, id DESC"
    for field in get_args(SortField)
    for order in get_args(SortOrder)
}
DEFAULT_ORDER_BY = "id DESC"


def initialize_database() -> None:
    with closing(sqlite3.connect(DATABASE_PATH)) as connection, connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS books (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                author TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Want to Read'
            )
            """
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(title="BookManagementApp", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")


class BookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    author: str = Field(min_length=1, max_length=120)
    status: str = Field(default="Want to Read", max_length=40)


def clean_book(book: BookCreate) -> tuple[str, str, str]:
    """Return the trimmed (title, author, status), rejecting blank required fields."""
    title = book.title.strip()
    author = book.author.strip()
    if not title or not author:
        raise HTTPException(status_code=422, detail="Title and author are required.")
    return title, author, book.status.strip() or "Want to Read"


@app.get("/")
def home() -> FileResponse:
    return FileResponse(BASE_DIR / "static" / "index.html")


@app.get("/api/books")
def list_books(
    sort: Annotated[SortField | None, Query(description="Column to sort by.")] = None,
    order: Annotated[SortOrder, Query(description="Direction; used only with sort.")] = "asc",
) -> list[dict[str, int | str]]:
    """List books newest first, or sorted by `sort` when it is given."""
    order_by = DEFAULT_ORDER_BY if sort is None else ORDER_BY_CLAUSES[(sort, order)]
    with closing(sqlite3.connect(DATABASE_PATH)) as connection, connection:
        connection.row_factory = sqlite3.Row
        # order_by comes from the fixed whitelist above, never from request input.
        rows = connection.execute(
            f"SELECT id, title, author, status FROM books ORDER BY {order_by}"  # noqa: S608
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/books", status_code=201)
def add_book(book: BookCreate) -> dict[str, int | str]:
    title, author, status = clean_book(book)

    with closing(sqlite3.connect(DATABASE_PATH)) as connection, connection:
        connection.row_factory = sqlite3.Row
        cursor = connection.execute(
            "INSERT INTO books (title, author, status) VALUES (?, ?, ?)",
            (title, author, status),
        )
        row = connection.execute(
            "SELECT id, title, author, status FROM books WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
    return dict(row)


@app.put("/api/books/{book_id}")
def update_book(book_id: int, book: BookCreate) -> dict[str, int | str]:
    title, author, status = clean_book(book)

    with closing(sqlite3.connect(DATABASE_PATH)) as connection, connection:
        connection.row_factory = sqlite3.Row
        cursor = connection.execute(
            "UPDATE books SET title = ?, author = ?, status = ? WHERE id = ?",
            (title, author, status, book_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Book not found.")
        row = connection.execute(
            "SELECT id, title, author, status FROM books WHERE id = ?", (book_id,)
        ).fetchone()
    return dict(row)


@app.delete("/api/books/{book_id}", status_code=204)
def delete_book(book_id: int) -> Response:
    with closing(sqlite3.connect(DATABASE_PATH)) as connection, connection:
        cursor = connection.execute("DELETE FROM books WHERE id = ?", (book_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Book not found.")
    return Response(status_code=204)
