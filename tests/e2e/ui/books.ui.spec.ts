import { test, expect } from '../fixtures';
import { DEFAULT_STATUS, DUNE, EMMA, LIMITS, NEUROMANCER, READING_STATUSES } from '../support/data';

test.describe('Book list UI', { tag: '@ui' }, () => {
  test.describe('page load', () => {
    test('shows header, form and empty state with no books', { tag: '@smoke' }, async ({ booksPage }) => {
      await booksPage.goto();

      await expect(booksPage.page).toHaveTitle('BookManagementApp');
      await expect(booksPage.page.getByRole('heading', { level: 2, name: 'Add a book' })).toBeVisible();
      await expect(booksPage.page.getByRole('heading', { level: 2, name: 'My books' })).toBeVisible();
      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.count).toHaveText('0 books');
      await expect(booksPage.cards).toHaveCount(0);
    });

    test('form defaults and constraints', async ({ booksPage }) => {
      await booksPage.goto();

      await expect(booksPage.titleInput).toBeEmpty();
      await expect(booksPage.authorInput).toBeEmpty();
      await expect(booksPage.statusSelect).toHaveValue(DEFAULT_STATUS);
      await expect(booksPage.titleInput).toHaveAttribute('maxlength', String(LIMITS.title));
      await expect(booksPage.authorInput).toHaveAttribute('maxlength', String(LIMITS.author));
      await expect(booksPage.titleInput).toHaveAttribute('required', '');
      await expect(booksPage.authorInput).toHaveAttribute('required', '');
      await expect(booksPage.statusSelect.locator('option')).toHaveText([...READING_STATUSES]);
    });

    test('offers a sort control that defaults to newest first', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();

      await expect(booksPage.sortSelect).toHaveValue('');
      await expect(booksPage.sortSelect.locator('option')).toHaveText([
        'Newest first',
        'Title (A-Z)',
        'Title (Z-A)',
        'Author (A-Z)',
        'Author (Z-A)',
        'Status (A-Z)',
        'Status (Z-A)',
      ]);
      await expect(booksPage.page.getByText('Sorting is not here yet.')).toHaveCount(0);
      await expect(booksPage.page.getByRole('button')).toHaveText(['Add book', 'Edit', 'Remove']);
      await expect(booksPage.cancelButton).toBeHidden();
    });

    test('lists books that already exist, newest first', async ({ booksPage, booksApi }) => {
      await booksApi.create({ title: 'First', author: 'A' });
      await booksApi.create({ title: 'Second', author: 'B' });
      await booksApi.create({ title: 'Third', author: 'C' });

      await booksPage.goto();

      await expect(booksPage.cards).toHaveCount(3);
      expect(await booksPage.cardTitles()).toEqual(['Third', 'Second', 'First']);
      await expect(booksPage.count).toHaveText('3 books');
      await expect(booksPage.emptyState).toBeHidden();
    });
  });

  test.describe('add a book', () => {
    test('adds a book and resets the form', { tag: '@smoke' }, async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.addBook(DUNE);

      await booksPage.expectCard({ ...DUNE, status: 'Reading' });
      await expect(booksPage.count).toHaveText('1 book');
      await expect(booksPage.emptyState).toBeHidden();
      await expect(booksPage.titleInput).toBeEmpty();
      await expect(booksPage.authorInput).toBeEmpty();
      await expect(booksPage.statusSelect).toHaveValue(DEFAULT_STATUS);
      await expect(booksPage.message).toBeEmpty();
    });

    for (const status of READING_STATUSES) {
      test(`stores and displays status "${status}"`, async ({ booksPage }) => {
        await booksPage.goto();

        await booksPage.addBook({ title: `Book (${status})`, author: 'Someone', status });

        await booksPage.expectCard({ title: `Book (${status})`, author: 'Someone', status });
      });
    }

    test('uses the default status when untouched', async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.addBook(NEUROMANCER);

      await booksPage.expectCard({ ...NEUROMANCER, status: DEFAULT_STATUS });
    });

    test('shows the newest book first and updates the count', async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.addBook(DUNE);
      await expect(booksPage.count).toHaveText('1 book');
      await booksPage.addBook(EMMA);

      await expect(booksPage.count).toHaveText('2 books');
      await expect.poll(() => booksPage.cardTitles()).toEqual([EMMA.title, DUNE.title]);
    });

    test('persists the book across a reload', async ({ booksPage, booksApi }) => {
      await booksPage.goto();
      await booksPage.addBook(DUNE);
      await expect(booksPage.card(DUNE.title)).toBeVisible();

      await booksPage.page.reload();

      await booksPage.expectCard({ ...DUNE, status: 'Reading' });
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('trims surrounding whitespace', async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.addBook({ title: '  Padded Title  ', author: '  Padded Author ' });

      await booksPage.expectCard({
        title: 'Padded Title',
        author: 'Padded Author',
        status: DEFAULT_STATUS,
      });
    });

    test('accepts unicode and accented text', async ({ booksPage }) => {
      await booksPage.goto();
      const book = { title: 'Les Misérables 悲惨世界', author: 'Victor Hugo – Çelik', status: 'Finished' };

      await booksPage.addBook(book);

      await booksPage.expectCard(book);
    });

    test('accepts titles and authors at the maximum length', async ({ booksPage }) => {
      await booksPage.goto();
      const title = 'T'.repeat(LIMITS.title);
      const author = 'A'.repeat(LIMITS.author);

      await booksPage.addBook({ title, author });

      await expect(booksPage.cards).toHaveCount(1);
      await expect(booksPage.cards.first()).toContainText(title);
      await expect(booksPage.cards.first()).toContainText(author);
      await expect(booksPage.message).toBeEmpty();
    });

    test('renders HTML and SQL metacharacters as plain text', async ({ booksPage }) => {
      await booksPage.goto();
      const dialogs: string[] = [];
      booksPage.page.on('dialog', async (dialog) => {
        dialogs.push(dialog.message());
        await dialog.dismiss();
      });
      const title = `<img src=x onerror="alert('xss')"> x'); DROP TABLE books;--`;

      await booksPage.addBook({ title, author: '<b>bold</b>' });

      await expect(booksPage.cards).toHaveCount(1);
      await expect(booksPage.cards.first().getByRole('heading', { level: 3 })).toHaveText(title);
      await expect(booksPage.cards.first()).toContainText('by <b>bold</b>');
      await expect(booksPage.cards.first().locator('img, b')).toHaveCount(0);
      expect(dialogs).toEqual([]);

      // The table survived the SQL-looking title.
      await booksPage.page.reload();
      await expect(booksPage.cards).toHaveCount(1);
    });
  });

  test.describe('add a book: validation and errors', () => {
    test('blocks submit when required fields are empty (no request sent)', async ({ booksPage }) => {
      await booksPage.goto();
      const posts: string[] = [];
      booksPage.page.on('request', (request) => {
        if (request.method() === 'POST') posts.push(request.url());
      });

      await booksPage.addButton.click();
      const titleMissing = await booksPage.titleInput.evaluate(
        (el: HTMLInputElement) => el.validity.valueMissing,
      );
      expect(titleMissing).toBe(true);

      await booksPage.titleInput.fill('Only a title');
      await booksPage.addButton.click();
      const authorMissing = await booksPage.authorInput.evaluate(
        (el: HTMLInputElement) => el.validity.valueMissing,
      );
      expect(authorMissing).toBe(true);

      expect(posts).toEqual([]);
      await expect(booksPage.cards).toHaveCount(0);
      await expect(booksPage.emptyState).toBeVisible();
    });

    test('shows an error and keeps input when title is whitespace only', async ({ booksPage, booksApi }) => {
      await booksPage.goto();

      await booksPage.addBook({ title: '   ', author: 'Frank Herbert' });

      await expect(booksPage.message).toHaveText('Title and author are required.');
      await expect(booksPage.authorInput).toHaveValue('Frank Herbert');
      await expect(booksPage.cards).toHaveCount(0);
      expect(await booksApi.list()).toEqual([]);
    });

    test('shows an error when the author is whitespace only', async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.addBook({ title: 'Dune', author: '   ' });

      await expect(booksPage.message).toHaveText('Title and author are required.');
      await expect(booksPage.cards).toHaveCount(0);
    });

    test('server still rejects over-length values when maxlength is bypassed', async ({ booksPage, booksApi }) => {
      await booksPage.goto();
      // Strip the client-side limit to simulate a client that bypasses it.
      await booksPage.titleInput.evaluate((el: HTMLInputElement) => el.removeAttribute('maxlength'));
      await booksPage.addBook({ title: 'T'.repeat(LIMITS.title + 1), author: 'Author' });

      await expect(booksPage.message).toHaveText('Title: String should have at most 200 characters');
      await expect(booksPage.cards).toHaveCount(0);
      expect(await booksApi.list()).toEqual([]);
    });

    test('server still rejects an over-length author when maxlength is bypassed', async ({ booksPage, booksApi }) => {
      await booksPage.goto();
      await booksPage.authorInput.evaluate((el: HTMLInputElement) => el.removeAttribute('maxlength'));
      await booksPage.addBook({ title: 'Title', author: 'A'.repeat(LIMITS.author + 1) });

      await expect(booksPage.message).toHaveText('Author: String should have at most 120 characters');
      await expect(booksPage.cards).toHaveCount(0);
      expect(await booksApi.list()).toEqual([]);
    });

    test('falls back to a generic error when a 422 response has no readable detail', async ({ booksPage }) => {
      await booksPage.goto();
      await booksPage.page.route('**/api/books', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 422, contentType: 'text/plain', body: 'not json' })
          : route.fallback(),
      );

      await booksPage.addBook(DUNE);

      await expect(booksPage.message).toHaveText('Could not add this book.');
      await expect(booksPage.cards).toHaveCount(0);
    });

    test('typing is capped at the maxlength', async ({ booksPage }) => {
      await booksPage.goto();

      await booksPage.authorInput.click();
      await booksPage.page.keyboard.insertText('A'.repeat(LIMITS.author + 20));

      await expect(booksPage.authorInput).toHaveValue('A'.repeat(LIMITS.author));
    });

    test('clears the error once a valid book is added', async ({ booksPage }) => {
      await booksPage.goto();
      await booksPage.addBook({ title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.titleInput.fill('Valid Title');
      await booksPage.addButton.click();

      await expect(booksPage.card('Valid Title')).toBeVisible();
      await expect(booksPage.message).toBeEmpty();
    });

    test('shows an error when the server fails (500) and adds nothing', async ({ booksPage }) => {
      await booksPage.goto();
      await booksPage.page.route('**/api/books', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 500, json: { detail: 'boom' } })
          : route.fallback(),
      );

      await booksPage.addBook(DUNE);

      await expect(booksPage.message).toHaveText('Could not add this book.');
      await expect(booksPage.cards).toHaveCount(0);
      // Input is preserved so the user can retry.
      await expect(booksPage.titleInput).toHaveValue(DUNE.title);
    });

    test('shows an error when the network drops during add', async ({ booksPage }) => {
      await booksPage.goto();
      await booksPage.page.route('**/api/books', (route) =>
        route.request().method() === 'POST' ? route.abort('failed') : route.fallback(),
      );

      await booksPage.addBook(DUNE);

      await expect(booksPage.message).not.toBeEmpty();
      await expect(booksPage.cards).toHaveCount(0);
    });
  });

  test.describe('edit a book', () => {
    test('loads the book into the form and saves the changes', { tag: '@smoke' }, async ({
      booksPage,
      booksApi,
    }) => {
      const book = await booksApi.create(DUNE);
      await booksApi.create(EMMA);
      await booksPage.goto();

      await booksPage.startEdit(DUNE.title);

      await expect(booksPage.titleInput).toHaveValue(DUNE.title);
      await expect(booksPage.authorInput).toHaveValue(DUNE.author);
      await expect(booksPage.statusSelect).toHaveValue('Reading');
      await expect(booksPage.page.getByRole('heading', { level: 2, name: 'Edit book' })).toBeVisible();
      await expect(booksPage.addButton).toHaveCount(0);

      await booksPage.titleInput.fill('Dune Messiah');
      await booksPage.statusSelect.selectOption('Finished');
      await booksPage.saveButton.click();

      await booksPage.expectCard({ ...DUNE, title: 'Dune Messiah', status: 'Finished' });
      await expect(booksPage.card(DUNE.title)).toHaveCount(0);
      await expect(booksPage.count).toHaveText('2 books');
      await expect(booksPage.addButton).toBeVisible();
      await expect(booksPage.titleInput).toBeEmpty();
      await expect(booksPage.message).toBeEmpty();
      expect((await booksApi.list()).find((item) => item.id === book.id)?.title).toBe('Dune Messiah');
    });

    test('cancel leaves the book unchanged and restores the add form', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);
      await booksPage.titleInput.fill('Something else');

      await booksPage.cancelButton.click();

      await expect(booksPage.addButton).toBeVisible();
      await expect(booksPage.cancelButton).toBeHidden();
      await expect(booksPage.titleInput).toBeEmpty();
      await booksPage.expectCard({ ...DUNE, status: 'Reading' });
    });

    test('shows the server validation error and keeps edit mode', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();

      await booksPage.editBook(DUNE.title, { title: '   ', author: 'Someone' });

      await expect(booksPage.message).toHaveText('Title and author are required.');
      await expect(booksPage.saveButton).toBeVisible();
      await expect(booksPage.authorInput).toHaveValue('Someone');
      expect((await booksApi.list())[0]).toMatchObject(DUNE);
    });

    test('refreshes the list and explains when the book was removed elsewhere (404)', async ({
      booksPage,
      booksApi,
    }) => {
      const book = await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);
      await booksApi.remove(book.id);

      await booksPage.saveButton.click();

      await expect(booksPage.message).toHaveText('This book was already removed.');
      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.addButton).toBeVisible();
    });

    test('shows an error and keeps edit mode when the server fails', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.page.route('**/api/books/*', (route) =>
        route.request().method() === 'PUT'
          ? route.fulfill({ status: 500, json: { detail: 'boom' } })
          : route.fallback(),
      );

      await booksPage.editBook(DUNE.title, { title: 'Changed', author: 'Someone' });

      await expect(booksPage.message).toHaveText('Could not save this book.');
      await expect(booksPage.saveButton).toBeVisible();
      expect((await booksApi.list())[0]).toMatchObject(DUNE);
    });

    test('removing the book being edited returns the form to add mode', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.addButton).toBeVisible();
      await expect(booksPage.titleInput).toBeEmpty();
    });

    test('keeps a non-standard status when editing other fields', async ({ booksPage, booksApi }) => {
      await booksApi.create({ title: 'Odd', author: 'A', status: 'Abandoned' });
      await booksPage.goto();

      await booksPage.startEdit('Odd');
      await expect(booksPage.statusSelect).toHaveValue('Abandoned');
      await booksPage.authorInput.fill('B');
      await booksPage.saveButton.click();

      await booksPage.expectCard({ title: 'Odd', author: 'B', status: 'Abandoned' });
      await booksPage.startEdit('Odd');
      await booksPage.cancelButton.click();
      await expect(booksPage.statusSelect.locator('option')).toHaveText([...READING_STATUSES]);
    });

    for (const status of READING_STATUSES) {
      test(`changes the status to "${status}" and persists it`, async ({ booksPage, booksApi }) => {
        const from = READING_STATUSES.find((candidate) => candidate !== status) as string;
        await booksApi.create({ title: 'Mover', author: 'A', status: from });
        await booksPage.goto();

        await booksPage.startEdit('Mover');
        await expect(booksPage.statusSelect).toHaveValue(from);
        await booksPage.statusSelect.selectOption(status);
        await booksPage.saveButton.click();

        await booksPage.expectCard({ title: 'Mover', author: 'A', status });
        await expect(booksPage.formHeading('Add a book')).toBeVisible();
        expect((await booksApi.list())[0].status).toBe(status);
      });
    }

    test('persists the edit across a reload and leaves other books untouched', async ({
      booksPage,
      booksApi,
    }) => {
      const dune = await booksApi.create(DUNE);
      const emma = await booksApi.create(EMMA);
      const neuromancer = await booksApi.create({ ...NEUROMANCER, status: DEFAULT_STATUS });
      await booksPage.goto();

      await booksPage.editBook(EMMA.title, { title: 'Persuasion', author: 'Jane Austen', status: 'Reading' });
      await expect(booksPage.card('Persuasion')).toBeVisible();
      await booksPage.page.reload();

      await expect(booksPage.cards).toHaveCount(3);
      expect(await booksPage.cardTitles()).toEqual([neuromancer.title, 'Persuasion', dune.title]);
      await booksPage.expectCard({ title: 'Persuasion', author: 'Jane Austen', status: 'Reading' });
      expect(await booksApi.list()).toEqual([
        neuromancer,
        { id: emma.id, title: 'Persuasion', author: 'Jane Austen', status: 'Reading' },
        dune,
      ]);
    });

    test('trims surrounding whitespace in the edited values', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();

      await booksPage.editBook(DUNE.title, { title: '  Dune Messiah ', author: '  Herbert  ' });

      await booksPage.expectCard({ title: 'Dune Messiah', author: 'Herbert', status: 'Reading' });
      expect((await booksApi.list())[0]).toMatchObject({ title: 'Dune Messiah', author: 'Herbert' });
    });

    test('shows an error and keeps edit mode when the author is whitespace only', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();

      await booksPage.editBook(DUNE.title, { title: 'Changed', author: '   ' });

      await expect(booksPage.message).toHaveText('Title and author are required.');
      await expect(booksPage.saveButton).toBeVisible();
      await expect(booksPage.formHeading('Edit book')).toBeVisible();
      await expect(booksPage.titleInput).toHaveValue('Changed');
      expect((await booksApi.list())[0]).toMatchObject(DUNE);
    });

    test('server still rejects an over-length title when editing with maxlength bypassed', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);
      await booksPage.titleInput.evaluate((el: HTMLInputElement) => el.removeAttribute('maxlength'));

      await booksPage.titleInput.fill('T'.repeat(LIMITS.title + 1));
      await booksPage.saveButton.click();

      await expect(booksPage.message).toHaveText('Title: String should have at most 200 characters');
      await expect(booksPage.saveButton).toBeVisible();
      expect((await booksApi.list())[0]).toMatchObject(DUNE);
    });

    test('clears the error and returns to add mode after a corrected save', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.editBook(DUNE.title, { title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.titleInput.fill('Dune Messiah');
      await booksPage.saveButton.click();

      await expect(booksPage.card('Dune Messiah')).toBeVisible();
      await expect(booksPage.message).toBeEmpty();
      await expect(booksPage.formHeading('Add a book')).toBeVisible();
      await expect(booksPage.cancelButton).toBeHidden();
      await expect(booksPage.statusSelect).toHaveValue(DEFAULT_STATUS);
    });

    test('cancel clears the error and restores the add form, so the next submit creates a new book', async ({
      booksPage,
      booksApi,
    }) => {
      const dune = await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.editBook(DUNE.title, { title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.cancelButton.click();

      await expect(booksPage.formHeading('Add a book')).toBeVisible();
      await expect(booksPage.formHeading('Edit book')).toHaveCount(0);
      await expect(booksPage.message).toBeEmpty();
      await expect(booksPage.titleInput).toBeEmpty();
      await expect(booksPage.authorInput).toBeEmpty();
      await expect(booksPage.statusSelect).toHaveValue(DEFAULT_STATUS);

      await booksPage.addBook(NEUROMANCER);

      await expect(booksPage.count).toHaveText('2 books');
      await booksPage.expectCard({ ...NEUROMANCER, status: DEFAULT_STATUS });
      await booksPage.expectCard({ ...DUNE, status: 'Reading' });
      expect(await booksApi.list()).toContainEqual(dune);
    });

    test('starting an edit clears a stale error message', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.addBook({ title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.startEdit(DUNE.title);

      await expect(booksPage.message).toBeEmpty();
    });

    test('switching to another book discards unsaved changes and loads that book', async ({
      booksPage,
      booksApi,
    }) => {
      const dune = await booksApi.create(DUNE);
      const emma = await booksApi.create(EMMA);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);
      await booksPage.titleInput.fill('Unsaved change');

      await booksPage.startEdit(EMMA.title);

      await expect(booksPage.titleInput).toHaveValue(EMMA.title);
      await expect(booksPage.authorInput).toHaveValue(EMMA.author);
      await expect(booksPage.statusSelect).toHaveValue('Finished');
      await expect(booksPage.formHeading('Edit book')).toBeVisible();

      await booksPage.saveButton.click();

      await expect(booksPage.formHeading('Add a book')).toBeVisible();
      await expect(booksPage.count).toHaveText('2 books');
      expect(await booksApi.list()).toEqual([emma, dune]);
    });

    test('edits only the clicked card when titles are duplicated', async ({ booksPage, booksApi }) => {
      const older = await booksApi.create({ title: 'Twin', author: 'Older' });
      const newer = await booksApi.create({ title: 'Twin', author: 'Newer' });
      await booksPage.goto();
      await expect(booksPage.cards).toHaveCount(2);

      await booksPage.cards.filter({ hasText: 'by Newer' }).getByRole('button', { name: 'Edit' }).click();
      await expect(booksPage.authorInput).toHaveValue('Newer');
      await booksPage.authorInput.fill('Edited');
      await booksPage.saveButton.click();

      await expect(booksPage.cards.filter({ hasText: 'by Edited' })).toHaveCount(1);
      await expect(booksPage.cards.filter({ hasText: 'by Older' })).toHaveCount(1);
      expect(await booksApi.list()).toEqual([{ ...newer, author: 'Edited' }, older]);
    });

    test('removing a different book keeps edit mode and the typed values', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksApi.create(EMMA);
      await booksPage.goto();
      await booksPage.startEdit(DUNE.title);
      await booksPage.titleInput.fill('Half typed');

      await booksPage.removeBook(EMMA.title);

      await expect(booksPage.card(EMMA.title)).toHaveCount(0);
      await expect(booksPage.formHeading('Edit book')).toBeVisible();
      await expect(booksPage.titleInput).toHaveValue('Half typed');
      await expect(booksPage.saveButton).toBeVisible();
    });

    test('offers a non-standard status only while that book is being edited', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create({ title: 'Odd', author: 'A', status: 'Abandoned' });
      await booksApi.create(DUNE);
      await booksPage.goto();

      await booksPage.startEdit('Odd');
      await expect(booksPage.statusSelect.locator('option')).toHaveText([...READING_STATUSES, 'Abandoned']);
      await expect(booksPage.statusSelect).toHaveValue('Abandoned');

      await booksPage.startEdit(DUNE.title);
      await expect(booksPage.statusSelect.locator('option')).toHaveText([...READING_STATUSES]);
      await expect(booksPage.statusSelect).toHaveValue('Reading');

      await booksPage.startEdit('Odd');
      await booksPage.cancelButton.click();
      await expect(booksPage.statusSelect.locator('option')).toHaveText([...READING_STATUSES]);
      await expect(booksPage.statusSelect).toHaveValue(DEFAULT_STATUS);
    });

    test('saving a non-standard status book unchanged keeps its status', async ({ booksPage, booksApi }) => {
      const odd = await booksApi.create({ title: 'Odd', author: 'A', status: 'Abandoned' });
      await booksPage.goto();

      await booksPage.startEdit('Odd');
      await booksPage.saveButton.click();

      await expect(booksPage.formHeading('Add a book')).toBeVisible();
      await booksPage.expectCard({ title: 'Odd', author: 'A', status: 'Abandoned' });
      expect(await booksApi.list()).toEqual([odd]);
    });

    test('moves a non-standard status to a standard one', async ({ booksPage, booksApi }) => {
      await booksApi.create({ title: 'Odd', author: 'A', status: 'Abandoned' });
      await booksPage.goto();

      await booksPage.startEdit('Odd');
      await booksPage.statusSelect.selectOption('Finished');
      await booksPage.saveButton.click();

      await booksPage.expectCard({ title: 'Odd', author: 'A', status: 'Finished' });
      await booksPage.page.reload();
      await booksPage.expectCard({ title: 'Odd', author: 'A', status: 'Finished' });
      await expect(booksPage.card('Odd')).not.toContainText('Abandoned');
    });
  });

  test.describe('remove a book', () => {
    test('removes a book and keeps the others', { tag: '@smoke' }, async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksApi.create(EMMA);
      await booksPage.goto();
      await expect(booksPage.cards).toHaveCount(2);

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.card(DUNE.title)).toHaveCount(0);
      await expect(booksPage.card(EMMA.title)).toBeVisible();
      await expect(booksPage.count).toHaveText('1 book');
      expect((await booksApi.list()).map((book) => book.title)).toEqual([EMMA.title]);
    });

    test('shows the empty state after removing the last book', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.count).toHaveText('0 books');
      expect(await booksApi.list()).toEqual([]);
    });

    test('removal persists across a reload', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.removeBook(DUNE.title);
      await expect(booksPage.emptyState).toBeVisible();

      await booksPage.page.reload();

      await expect(booksPage.emptyState).toBeVisible();
    });

    test('removes only the clicked card when titles are duplicated', async ({ booksPage, booksApi }) => {
      const older = await booksApi.create({ title: 'Twin', author: 'Older' });
      await booksApi.create({ title: 'Twin', author: 'Newer' });
      await booksPage.goto();
      await expect(booksPage.cards).toHaveCount(2);

      await booksPage.cards.filter({ hasText: 'by Newer' }).getByRole('button', { name: 'Remove' }).click();

      await expect(booksPage.cards).toHaveCount(1);
      await expect(booksPage.cards.first()).toContainText('by Older');
      expect((await booksApi.list()).map((book) => book.id)).toEqual([older.id]);
    });

    test('shows an error and keeps the card when the server fails', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.page.route('**/api/books/*', (route) =>
        route.request().method() === 'DELETE'
          ? route.fulfill({ status: 500, json: { detail: 'boom' } })
          : route.fallback(),
      );

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.message).toHaveText('Could not remove this book.');
      await expect(booksPage.card(DUNE.title)).toBeVisible();
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('shows an error and keeps the card when the network drops during remove', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.page.route('**/api/books/*', (route) =>
        route.request().method() === 'DELETE' ? route.abort('failed') : route.fallback(),
      );

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.message).not.toBeEmpty();
      await expect(booksPage.card(DUNE.title)).toBeVisible();
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('clears a previous error message when a book is removed', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.addBook({ title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.message).toBeEmpty();
    });

    test('refreshes the list and explains when the book was already removed elsewhere (404)', async ({
      booksPage,
      booksApi,
    }) => {
      const book = await booksApi.create(DUNE);
      await booksPage.goto();
      await booksApi.remove(book.id);

      await booksPage.removeBook(DUNE.title);

      await expect(booksPage.message).toHaveText('This book was already removed.');
      await expect(booksPage.card(DUNE.title)).toHaveCount(0);
      await expect(booksPage.emptyState).toBeVisible();
    });
  });

  test.describe('loading errors', () => {
    test('shows an error message when the list cannot be loaded', async ({ booksPage }) => {
      await booksPage.page.route('**/api/books', (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ status: 500, json: { detail: 'boom' } })
          : route.fallback(),
      );

      await booksPage.page.goto('/');

      await expect(booksPage.message).toHaveText('Could not load books.');
      await expect(booksPage.cards).toHaveCount(0);
    });
  });

  test.describe('responsive layout', { tag: '@responsive' }, () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test('add and remove work on a narrow screen without horizontal scrolling', async ({
      booksPage,
    }) => {
      await booksPage.goto();

      await booksPage.addBook(DUNE);

      await expect(booksPage.card(DUNE.title)).toBeVisible();
      await expect(booksPage.addButton).toBeVisible();
      const overflows = await booksPage.page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflows).toBe(false);

      await booksPage.removeBook(DUNE.title);
      await expect(booksPage.emptyState).toBeVisible();
    });
  });

  test.describe('sorting', () => {
    test.beforeEach(async ({ booksApi }) => {
      await booksApi.create({ title: 'banana', author: 'Zed', status: 'Reading' });
      await booksApi.create({ title: 'Apple', author: 'Yan', status: 'Finished' });
      await booksApi.create({ title: 'cherry', author: 'Xia', status: 'Want to Read' });
    });

    test('sorts by title, author and status in both directions', async ({ booksPage }) => {
      await booksPage.goto();

      const expectations: [string, string[]][] = [
        ['Title (A-Z)', ['Apple', 'banana', 'cherry']],
        ['Title (Z-A)', ['cherry', 'banana', 'Apple']],
        ['Author (A-Z)', ['cherry', 'Apple', 'banana']],
        ['Author (Z-A)', ['banana', 'Apple', 'cherry']],
        ['Status (A-Z)', ['Apple', 'banana', 'cherry']],
        ['Status (Z-A)', ['cherry', 'banana', 'Apple']],
        ['Newest first', ['cherry', 'Apple', 'banana']],
      ];
      for (const [option, titles] of expectations) {
        await booksPage.sortBy(option);
        await expect.poll(() => booksPage.cardTitles(), { message: option }).toEqual(titles);
      }
      await expect(booksPage.count).toHaveText('3 books');
    });

    test('keeps the chosen sort after adding and removing a book', async ({ booksPage }) => {
      await booksPage.goto();
      await booksPage.sortBy('Title (A-Z)');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'banana', 'cherry']);

      await booksPage.addBook({ title: 'Avocado', author: 'Someone' });
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'Avocado', 'banana', 'cherry']);

      await booksPage.removeBook('banana');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'Avocado', 'cherry']);
      await expect(booksPage.sortSelect).toHaveValue('title:asc');
    });
  });

  test.describe('sorting: edge cases', () => {
    test('keeps the chosen sort after editing a book that moves to another position', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create({ title: 'banana', author: 'Zed' });
      await booksApi.create({ title: 'Apple', author: 'Yan' });
      await booksApi.create({ title: 'cherry', author: 'Xia' });
      await booksPage.goto();
      await booksPage.sortBy('Title (A-Z)');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'banana', 'cherry']);

      await booksPage.editBook('cherry', { title: 'aardvark', author: 'Xia' });

      await expect.poll(() => booksPage.cardTitles()).toEqual(['aardvark', 'Apple', 'banana']);
      await expect(booksPage.sortSelect).toHaveValue('title:asc');
      await expect(booksPage.formHeading('Add a book')).toBeVisible();
    });

    test('keeps a descending author sort across add, edit and remove', async ({ booksPage, booksApi }) => {
      await booksApi.create({ title: 'One', author: 'Bea' });
      await booksApi.create({ title: 'Two', author: 'Cal' });
      await booksPage.goto();
      await booksPage.sortBy('Author (Z-A)');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Two', 'One']);

      await booksPage.addBook({ title: 'Three', author: 'Abe' });
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Two', 'One', 'Three']);

      await booksPage.editBook('Three', { title: 'Three', author: 'Zoe' });
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Three', 'Two', 'One']);

      await booksPage.removeBook('Two');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['Three', 'One']);
      await expect(booksPage.sortSelect).toHaveValue('author:desc');
    });

    test('shows the empty state for any sort option and keeps it when the first book is added', async ({
      booksPage,
    }) => {
      await booksPage.goto();

      await booksPage.sortBy('Status (Z-A)');

      await expect(booksPage.emptyState).toBeVisible();
      await expect(booksPage.count).toHaveText('0 books');
      await expect(booksPage.sortSelect).toHaveValue('status:desc');

      await booksPage.addBook(DUNE);

      await expect(booksPage.card(DUNE.title)).toBeVisible();
      await expect(booksPage.count).toHaveText('1 book');
      await expect(booksPage.sortSelect).toHaveValue('status:desc');
    });

    test('sorts case-insensitively and puts the newest first for equal titles', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create({ title: 'zebra', author: 'A' });
      await booksApi.create({ title: 'Mango', author: 'Older' });
      await booksApi.create({ title: 'mango', author: 'Newer' });
      await booksPage.goto();

      await booksPage.sortBy('Title (A-Z)');

      await expect.poll(() => booksPage.cardTitles()).toEqual(['mango', 'Mango', 'zebra']);
      await expect(booksPage.cards.first()).toContainText('by Newer');

      await booksPage.sortBy('Title (Z-A)');

      await expect.poll(() => booksPage.cardTitles()).toEqual(['zebra', 'mango', 'Mango']);
      await expect(booksPage.cards.nth(1)).toContainText('by Newer');
    });

    test('requests the list with the matching sort and order query', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      const requests: string[] = [];
      booksPage.page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.pathname === '/api/books' && request.method() === 'GET') {
          requests.push(url.search);
        }
      });

      await booksPage.goto();
      await booksPage.sortBy('Author (Z-A)');
      await expect.poll(() => requests).toEqual(['', '?sort=author&order=desc']);

      await booksPage.sortBy('Newest first');
      await expect.poll(() => requests).toEqual(['', '?sort=author&order=desc', '']);
    });

    test('clears a previous message when the sort changes', async ({ booksPage, booksApi }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.addBook({ title: '   ', author: 'Someone' });
      await expect(booksPage.message).toHaveText('Title and author are required.');

      await booksPage.sortBy('Title (A-Z)');

      await expect(booksPage.message).toBeEmpty();
      await expect(booksPage.card(DUNE.title)).toBeVisible();
    });

    test('shows an error and keeps the selected option when a sorted load fails', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create(DUNE);
      await booksPage.goto();
      await booksPage.page.route('**/api/books?sort=*', (route) =>
        route.fulfill({ status: 500, json: { detail: 'boom' } }),
      );

      await booksPage.sortBy('Title (Z-A)');

      await expect(booksPage.message).toHaveText('Could not load books.');
      await expect(booksPage.sortSelect).toHaveValue('title:desc');
      expect(await booksApi.list()).toHaveLength(1);
    });

    test('ignores a slow response that arrives after a newer sort was applied', async ({
      booksPage,
      booksApi,
    }) => {
      await booksApi.create({ title: 'Apple', author: 'Yan' });
      await booksApi.create({ title: 'banana', author: 'Zed' });
      await booksPage.goto();

      let releaseSlowRequest!: () => void;
      const slowRequestReleased = new Promise<void>((resolve) => (releaseSlowRequest = resolve));
      await booksPage.page.route('**/api/books?sort=title&order=asc', async (route) => {
        await slowRequestReleased;
        await route.continue();
      });

      await booksPage.sortBy('Title (A-Z)');
      await booksPage.sortBy('Title (Z-A)');
      await expect.poll(() => booksPage.cardTitles()).toEqual(['banana', 'Apple']);

      releaseSlowRequest();
      await booksPage.page.waitForLoadState('networkidle');

      expect(await booksPage.cardTitles()).toEqual(['banana', 'Apple']);
      await expect(booksPage.count).toHaveText('2 books');
    });

    test('changing the sort while editing keeps the edit in progress', async ({ booksPage, booksApi }) => {
      await booksApi.create({ title: 'banana', author: 'Zed' });
      await booksApi.create({ title: 'Apple', author: 'Yan' });
      await booksPage.goto();
      await booksPage.startEdit('banana');
      await booksPage.titleInput.fill('blueberry');

      await booksPage.sortBy('Title (A-Z)');

      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'banana']);
      await expect(booksPage.formHeading('Edit book')).toBeVisible();
      await expect(booksPage.titleInput).toHaveValue('blueberry');

      await booksPage.saveButton.click();

      await expect.poll(() => booksPage.cardTitles()).toEqual(['Apple', 'blueberry']);
      await expect(booksPage.sortSelect).toHaveValue('title:asc');
    });
  });
});
