"""Shared pytest fixtures for FastAPI integration tests and isolated DB sessions."""

import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app import models as _models  # noqa: F401  # Register ORM models on Base.metadata.
from app.database import Base, get_db
from app.main import app


def get_test_database_url() -> str:
    """Return and validate the dedicated PostgreSQL URL for test execution."""
    # Require TEST_DATABASE_URL explicitly (never fall back to DATABASE_URL) so
    # integration tests cannot accidentally mutate a non-test database.
    test_database_url = os.getenv("TEST_DATABASE_URL")
    if not test_database_url:
        raise RuntimeError(
            "TEST_DATABASE_URL environment variable must be set to a dedicated PostgreSQL test database URL."
        )

    parsed_url = make_url(test_database_url)
    if parsed_url.get_backend_name() != "postgresql":
        raise RuntimeError(
            f"TEST_DATABASE_URL must use a PostgreSQL backend, got {parsed_url.get_backend_name()!r}."
        )

    return test_database_url


@pytest.fixture(scope="session")
def test_engine() -> Generator[Engine, None, None]:
    """Create a session-scoped SQLAlchemy engine shared across the test suite."""
    # Reuse one engine/pool across tests for speed; pool_pre_ping guards against
    # dropped connections during longer test runs.
    engine = create_engine(get_test_database_url(), pool_pre_ping=True)
    # Ensure ORM tables exist once per session; drop_all is omitted so pre-existing
    # tables in a dedicated test DB are left intact while rows roll back per test.
    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture()
def db_session(test_engine: Engine) -> Generator[Session, None, None]:
    """Provide a transaction-isolated SQLAlchemy session bound to FastAPI's get_db.

    Wraps each test in an outer database transaction and configures sessions to
    use SAVEPOINTs so commits inside endpoints stay reversible on teardown.
    """
    connection = test_engine.connect()
    transaction = connection.begin()

    # join_transaction_mode="create_savepoint" ensures session.commit() only
    # releases a nested SAVEPOINT rather than committing the outer transaction.
    # autoflush/autocommit match app.database.get_session_factory().
    test_session_factory = sessionmaker(
        bind=connection,
        join_transaction_mode="create_savepoint",
        autoflush=False,
        autocommit=False,
    )
    session = test_session_factory()

    def override_get_db() -> Generator[Session, None, None]:
        # Bind endpoint requests to the same connection (and outer transaction)
        # with a separate Session so test assertions query PostgreSQL directly
        # instead of reading stale objects from a shared identity map.
        with test_session_factory() as app_session:
            yield app_session

    # Preserve any pre-existing override rather than wiping all overrides on teardown.
    previous_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db

    try:
        yield session
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous_override

        session.close()
        # Guard against rolling back an outer transaction already closed by an error.
        if transaction.is_active:
            transaction.rollback()
        connection.close()


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    """Yield a FastAPI TestClient with lifespan startup/shutdown handling.

    Does not depend on db_session directly so non-database tests can use
    the HTTP client without requiring TEST_DATABASE_URL.
    """
    with TestClient(app) as test_client:
        yield test_client
