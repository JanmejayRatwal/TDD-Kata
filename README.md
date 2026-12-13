# TDD-Kata

## Backend Setup

### 1. Environment and Dependencies

From the `backend` directory:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Required Environment Variables

Configure the backend environment variables before running migrations or tests:

- `DATABASE_URL`: PostgreSQL connection string used by the application and Alembic (e.g., `postgresql+psycopg://<user>:<password>@localhost:5432/<db_name>`).
- `TEST_DATABASE_URL`: Dedicated PostgreSQL database URL used by the integration test suite (separate from `DATABASE_URL`).
- `MIGRATION_TEST_DATABASE_URL`: Dedicated PostgreSQL database URL named `tdd_kata_migrations_test` (or ending with `_migrations_test`) used exclusively by `tests/integration/test_migrations.py` (must differ from both `DATABASE_URL` and `TEST_DATABASE_URL`).
- `JWT_SECRET_KEY`: Secret key used to sign and verify HS256 JWT access tokens.
- `ADMIN_EMAILS`: Comma-separated allowlist of user email addresses granted admin privileges (optional; defaults to empty).

### 3. Database Migrations (Alembic)

All Alembic commands should be run from the `backend` directory with `DATABASE_URL` configured:

- Apply all migrations to the latest revision:

  ```bash
  python -m alembic upgrade head
  ```

- Check the currently applied migration revision:

  ```bash
  python -m alembic current
  ```

- Roll back the latest migration:

  ```bash
  python -m alembic downgrade -1
  ```

> **Existing databases created via `Base.metadata.create_all()`:** Do not run `upgrade head` directly against a schema whose tables already exist without an `alembic_version` entry. Verify the schema matches the initial revision and stamp it with `python -m alembic stamp head` first, or migrate against a fresh empty database.

### 4. Running Tests

From the `backend` directory with `TEST_DATABASE_URL` (and `MIGRATION_TEST_DATABASE_URL` when running migration tests) set:

```bash
pytest tests/integration/ -v
```
