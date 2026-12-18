const form = document.querySelector("#book-form");
const bookList = document.querySelector("#book-list");
const bookCount = document.querySelector("#book-count");
const message = document.querySelector("#message");
const formHeading = document.querySelector("#add-heading");
const submitButton = document.querySelector("#submit-button");
const cancelButton = document.querySelector("#cancel-button");
const sortSelect = document.querySelector("#sort");

let editingId = null;
let extraStatusOption = null;

/** Turn the sort control ("title:desc" or "" for the default) into a query string. */
function sortQuery() {
  if (!sortSelect.value) {
    return "";
  }
  const [sort, order] = sortSelect.value.split(":");
  return `?${new URLSearchParams({ sort, order })}`;
}

let latestLoadId = 0;

async function loadBooks() {
  const loadId = ++latestLoadId;

  try {
    const response = await fetch(`/api/books${sortQuery()}`);
    if (!response.ok) {
      throw new Error("Could not load books.");
    }

    const books = await response.json();
    if (loadId !== latestLoadId) {
      // A newer load was started while this one was in flight; let it update the page.
      return;
    }

    const cards = document.createDocumentFragment();

    if (books.length === 0) {
      const emptyState = document.createElement("p");
      emptyState.className = "empty-state";
      emptyState.textContent = "No books yet. Add one above to get started.";
      cards.append(emptyState);
    }

    for (const book of books) {
      const card = document.createElement("article");
      card.className = "book-card";

      const details = document.createElement("div");
      details.className = "book-meta";

      const title = document.createElement("h3");
      title.textContent = book.title;
      const author = document.createElement("p");
      author.textContent = `by ${book.author}`;
      const status = document.createElement("span");
      status.className = "book-status";
      status.textContent = book.status;
      details.append(title, author, status);

      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-button";
      deleteButton.type = "button";
      deleteButton.textContent = "Remove";
      deleteButton.addEventListener("click", () => removeBook(book.id));

      const editButton = document.createElement("button");
      editButton.className = "edit-button";
      editButton.type = "button";
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => startEdit(book));

      const actions = document.createElement("div");
      actions.className = "book-actions";
      actions.append(editButton, deleteButton);

      card.append(details, actions);
      cards.append(card);
    }

    bookCount.textContent = `${books.length} ${books.length === 1 ? "book" : "books"}`;
    bookList.replaceChildren(cards);
  } catch (error) {
    if (loadId === latestLoadId) {
      message.textContent = error.message;
    }
  }
}

async function validationMessage(response, fallback) {
  if (response.status !== 422) {
    return fallback;
  }

  try {
    const { detail } = await response.json();
    if (typeof detail === "string") {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const { loc, msg } = detail[0];
      const field = loc?.at(-1);
      const label = typeof field === "string" ? `${field[0].toUpperCase()}${field.slice(1)}` : "Book";
      return `${label}: ${msg}`;
    }
  } catch {
    // The body was not JSON; fall back to the generic message.
  }
  return fallback;
}

function resetForm() {
  editingId = null;
  extraStatusOption?.remove();
  extraStatusOption = null;
  form.reset();
  formHeading.textContent = "Add a book";
  submitButton.textContent = "Add book";
  cancelButton.hidden = true;
}

function startEdit(book) {
  resetForm();
  message.textContent = "";
  editingId = book.id;
  form.elements.title.value = book.title;
  form.elements.author.value = book.author;
  form.elements.status.value = book.status;
  if (form.elements.status.value !== book.status) {
    // Keep a status that is not one of the standard choices instead of silently replacing it.
    extraStatusOption = new Option(book.status, book.status);
    form.elements.status.append(extraStatusOption);
    form.elements.status.value = book.status;
  }
  formHeading.textContent = "Edit book";
  submitButton.textContent = "Save changes";
  cancelButton.hidden = false;
  form.elements.title.focus();
}

cancelButton.addEventListener("click", () => {
  resetForm();
  message.textContent = "";
});

async function removeBook(bookId) {
  message.textContent = "";
  try {
    const response = await fetch(`/api/books/${bookId}`, { method: "DELETE" });
    if (response.status === 404) {
      // The book is already gone (for example removed in another tab): refresh the stale list.
      if (bookId === editingId) {
        resetForm();
      }
      await loadBooks();
      message.textContent = "This book was already removed.";
      return;
    }
    if (!response.ok) {
      throw new Error("Could not remove this book.");
    }
    if (bookId === editingId) {
      resetForm();
    }
    await loadBooks();
  } catch (error) {
    message.textContent = error.message;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";

  const book = {
    title: form.elements.title.value,
    author: form.elements.author.value,
    status: form.elements.status.value,
  };

  const editing = editingId !== null;

  try {
    const response = await fetch(editing ? `/api/books/${editingId}` : "/api/books", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(book),
    });

    if (editing && response.status === 404) {
      // The book was removed elsewhere while it was being edited: refresh the stale list.
      resetForm();
      await loadBooks();
      message.textContent = "This book was already removed.";
      return;
    }
    if (!response.ok) {
      const fallback = editing ? "Could not save this book." : "Could not add this book.";
      throw new Error(await validationMessage(response, fallback));
    }

    resetForm();
    await loadBooks();
  } catch (error) {
    message.textContent = error.message;
  }
});

sortSelect.addEventListener("change", () => {
  message.textContent = "";
  loadBooks();
});

loadBooks();
