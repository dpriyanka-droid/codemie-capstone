import { test, expect } from '../fixtures';
import { DEFAULT_STATUS, DUNE, EMMA, LIMITS } from '../support/data';

/**
 * Black-box API checks against the running server over real HTTP.
 * They complement (not replace) the in-process pytest suite in tests/test_api.py, so the focus
 * is on contract shape, boundary values that pytest does not cover, and full round trips.
 */
test.describe('Books API', { tag: '@api' }, () => {
  test.describe('GET /api/books', () => {
    test('returns an empty JSON array when there are no books', { tag: '@smoke' }, async ({ booksApi }) => {
      const response = await booksApi.listRaw();

      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/json');
      expect(await response.json()).toEqual([]);
    });

    test('returns books newest first with the documented fields', async ({ booksApi }) => {
      const first = await booksApi.create({ title: 'First', author: 'A' });
      const second = await booksApi.create({ title: 'Second', author: 'B', status: 'Finished' });

      const books = await booksApi.list();

      expect(books).toEqual([second, first]);
      expect(Object.keys(books[0]).sort()).toEqual(['author', 'id', 'status', 'title']);
    });
  });

  test.describe('GET /api/books sorting', () => {
    test.beforeEach(async ({ booksApi }) => {
      await booksApi.create({ title: 'banana', author: 'Zed', status: 'Reading' });
      await booksApi.create({ title: 'Apple', author: 'Yan', status: 'Finished' });
      await booksApi.create({ title: 'cherry', author: 'Xia', status: 'Want to Read' });
    });

    const cases: [string, string[]][] = [
      ['?sort=title', ['Apple', 'banana', 'cherry']],
      ['?sort=title&order=desc', ['cherry', 'banana', 'Apple']],
      ['?sort=author', ['cherry', 'Apple', 'banana']],
      ['?sort=author&order=desc', ['banana', 'Apple', 'cherry']],
      ['?sort=status', ['Apple', 'banana', 'cherry']],
      ['?sort=status&order=desc', ['cherry', 'banana', 'Apple']],
    ];
    for (const [query, titles] of cases) {
      test(`orders books for ${query}`, async ({ booksApi }) => {
        const response = await booksApi.listRaw(query);

        expect(response.status()).toBe(200);
        const books = await response.json();
        expect(books.map((book: { title: string }) => book.title)).toEqual(titles);
      });
    }

    for (const query of ['?sort=id', '?sort=rating', '?sort=title&order=up', '?sort=title%20DESC,%20id']) {
      test(`rejects ${query} with 422 and leaves data intact`, async ({ booksApi }) => {
        const response = await booksApi.listRaw(query);

        expect(response.status()).toBe(422);
        expect(await booksApi.list()).toHaveLength(3);
      });
    }
  });

  test.describe('GET /api/books sorting edge cases', () => {
    test('returns an empty array for every sort option when there are no books', async ({ booksApi }) => {
      for (const query of ['?sort=title', '?sort=author&order=desc', '?sort=status&order=asc']) {
        const response = await booksApi.listRaw(query);

        expect(response.status(), query).toBe(200);
        expect(await response.json(), query).toEqual([]);
      }
    });

    test('sorts text case-insensitively on title, author and status', async ({ booksApi }) => {
      await booksApi.create({ title: 'b lower', author: 'b lower', status: 'b lower' });
      await booksApi.create({ title: 'A UPPER', author: 'A UPPER', status: 'A UPPER' });
      await booksApi.create({ title: 'c lower', author: 'C UPPER', status: 'C UPPER' });

      for (const field of ['title', 'author', 'status'] as const) {
        const asc = await (await booksApi.listRaw(`?sort=${field}`)).json();
        expect(asc.map((book: { title: string }) => book.title), field).toEqual(['A UPPER', 'b lower', 'c lower']);

        const desc = await (await booksApi.listRaw(`?sort=${field}&order=desc`)).json();
        expect(desc.map((book: { title: string }) => book.title), field).toEqual(['c lower', 'b lower', 'A UPPER']);
      }
    });

    test('treats titles that differ only by case as ties and puts the newest first', async ({ booksApi }) => {
      const older = await booksApi.create({ title: 'dune', author: 'Older' });
      const newer = await booksApi.create({ title: 'DUNE', author: 'Newer' });

      for (const query of ['?sort=title', '?sort=title&order=desc']) {
        expect(await (await booksApi.listRaw(query)).json(), query).toEqual([newer, older]);
      }
    });

    test('breaks ties on author and status by newest first in both directions', async ({ booksApi }) => {
      const first = await booksApi.create({ title: 'One', author: 'Same', status: 'Reading' });
      const second = await booksApi.create({ title: 'Two', author: 'Same', status: 'Reading' });
      const third = await booksApi.create({ title: 'Three', author: 'Same', status: 'Reading' });

      for (const query of ['?sort=author', '?sort=author&order=desc', '?sort=status', '?sort=status&order=desc']) {
        expect(await (await booksApi.listRaw(query)).json(), query).toEqual([third, second, first]);
      }
    });

    test('returns the same books and fields as the default listing, only reordered', async ({ booksApi }) => {
      await booksApi.create({ title: 'banana', author: 'Zed', status: 'Reading' });
      await booksApi.create({ title: 'Apple', author: 'Yan', status: 'Finished' });
      const defaultList = await booksApi.list();

      const sorted = await (await booksApi.listRaw('?sort=title')).json();

      expect(sorted).toHaveLength(defaultList.length);
      expect(sorted).toEqual(expect.arrayContaining(defaultList));
      expect(Object.keys(sorted[0]).sort()).toEqual(['author', 'id', 'status', 'title']);
    });

    test('ignores order when sort is absent and keeps newest first', async ({ booksApi }) => {
      const first = await booksApi.create({ title: 'Zeta', author: 'A' });
      const second = await booksApi.create({ title: 'Alpha', author: 'B' });

      for (const query of ['?order=asc', '?order=desc']) {
        const response = await booksApi.listRaw(query);

        expect(response.status(), query).toBe(200);
        expect(await response.json(), query).toEqual([second, first]);
      }
    });

    test('still validates order when sort is absent (422)', async ({ booksApi }) => {
      await booksApi.create(DUNE);

      for (const query of ['?order=up', '?order=', '?order=DESC']) {
        expect((await booksApi.listRaw(query)).status(), query).toBe(422);
      }
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('rejects blank and wrongly cased sort and order values with 422', async ({ booksApi }) => {
      await booksApi.create(DUNE);

      for (const query of ['?sort=', '?sort=Title', '?sort=AUTHOR', '?sort=title&order=ASC', '?sort=title&order=']) {
        expect((await booksApi.listRaw(query)).status(), query).toBe(422);
      }
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('reports which query parameter is invalid in the 422 body', async ({ booksApi }) => {
      const badSort = await (await booksApi.listRaw('?sort=id')).json();
      expect(badSort.detail[0].loc).toEqual(['query', 'sort']);

      const badOrder = await (await booksApi.listRaw('?sort=title&order=up')).json();
      expect(badOrder.detail[0].loc).toEqual(['query', 'order']);
    });

    test('reflects edits and deletions in the sorted order', async ({ booksApi }) => {
      const banana = await booksApi.create({ title: 'banana', author: 'A' });
      const apple = await booksApi.create({ title: 'Apple', author: 'B' });
      const cherry = await booksApi.create({ title: 'cherry', author: 'C' });

      const renamed = await booksApi.update(cherry.id, { title: 'aardvark', author: 'C' });
      const afterEdit = await (await booksApi.listRaw('?sort=title')).json();
      expect(afterEdit).toEqual([renamed, apple, banana]);

      await booksApi.remove(apple.id);
      const afterDelete = await (await booksApi.listRaw('?sort=title&order=desc')).json();
      expect(afterDelete).toEqual([banana, renamed]);
    });

    test('documents sort and order with their allowed values in the OpenAPI schema', async ({ request }) => {
      const schema = await (await request.get('/openapi.json')).json();
      const params: { name: string; schema: { enum?: string[]; anyOf?: { enum?: string[] }[] } }[] =
        schema.paths['/api/books'].get.parameters;
      const byName = Object.fromEntries(params.map((param) => [param.name, param]));

      const sortValues =
        byName.sort.schema.enum ?? byName.sort.schema.anyOf?.find((option) => option.enum)?.enum;
      expect([...(sortValues ?? [])].sort()).toEqual(['author', 'status', 'title']);
      expect([...(byName.order.schema.enum ?? [])].sort()).toEqual(['asc', 'desc']);
    });
  });

  test.describe('POST /api/books', () => {
    test('creates a book (201) with a generated integer id', { tag: '@smoke' }, async ({ booksApi }) => {
      const response = await booksApi.createRaw(DUNE);

      expect(response.status()).toBe(201);
      const body = await response.json();
      expect(Number.isInteger(body.id)).toBe(true);
      expect(body).toMatchObject(DUNE);
    });

    test('defaults the status when omitted', async ({ booksApi }) => {
      const book = await booksApi.create({ title: 'Dune', author: 'Frank Herbert' });

      expect(book.status).toBe(DEFAULT_STATUS);
    });

    test('trims title, author and status', async ({ booksApi }) => {
      const book = await booksApi.create({ title: ' Dune ', author: ' Herbert ', status: ' Reading ' });

      expect(book).toMatchObject({ title: 'Dune', author: 'Herbert', status: 'Reading' });
    });

    test('falls back to the default status when status is blank', async ({ booksApi }) => {
      const book = await booksApi.create({ title: 'Dune', author: 'Frank Herbert', status: '   ' });

      expect(book.status).toBe(DEFAULT_STATUS);
    });

    test('accepts values exactly at the maximum lengths', async ({ booksApi }) => {
      const book = await booksApi.create({
        title: 'T'.repeat(LIMITS.title),
        author: 'A'.repeat(LIMITS.author),
        status: 'S'.repeat(LIMITS.status),
      });

      expect(book.title).toHaveLength(LIMITS.title);
      expect(book.author).toHaveLength(LIMITS.author);
      expect(book.status).toHaveLength(LIMITS.status);
    });

    test('round-trips unicode text', async ({ booksApi }) => {
      const created = await booksApi.create({ title: 'Les Misérables 悲惨世界', author: 'Çelik' });

      expect((await booksApi.list())[0]).toEqual(created);
    });

    test('allows duplicate books and gives each a distinct id', async ({ booksApi }) => {
      const a = await booksApi.create(DUNE);
      const b = await booksApi.create(DUNE);

      expect(a.id).not.toBe(b.id);
      expect(await booksApi.list()).toHaveLength(2);
    });

    const invalidPayloads: Array<[string, unknown]> = [
      ['empty object', {}],
      ['missing author', { title: 'Dune' }],
      ['missing title', { author: 'Frank Herbert' }],
      ['empty title', { title: '', author: 'Frank Herbert' }],
      ['title one over limit', { title: 'T'.repeat(LIMITS.title + 1), author: 'A' }],
      ['author one over limit', { title: 'T', author: 'A'.repeat(LIMITS.author + 1) }],
      ['status one over limit', { title: 'T', author: 'A', status: 'S'.repeat(LIMITS.status + 1) }],
      ['non-string title', { title: 123, author: 'A' }],
      ['null author', { title: 'T', author: null }],
    ];
    for (const [name, payload] of invalidPayloads) {
      test(`rejects invalid payload: ${name} (422)`, async ({ booksApi }) => {
        const response = await booksApi.createRaw(payload);

        expect(response.status()).toBe(422);
        expect(await booksApi.list()).toEqual([]);
      });
    }

    test('rejects whitespace-only title with a clear message', async ({ booksApi }) => {
      const response = await booksApi.createRaw({ title: '   ', author: 'Frank Herbert' });

      expect(response.status()).toBe(422);
      expect((await response.json()).detail).toBe('Title and author are required.');
    });

    test('rejects a non-JSON body (422)', async ({ request }) => {
      const response = await request.post('/api/books', {
        headers: { 'Content-Type': 'application/json' },
        data: '{not json',
      });

      expect(response.status()).toBe(422);
    });

    test('stores SQL metacharacters literally', async ({ booksApi }) => {
      const title = "x'); DROP TABLE books;--";

      await booksApi.create({ title, author: 'Mallory' });

      expect((await booksApi.list()).map((book) => book.title)).toEqual([title]);
    });
  });

  test.describe('DELETE /api/books/{id}', () => {
    test('deletes a book (204, empty body) and it disappears from the list', { tag: '@smoke' }, async ({ booksApi }) => {
      const keep = await booksApi.create(DUNE);
      const remove = await booksApi.create(EMMA);

      const response = await booksApi.removeRaw(remove.id);

      expect(response.status()).toBe(204);
      expect(await response.text()).toBe('');
      expect(await booksApi.list()).toEqual([keep]);
    });

    test('returns 404 for an unknown id', async ({ booksApi }) => {
      const response = await booksApi.removeRaw(999_999);

      expect(response.status()).toBe(404);
      expect((await response.json()).detail).toBe('Book not found.');
    });

    test('returns 404 when deleting the same book twice', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);
      await booksApi.remove(book.id);

      expect((await booksApi.removeRaw(book.id)).status()).toBe(404);
    });

    test('returns 422 for a non-integer id', async ({ booksApi }) => {
      expect((await booksApi.removeRaw('abc')).status()).toBe(422);
    });

    test('does not reuse the id of a deleted book', async ({ booksApi }) => {
      const first = await booksApi.create(DUNE);
      await booksApi.remove(first.id);

      const second = await booksApi.create(DUNE);

      expect(second.id).toBeGreaterThan(first.id);
    });
  });

  test.describe('PUT /api/books/{id}', () => {
    test('updates a book and returns it (200)', { tag: '@smoke' }, async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);

      const response = await booksApi.updateRaw(book.id, { ...EMMA, title: ' Emma ' });

      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ id: book.id, ...EMMA });
      expect(await booksApi.list()).toEqual([{ id: book.id, ...EMMA }]);
    });

    test('returns 422 for invalid input and leaves the book unchanged', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);
      const tooLong = { title: 'T', author: 'A'.repeat(LIMITS.author + 1) };

      expect((await booksApi.updateRaw(book.id, { title: '', author: 'A' })).status()).toBe(422);
      expect((await booksApi.updateRaw(book.id, { title: '   ', author: 'A' })).status()).toBe(422);
      expect((await booksApi.updateRaw(book.id, tooLong)).status()).toBe(422);

      expect(await booksApi.list()).toEqual([book]);
    });

    test('returns 404 for an unknown id and 422 for a non-integer id', async ({ booksApi }) => {
      const missing = await booksApi.updateRaw(999_999, EMMA);
      expect(missing.status()).toBe(404);
      expect((await missing.json()).detail).toBe('Book not found.');

      expect((await booksApi.updateRaw('abc', EMMA)).status()).toBe(422);
    });

    test('trims title, author and status', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);

      const updated = await booksApi.update(book.id, {
        title: ' Emma ',
        author: ' Austen ',
        status: ' Finished ',
      });

      expect(updated).toEqual({ id: book.id, title: 'Emma', author: 'Austen', status: 'Finished' });
      expect(await booksApi.list()).toEqual([updated]);
    });

    test('resets the status to the default when it is blank or omitted', async ({ booksApi }) => {
      const book = await booksApi.create(EMMA);

      const blank = await booksApi.update(book.id, { ...EMMA, status: '   ' });
      expect(blank.status).toBe(DEFAULT_STATUS);

      await booksApi.update(book.id, EMMA);
      const omitted = await booksApi.update(book.id, { title: 'Emma', author: 'Jane Austen' });
      expect(omitted.status).toBe(DEFAULT_STATUS);
    });

    test('accepts values exactly at the maximum lengths', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);
      const payload = {
        title: 'T'.repeat(LIMITS.title),
        author: 'A'.repeat(LIMITS.author),
        status: 'S'.repeat(LIMITS.status),
      };

      expect(await booksApi.update(book.id, payload)).toEqual({ id: book.id, ...payload });
    });

    test('stores a non-standard status as given', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);

      const updated = await booksApi.update(book.id, { ...DUNE, status: 'Abandoned' });

      expect(updated.status).toBe('Abandoned');
      expect(await booksApi.list()).toEqual([updated]);
    });

    test('round-trips unicode text', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);

      const updated = await booksApi.update(book.id, { title: 'Les Misérables 悲惨世界', author: 'Çelik' });

      expect((await booksApi.list())[0]).toEqual(updated);
    });

    test('changes only the targeted book and keeps ids and order', async ({ booksApi }) => {
      const first = await booksApi.create({ title: 'First', author: 'A' });
      const middle = await booksApi.create({ title: 'Middle', author: 'B' });
      const last = await booksApi.create({ title: 'Last', author: 'C', status: 'Finished' });

      const updated = await booksApi.update(middle.id, { title: 'Changed', author: 'Z', status: 'Reading' });

      expect(updated.id).toBe(middle.id);
      expect(await booksApi.list()).toEqual([last, updated, first]);
    });

    test('is idempotent when the same payload is sent twice', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);

      const once = await booksApi.update(book.id, EMMA);
      const twice = await booksApi.update(book.id, EMMA);

      expect(twice).toEqual(once);
      expect(await booksApi.list()).toEqual([once]);
    });

    test('rejects a whitespace-only author with a clear message and leaves the book unchanged', async ({
      booksApi,
    }) => {
      const book = await booksApi.create(DUNE);

      const response = await booksApi.updateRaw(book.id, { title: 'Emma', author: '   ' });

      expect(response.status()).toBe(422);
      expect((await response.json()).detail).toBe('Title and author are required.');
      expect(await booksApi.list()).toEqual([book]);
    });

    const invalidUpdates: Array<[string, unknown]> = [
      ['empty object', {}],
      ['missing title', { author: 'Jane Austen' }],
      ['missing author', { title: 'Emma' }],
      ['title one over limit', { title: 'T'.repeat(LIMITS.title + 1), author: 'A' }],
      ['status one over limit', { title: 'T', author: 'A', status: 'S'.repeat(LIMITS.status + 1) }],
      ['non-string title', { title: 123, author: 'A' }],
      ['null author', { title: 'T', author: null }],
    ];
    for (const [name, payload] of invalidUpdates) {
      test(`rejects invalid payload: ${name} (422) and leaves the book unchanged`, async ({ booksApi }) => {
        const book = await booksApi.create(DUNE);

        const response = await booksApi.updateRaw(book.id, payload);

        expect(response.status()).toBe(422);
        expect(await booksApi.list()).toEqual([book]);
      });
    }

    test('rejects a non-JSON body (422)', async ({ request, booksApi }) => {
      const book = await booksApi.create(DUNE);

      const response = await request.put(`/api/books/${book.id}`, {
        headers: { 'Content-Type': 'application/json' },
        data: '{not json',
      });

      expect(response.status()).toBe(422);
      expect(await booksApi.list()).toEqual([book]);
    });

    test('returns 404 for a deleted book and does not recreate it', async ({ booksApi }) => {
      const book = await booksApi.create(DUNE);
      await booksApi.remove(book.id);

      const response = await booksApi.updateRaw(book.id, EMMA);

      expect(response.status()).toBe(404);
      expect((await response.json()).detail).toBe('Book not found.');
      expect(await booksApi.list()).toEqual([]);
    });

    test('returns 404 for id 0 and 422 for a fractional id', async ({ booksApi }) => {
      expect((await booksApi.updateRaw(0, EMMA)).status()).toBe(404);
      expect((await booksApi.updateRaw('1.5', EMMA)).status()).toBe(422);
      expect(await booksApi.list()).toEqual([]);
    });

    test('validates the body before looking up the id (422, not 404)', async ({ booksApi }) => {
      const response = await booksApi.updateRaw(999_999, { title: '   ', author: 'A' });

      expect(response.status()).toBe(422);
    });
  });

  test.describe('service contract', () => {
    test('serves the frontend page and static assets', async ({ request }) => {
      const home = await request.get('/');
      expect(home.status()).toBe(200);
      expect(home.headers()['content-type']).toContain('text/html');
      expect(await home.text()).toContain('BookManagementApp');

      expect((await request.get('/static/app.js')).status()).toBe(200);
      expect((await request.get('/static/style.css')).status()).toBe(200);
    });

    test('rejects unsupported methods and unknown routes', async ({ request }) => {
      expect((await request.put('/api/books', { data: {} })).status()).toBe(405);
      expect((await request.get('/api/unknown')).status()).toBe(404);
    });

    test('publishes an OpenAPI schema describing the book model', async ({ request }) => {
      const response = await request.get('/openapi.json');

      expect(response.status()).toBe(200);
      const schema = await response.json();
      expect(Object.keys(schema.paths)).toEqual(
        expect.arrayContaining(['/api/books', '/api/books/{book_id}']),
      );
      expect([...schema.components.schemas.BookCreate.required].sort()).toEqual(['author', 'title']);
    });
  });
});
