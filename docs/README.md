# Yen Con server

1. Copy `.env.example` to `.env` and fill in your values (never commit `.env`).
2. In MongoDB Atlas, allow your IP under Network Access.
3. `npm install` then `npm run dev`.
4. Check `http://localhost:5000/api/health` shows `{"ok":true}`.

## Endpoints
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/change-password`, `GET /api/auth/me`
- Forgot password (email): `POST /api/auth/forgot-password` `{ email }`, `POST /api/auth/reset-password` `{ token, password }`. Needs `BREVO_API_KEY`, `MAIL_FROM` and `APP_URL`. Accounts with only a phone number can't use it: reset those from the admin app.
- Products (public): `GET /api/products?q=&category=&town=&page=`, `GET /api/products/:id`
- Shops (public): `GET /api/vendors/:id`
- Vendor only: `GET/PUT /api/vendors/me`, `GET /api/products/mine`, `POST /api/products`, `PUT/DELETE /api/products/:id`, `POST /api/uploads/sign`

- Admin only (used by the separate admin app): `GET /api/admin/stats|vendors|products|users`, `PATCH /api/admin/vendors|products|users/:id`, `DELETE /api/admin/products/:id`

Make yourself admin: sign up, then `npm run make-admin -- your@email.com`.
Edit towns and categories in `src/constants.js`.
