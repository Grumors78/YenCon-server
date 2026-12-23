# Yen Con server

1. Copy `.env.example` to `.env` and fill in your values (never commit `.env`).
2. In MongoDB Atlas, allow your IP under Network Access.
3. `npm install` then `npm run dev`.
4. Check `http://localhost:5000/api/health` shows `{"ok":true}`.

## Endpoints
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/change-password`, `GET /api/auth/me`
- Forgot password (email): `POST /api/auth/forgot-password` `{ email }`, `POST /api/auth/reset-password` `{ token, password }`. Needs `BREVO_API_KEY`, `MAIL_FROM` and `APP_URL`. Accounts with only a phone number can't use it: reset those from the admin app.
- Products (public): `GET /api/products?q=&category=&town=&page=`, `GET /api/products/counts` (`{ counts: { Fashion: 3, ... } }`), `GET /api/products/:id`. An unknown `category` returns no products.
- Shops (public): `GET /api/vendors/:id`
- Share links (public): `GET /s/p/:id` (product), `GET /s/v/:id` (shop). Social apps get a preview card; people are redirected to the app. Needs `APP_URL`.
- Vendor only: `GET/PUT /api/vendors/me`, `GET /api/products/mine`, `POST /api/products`, `PUT/DELETE /api/products/:id`, `POST /api/uploads/sign`

- Admin only (used by the separate admin app): `GET /api/admin/stats`, `PATCH /api/admin/vendors|products|users/:id`, `DELETE /api/admin/products/:id`
- Admin lists with search and paging: `GET /api/admin/users|vendors|products?q=&filter=&page=&limit=` answer `{ items, page, pages, total }` (25 per page, 100 max). Filters: users `suspended|locked`, vendors `pending|verified|suspended`, products `hidden|promoted`.
- Login lockout: 5 wrong passwords in a row lock that account for 15 minutes. An admin can lift it (`PATCH /api/admin/users/:id` with `{ unlock: true }`), and a password reset also lifts it.
- Photo cleanup: photos are deleted from Cloudinary when a product is deleted, its photos are changed, a shop logo is replaced, or an account is deleted. `GET /api/admin/photo-cleanup` counts photos nothing uses (abandoned uploads older than 24 hours); `POST` deletes them.
- Saved items (account-synced, logged in): `GET /api/saved`, `POST /api/saved/merge` (adds a guest's saves after login), `PUT|DELETE /api/saved/:id`.
- Notifications (logged in): `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/read-all`, `PATCH /api/notifications/:id/read`, `DELETE /api/notifications[/:id]`. They are created when a saved product drops in price or sells out, when an admin changes a shop or product, when a shop opens, on signup, and by admin announcements (`POST /api/admin/announcements`). They delete themselves after 90 days.
- Support: `POST /api/support` (anyone; 6 per hour per address) saves a ticket and, if `SUPPORT_EMAIL` and Brevo are set, emails you. Admins list tickets with `GET /api/admin/tickets`, answer with `POST /api/admin/tickets/:id/reply` (sent to the person by email) and close or reopen with `PATCH /api/admin/tickets/:id`.
- CORS: the browser addresses allowed to call this API come from `CLIENT_ORIGIN`. A blocked address is logged as `CORS: blocked <address>`.

Make yourself admin: sign up, then `npm run make-admin -- your@email.com`.
Edit towns and categories in `src/constants.js`. The front end's `src/lib.js` must list the same categories.

At every start the server runs `src/migrate.js`, which renames the old category "Home" to "Home & living" and turns shop WhatsApp numbers like `0703...` into `234703...`. It does nothing once the data is already fixed, so it is safe to run again.
