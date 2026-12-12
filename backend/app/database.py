"""SQLAlchemy database configuration and FastAPI session dependency."""

import os
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models."""


def get_database_url() -> str:
    """Return the configured runtime database URL from the environment."""
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL environment variable is not set.")
    return database_url


# Cache engine and session factory lazily instead of initializing at import time
# so importing app modules in tests works without DATABASE_URL when get_db is overridden.
@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Create and cache the shared SQLAlchemy engine."""
    return create_engine(get_database_url(), pool_pre_ping=True)


@lru_cache(maxsize=1)
def get_session_factory() -> sessionmaker[Session]:
    """Create and cache the SQLAlchemy session factory."""
    return sessionmaker(bind=get_engine(), autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and close it on completion."""
    session_factory = get_session_factory()
    with session_factory() as session:
        yield session
