import os
import sys
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool
from sqlalchemy.schema import CreateSchema, DropSchema

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@contextmanager
def isolated_postgres_schema(url):
    """Cria e remove somente um schema exclusivo para esta execução de teste."""
    from app.db import normalize_url

    parsed = make_url(normalize_url(url))
    if parsed.get_backend_name() != "postgresql":
        raise ValueError("TEST_DATABASE_URL deve apontar para PostgreSQL ou SQLite")
    name = f"sma_test_{uuid4().hex}"
    admin = create_engine(parsed, poolclass=NullPool)
    created = False
    try:
        # Sem IF NOT EXISTS: uma colisão nunca autoriza apagar um schema existente.
        with admin.begin() as connection:
            connection.execute(CreateSchema(name))
        created = True
        scoped = parsed.update_query_dict({"options": f"-csearch_path={name}"})
        yield scoped.render_as_string(hide_password=False), name
    finally:
        try:
            if created:
                with admin.begin() as connection:
                    connection.execute(DropSchema(name, cascade=True))
        finally:
            admin.dispose()


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """Cliente HTTP com SQLite temporário ou schema PostgreSQL exclusivo por teste."""
    requested = os.environ.get("TEST_DATABASE_URL")
    from app import config, db

    if requested and not requested.startswith(("sqlite:", "sqlite+")):
        with isolated_postgres_schema(requested) as (url, _schema):
            yield from _client_for_url(url, monkeypatch, config, db)
    else:
        # Mesmo uma URL SQLite fornecida aponta para um arquivo temporário novo.
        # Nunca remover tabelas do arquivo indicado pelo ambiente do usuário.
        if requested:
            parsed = make_url(requested)
            if parsed.get_backend_name() != "sqlite":
                raise ValueError("TEST_DATABASE_URL deve apontar para PostgreSQL ou SQLite")
            url = parsed.set(database=str(tmp_path / "test.db")).render_as_string(hide_password=False)
        else:
            url = f"sqlite:///{tmp_path / 'test.db'}"
        yield from _client_for_url(url, monkeypatch, config, db)


def _client_for_url(url, monkeypatch, config, db):
    monkeypatch.setenv("DATABASE_URL", url)
    config.get_settings.cache_clear()
    db.reset_engine()
    from app.models import Base

    try:
        Base.metadata.create_all(db.get_engine())
        from fastapi.testclient import TestClient
        from app.main import app

        with TestClient(app) as c:
            yield c
    finally:
        db.reset_engine()
