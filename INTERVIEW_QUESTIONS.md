# Full-Stack CRUD Interview Questions and Answers

These questions use this member-directory project as context. The app has an HTML/CSS/JavaScript frontend, an Express and Node.js API, and a MySQL database accessed with MySQL2.

## Application and data flow

### 1. What does CRUD mean?

CRUD stands for Create, Read, Update, and Delete. This app maps those actions to HTTP `POST`, `GET`, `PUT`, and `DELETE` API routes.

### 2. Describe the path of a registration request.

The browser reads named fields from the form with `FormData`, performs browser-side validation, and serializes the values with `JSON.stringify`. `fetch` sends the JSON to `POST /api/users`. Express parses the JSON; the route validates it again, hashes the password, and executes a parameterized MySQL insert. The server returns a JSON response and the frontend displays its message and reloads the member list.

### 3. Why validate in both the frontend and backend?

Frontend checks provide immediate user feedback, such as required fields, email syntax, and length constraints. They can be bypassed by a custom client or direct HTTP request, so the backend repeats validation before database operations. Server-side validation is the security and data-integrity boundary.

### 4. Why does the form handler call `event.preventDefault()`?

The default form submission reloads or navigates the page. Calling `preventDefault()` keeps the single-page interface in place so JavaScript can send an asynchronous request and update the status and table without a redirect.

### 5. How is user input turned into JSON?

`FormData(form)` reads controls by their `name` attributes. The app trims name/email fields, builds a plain JavaScript object, then passes it to `JSON.stringify` as the `fetch` request body with `Content-Type: application/json`.

### 6. How does the frontend handle a failed request?

The shared request helper parses the JSON response and checks `response.ok`. For a non-2xx response it throws an error using the server’s `message`. The submit/load/delete handlers catch the error and place its message in an accessible status element. A `finally` block re-enables buttons after a submit.

## Express, HTTP, and CORS

### 7. What does Express do in this project?

Express parses JSON request bodies, applies CORS middleware, serves the HTML/CSS/JavaScript files, dispatches HTTP routes, and sends JSON results. `server.js` listens on the configured `PORT`, which defaults to 3000.

### 8. Which HTTP routes implement the CRUD operations?

| Operation | Method and route |
| --- | --- |
| Create | `POST /api/users` |
| Read all | `GET /api/users` |
| Read one | `GET /api/users/:id` |
| Update | `PUT /api/users/:id` |
| Delete | `DELETE /api/users/:id` |

### 9. Why does the app use CORS?

CORS controls whether browser JavaScript from one origin can read a response from another origin. When the page is served by Live Server on port 5500 and the API is served by Node on port 3000, the origins differ by port. The CORS middleware allows the configured local origins, including the default Live Server origins.

When Express serves both the page and API from port 3000, they are same-origin and CORS is not needed for those requests. CORS is not authentication; production APIs still need suitable authentication and authorization.

### 10. What is the difference between HTTP and MySQL ports?

The browser communicates with Express over HTTP, normally port 3000. The backend communicates with MySQL using the database protocol, normally port 3306. Browser code does not connect directly to MySQL and must never contain database credentials.

### 11. Why return different HTTP status codes?

Status codes let clients distinguish outcomes without parsing an error string:

- `200`: retrieval, update, or delete succeeded.
- `201`: a member was created.
- `400`: request data or ID is invalid.
- `404`: the requested member does not exist.
- `409`: the email conflicts with the unique constraint.
- `500`: an unexpected server/database failure occurred.

### 12. What is the shape of an API response?

Successful responses contain `data`, and mutation responses also contain a readable `message`. Errors use a JSON `message`:

```json
{
  "message": "Member added successfully.",
  "data": {
    "id": 12,
    "firstname": "Ari",
    "lastname": "Shah",
    "email": "ari@example.com"
  }
}
```

Password and password-hash values are never included in the public response.

## Validation, conditions, and loops

### 13. What conditions protect a create request?

The server first verifies the body is a JSON object. It then uses early-return `if` guards for first name, last name, email, and password checks. Invalid requests return `400` before hashing or executing the `INSERT`. Database-specific conditions handle duplicate email and missing records.

### 14. How does an update distinguish an unchanged password from a replacement?

The edit form sends an empty password when the user leaves that field blank. Backend validation omits an empty password from its normalized result. The update query then changes only name/email. If a valid non-empty replacement is included, the server hashes it and adds `password_hash = ?` to the SQL.

### 15. Where are loops used?

The frontend uses `users.forEach(...)` to create a table row for each member returned by the API. The startup migration uses `for...of` to hash and update each legacy row whose `password_hash` is missing. Both loops process a finite collection returned from the DOM or database.

### 16. How does the frontend avoid injecting HTML from user values?

It creates DOM elements with `document.createElement` and writes names/email using `textContent`. It does not interpolate member values into `innerHTML`, so input such as `<script>` is displayed as text instead of being executed as markup.

## MySQL and security

### 17. How does the application protect SQL queries?

It uses MySQL2 `execute()` with `?` placeholders and a separate values array:

```js
await pool.execute(
  "SELECT id, firstname, lastname, email FROM users WHERE id = ?",
  [userId],
);
```

The database driver binds values instead of treating them as SQL syntax. Table and column names are fixed in the application; user-controlled values are not concatenated into SQL.

### 18. Why is a connection pool used?

A pool reuses database connections across API requests and limits the number of simultaneous connections. The `mysql2/promise` API lets routes use `async`/`await` and standard error handling.

### 19. How are passwords stored?

The server creates a random salt for each password and derives a 64-byte value using Node.js `crypto.scrypt`. It stores the salt and hash in `password_hash`; it does not store or return the submitted plaintext password. This is a one-way password hash, not encryption. The current app has no login/password-verification route.

### 20. What does the unique email key do?

The database enforces uniqueness even if two registrations race or a client bypasses frontend checks. The route translates MySQL’s `ER_DUP_ENTRY` error into HTTP `409 Conflict`.

### 21. How does the app handle an older database schema?

At startup it checks the `users` columns. If it finds a legacy plaintext `password` column, it adds `password_hash` if needed, hashes rows that do not yet have a hash, makes the hash column non-null, and removes the plaintext column. This is resumable if interrupted; a database backup is recommended before upgrading.

## Project tooling

### 22. What is the purpose of `package.json`?

It identifies the project and declares dependencies (`express`, `cors`, and `mysql2`), supported Node version, CommonJS module type, entry point, and scripts such as `npm start` and `npm test`. `package-lock.json` records exact dependency resolutions. Together they let npm install and run a consistent dependency set.

### 23. How are the tests run?

Run `npm test`. The built-in Node test runner covers validation, salted hashes, safe database-name quoting, and legacy password migration. The tests use a mock database for migration behavior; running the full application still requires MySQL.

### 24. What would you add before production?

Use HTTPS, a least-privilege database account, authentication and authorization, CSRF protections if cookie-based auth is introduced, rate limiting, structured logging/monitoring, secrets management, database backups and managed migrations. The current project is a local learning CRUD app and does not implement user login or access control.
