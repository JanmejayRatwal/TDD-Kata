"""PostgreSQL integration tests for Alembic database migrations.

These tests intentionally bypass conftest.py's test_engine/db_session fixtures so
Base.metadata.create_all() is never invoked and tdd_kata_test is never touched.
They require MIGRATION_TEST_DATABASE_URL to point to a dedicated PostgreSQL
database named `tdd_kata_migrations_test` or ending with `_migrations_test`.
"""

import importlib.util
import os
import subprocess
import sys
from collections.abc import Generator
from pathlib import Path

import pytest
from sqlalchemy import Engine, create_engine, inspect, text
from sqlalchemy.engine import make_url

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_ALEMBIC_INI = _BACKEND_DIR / "alembic.ini"
_ALEMBIC_ENV = _BACKEND_DIR / "alembic" / "env.py"
_ALEMBIC_VERSIONS = _BACKEND_DIR / "alembic" / "versions"


def _missing_alembic_prerequisites() -> list[str]:
    """Return human-readable descriptions of missing Alembic implementation pieces."""
    missing: list[str] = []
    if importlib.util.find_spec("alembic") is None:
        missing.append("alembic package is not installed")
    if not _ALEMBIC_INI.is_file():
        missing.append(f"missing {_ALEMBIC_INI}")
    if not _ALEMBIC_ENV.is_file():
        missing.append(f"missing {_ALEMBIC_ENV}")
    if not _ALEMBIC_VERSIONS.is_dir():
        missing.append(f"missing {_ALEMBIC_VERSIONS}")
    return missing


def _get_migration_database_url() -> str:
    """Return and validate a dedicated PostgreSQL URL isolated from app/test DBs."""
    migration_url = os.getenv("MIGRATION_TEST_DATABASE_URL")
    if not migration_url:
        raise RuntimeError(
            "MIGRATION_TEST_DATABASE_URL environment variable must be set to a "
            "dedicated PostgreSQL migration test database URL."
        )

    parsed = make_url(migration_url)
    if parsed.get_backend_name() != "postgresql":
        raise RuntimeError(
            f"MIGRATION_TEST_DATABASE_URL must use a PostgreSQL backend, got {parsed.get_backend_name()!r}."
        )

    db_name = (parsed.database or "").strip()
    is_dedicated_name = db_name == "tdd_kata_migrations_test" or (
        db_name.endswith("_migrations_test") and len(db_name) > len("_migrations_test")
    )
    if not is_dedicated_name:
        raise RuntimeError(
            f"Refusing to run migration tests against database {db_name!r}; "
            "database name must be 'tdd_kata_migrations_test' or end with '_migrations_test'."
        )

    for env_var in ("DATABASE_URL", "TEST_DATABASE_URL"):
        other_url = os.getenv(env_var)
        if other_url and make_url(other_url).database == db_name:
            raise RuntimeError(
                f"MIGRATION_TEST_DATABASE_URL database {db_name!r} must differ from {env_var}."
            )

    return migration_url


def _run_alembic(*args: str, database_url: str) -> subprocess.CompletedProcess[str]:
    """Execute Alembic from the backend directory using DATABASE_URL."""
    assert _ALEMBIC_INI.is_file(), f"Missing Alembic config: {_ALEMBIC_INI}"

    env = os.environ.copy()
    env["DATABASE_URL"] = database_url
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=_BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def _reset_migration_schema(engine: Engine) -> None:
    """Drop only application and Alembic tables inside the dedicated migration DB."""
    with engine.begin() as conn:
        conn.execute(
            text(
                "DROP TABLE IF EXISTS bookings, events, users, alembic_version CASCADE"
            )
        )


def _clear_database_env_vars(monkeypatch: pytest.MonkeyPatch) -> None:
    for env_var in ("DATABASE_URL", "TEST_DATABASE_URL", "MIGRATION_TEST_DATABASE_URL"):
        monkeypatch.delenv(env_var, raising=False)


def test_get_migration_database_url_accepts_tdd_kata_migrations_test(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    url = "postgresql+psycopg://postgres:postgres@localhost:5432/tdd_kata_migrations_test"
    monkeypatch.setenv("MIGRATION_TEST_DATABASE_URL", url)

    assert _get_migration_database_url() == url


def test_get_migration_database_url_accepts_custom_migrations_test_suffix(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    url = "postgresql+psycopg://postgres:postgres@localhost:5432/events_migrations_test"
    monkeypatch.setenv("MIGRATION_TEST_DATABASE_URL", url)

    assert _get_migration_database_url() == url


def test_get_migration_database_url_rejects_tdd_kata_test(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    monkeypatch.setenv(
        "MIGRATION_TEST_DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@localhost:5432/tdd_kata_test",
    )

    with pytest.raises(RuntimeError, match="_migrations_test"):
        _get_migration_database_url()


def test_get_migration_database_url_rejects_ordinary_database_without_suffix(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    monkeypatch.setenv(
        "MIGRATION_TEST_DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@localhost:5432/tdd_kata_dev",
    )

    with pytest.raises(RuntimeError, match="_migrations_test"):
        _get_migration_database_url()


def test_get_migration_database_url_rejects_database_matching_database_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    shared_url = "postgresql+psycopg://postgres:postgres@localhost:5432/app_migrations_test"
    monkeypatch.setenv("DATABASE_URL", shared_url)
    monkeypatch.setenv("MIGRATION_TEST_DATABASE_URL", shared_url)

    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        _get_migration_database_url()


def test_get_migration_database_url_rejects_database_matching_test_database_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    shared_url = "postgresql+psycopg://postgres:postgres@localhost:5432/ci_migrations_test"
    monkeypatch.setenv("TEST_DATABASE_URL", shared_url)
    monkeypatch.setenv("MIGRATION_TEST_DATABASE_URL", shared_url)

    with pytest.raises(RuntimeError, match="TEST_DATABASE_URL"):
        _get_migration_database_url()


def test_get_migration_database_url_rejects_non_postgresql_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)
    monkeypatch.setenv(
        "MIGRATION_TEST_DATABASE_URL",
        "sqlite:///tdd_kata_migrations_test.db",
    )

    with pytest.raises(RuntimeError, match="PostgreSQL"):
        _get_migration_database_url()


def test_get_migration_database_url_rejects_missing_env_var(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_database_env_vars(monkeypatch)

    with pytest.raises(RuntimeError, match="MIGRATION_TEST_DATABASE_URL"):
        _get_migration_database_url()


def test_alembic_configuration_and_package_are_present() -> None:
    """Fail explicitly in RED until Alembic is installed and configured."""
    missing = _missing_alembic_prerequisites()
    assert not missing, "Alembic prerequisites missing: " + "; ".join(missing)


@pytest.fixture()
def migration_db() -> Generator[tuple[Engine, str], None, None]:
    """Provide a clean, dedicated PostgreSQL database upgraded to Alembic head."""
    missing = _missing_alembic_prerequisites()
    if missing:
        pytest.skip("Alembic prerequisites missing: " + "; ".join(missing))

    database_url = _get_migration_database_url()
    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        _reset_migration_schema(engine)
        upgrade_result = _run_alembic("upgrade", "head", database_url=database_url)
        assert upgrade_result.returncode == 0, (
            f"alembic upgrade head failed:\nSTDOUT:\n{upgrade_result.stdout}\n"
            f"STDERR:\n{upgrade_result.stderr}"
        )
        yield engine, database_url
    finally:
        try:
            _reset_migration_schema(engine)
        finally:
            engine.dispose()


def test_alembic_upgrade_creates_all_expected_tables(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db
    tables = set(inspect(engine).get_table_names())
    assert {"users", "events", "bookings", "alembic_version"}.issubset(tables)


def test_all_tables_have_non_nullable_uuid_primary_keys(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db
    inspector = inspect(engine)

    for table_name in ("users", "events", "bookings"):
        pk = inspector.get_pk_constraint(table_name)
        assert pk["constrained_columns"] == ["id"]

    with engine.connect() as conn:
        rows = conn.execute(
            text(
                """
                SELECT table_name, data_type, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND column_name = 'id'
                  AND table_name IN ('users', 'events', 'bookings')
                """
            )
        ).mappings()
        by_table = {row["table_name"]: row for row in rows}

    assert set(by_table.keys()) == {"users", "events", "bookings"}
    for table_name, col in by_table.items():
        assert col["data_type"] == "uuid", f"{table_name}.id should be uuid"
        assert col["is_nullable"] == "NO", f"{table_name}.id should be NOT NULL"


def test_bookings_foreign_keys_and_cascade_on_delete_exist(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db
    fks = inspect(engine).get_foreign_keys("bookings")

    by_column = {tuple(fk["constrained_columns"]): fk for fk in fks}
    assert ("user_id",) in by_column
    assert by_column[("user_id",)]["referred_table"] == "users"
    assert by_column[("user_id",)]["referred_columns"] == ["id"]
    assert by_column[("user_id",)]["options"].get("ondelete") == "CASCADE"

    assert ("event_id",) in by_column
    assert by_column[("event_id",)]["referred_table"] == "events"
    assert by_column[("event_id",)]["referred_columns"] == ["id"]
    assert by_column[("event_id",)]["options"].get("ondelete") == "CASCADE"


def test_unique_constraints_and_indexes_exist(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db
    inspector = inspect(engine)

    # users.email must enforce uniqueness.
    user_uniques = inspector.get_unique_constraints("users")
    user_indexes = inspector.get_indexes("users")
    has_unique_email = any(
        uc["column_names"] == ["email"] for uc in user_uniques
    ) or any(
        idx.get("unique") and idx["column_names"] == ["email"] for idx in user_indexes
    )
    assert has_unique_email

    # bookings must index user_id and event_id foreign keys.
    booking_indexes = inspector.get_indexes("bookings")
    booking_indexed_cols = {tuple(idx["column_names"]) for idx in booking_indexes}
    assert ("user_id",) in booking_indexed_cols
    assert ("event_id",) in booking_indexed_cols

    # events must enforce case-insensitive code uniqueness via functional index uq_events_code_lower.
    with engine.connect() as conn:
        index_def = conn.execute(
            text(
                """
                SELECT indexdef
                FROM pg_indexes
                WHERE schemaname = 'public'
                  AND tablename = 'events'
                  AND indexname = 'uq_events_code_lower'
                """
            )
        ).scalar_one_or_none()

    assert index_def is not None
    assert "UNIQUE INDEX" in index_def.upper()
    assert "lower(" in index_def.lower()


def test_check_constraints_are_present(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db
    inspector = inspect(engine)

    event_checks = {
        chk["name"]: chk["sqltext"]
        for chk in inspector.get_check_constraints("events")
    }
    assert "ck_events_ticket_price_non_negative" in event_checks
    assert "ck_events_available_seats_non_negative" in event_checks

    booking_checks = {
        chk["name"]: chk["sqltext"]
        for chk in inspector.get_check_constraints("bookings")
    }
    assert "ck_bookings_tickets_positive" in booking_checks
    assert "ck_bookings_total_price_non_negative" in booking_checks
    assert "ck_bookings_status_valid" in booking_checks


def test_monetary_numeric_and_timestamp_column_types(
    migration_db: tuple[Engine, str],
) -> None:
    engine, _ = migration_db

    with engine.connect() as conn:
        rows = conn.execute(
            text(
                """
                SELECT table_name, column_name, data_type, numeric_precision, numeric_scale
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND (
                    (table_name = 'events' AND column_name IN ('ticket_price', 'date_time'))
                    OR (table_name = 'bookings' AND column_name IN ('total_price', 'created_at'))
                  )
                """
            )
        ).mappings()
        cols = {(row["table_name"], row["column_name"]): row for row in rows}

    for key in (("events", "ticket_price"), ("bookings", "total_price")):
        assert key in cols
        assert cols[key]["data_type"] == "numeric"
        assert cols[key]["numeric_precision"] == 10
        assert cols[key]["numeric_scale"] == 2

    for key in (("events", "date_time"), ("bookings", "created_at")):
        assert key in cols
        assert cols[key]["data_type"] == "timestamp with time zone"


def test_alembic_current_reports_head_revision(
    migration_db: tuple[Engine, str],
) -> None:
    engine, database_url = migration_db

    heads_result = _run_alembic("heads", database_url=database_url)
    assert heads_result.returncode == 0, heads_result.stderr
    head_revision = heads_result.stdout.strip().split()[0]

    current_result = _run_alembic("current", database_url=database_url)
    assert current_result.returncode == 0, current_result.stderr
    assert head_revision in current_result.stdout

    with engine.connect() as conn:
        db_revision = conn.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar_one()
    assert db_revision == head_revision


def test_alembic_downgrade_and_reupgrade_restores_schema(
    migration_db: tuple[Engine, str],
) -> None:
    engine, database_url = migration_db

    downgrade_result = _run_alembic("downgrade", "-1", database_url=database_url)
    assert downgrade_result.returncode == 0, (
        f"alembic downgrade -1 failed:\nSTDOUT:\n{downgrade_result.stdout}\n"
        f"STDERR:\n{downgrade_result.stderr}"
    )

    tables_after_downgrade = set(inspect(engine).get_table_names())
    assert "users" not in tables_after_downgrade
    assert "events" not in tables_after_downgrade
    assert "bookings" not in tables_after_downgrade

    reupgrade_result = _run_alembic("upgrade", "head", database_url=database_url)
    assert reupgrade_result.returncode == 0, (
        f"re-running alembic upgrade head failed:\nSTDOUT:\n{reupgrade_result.stdout}\n"
        f"STDERR:\n{reupgrade_result.stderr}"
    )

    tables_after_reupgrade = set(inspect(engine).get_table_names())
    assert {"users", "events", "bookings", "alembic_version"}.issubset(
        tables_after_reupgrade
    )
