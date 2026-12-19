"""Protege bancos existentes contra a preparação e limpeza da fixture HTTP."""
import os
import sqlite3

import pytest
from sqlalchemy import create_engine, text

from conftest import isolated_postgres_schema


def test_sqlite_explicito_nao_altera_arquivo_original(tmp_path, monkeypatch, request):
    original = tmp_path / "original.db"
    with sqlite3.connect(original) as connection:
        connection.execute("CREATE TABLE sentinel (value TEXT)")
        connection.execute("INSERT INTO sentinel VALUES ('preservado')")
    monkeypatch.setenv("TEST_DATABASE_URL", f"sqlite:///{original}")

    client = request.getfixturevalue("client")
    assert client.get("/api/v1/health").status_code == 200
    from app.db import get_engine

    assert get_engine().url.database != str(original)
    with sqlite3.connect(original) as connection:
        assert connection.execute("SELECT value FROM sentinel").fetchone() == ("preservado",)


@pytest.fixture()
def outro_schema_postgres():
    url = os.environ.get("TEST_DATABASE_URL", "")
    if not url.startswith(("postgresql:", "postgresql+", "postgres:")):
        pytest.skip("requer TEST_DATABASE_URL PostgreSQL isolado")
    with isolated_postgres_schema(url) as (scoped_url, name):
        engine = create_engine(scoped_url)
        try:
            with engine.begin() as connection:
                connection.execute(text("CREATE TABLE sentinel (value TEXT NOT NULL)"))
                connection.execute(text("INSERT INTO sentinel VALUES ('preservado')"))
            yield engine, name
            # O cliente é encerrado antes desta fixture; seu descarte não pode tocar neste schema.
            with engine.connect() as connection:
                assert connection.execute(text("SELECT value FROM sentinel")).scalar_one() == "preservado"
        finally:
            engine.dispose()


def test_fixture_postgres_usa_schema_proprio(outro_schema_postgres, client):
    from app.db import get_engine

    _, other_name = outro_schema_postgres
    assert client.get("/api/v1/health").status_code == 200
    with get_engine().connect() as connection:
        name = connection.execute(text("SELECT current_schema()")).scalar_one()
    assert name.startswith("sma_test_")
    assert name != other_name


def test_schema_postgres_e_removido_sem_afetar_outro(outro_schema_postgres):
    engine, other_name = outro_schema_postgres
    url = os.environ["TEST_DATABASE_URL"]
    exists = text("SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = :name)")
    with isolated_postgres_schema(url) as (_scoped_url, name):
        assert name != other_name
        with engine.connect() as connection:
            assert connection.execute(exists, {"name": name}).scalar_one()
            assert connection.execute(text("SELECT value FROM sentinel")).scalar_one() == "preservado"
    with engine.connect() as connection:
        assert not connection.execute(exists, {"name": name}).scalar_one()
        assert connection.execute(exists, {"name": other_name}).scalar_one()
        assert connection.execute(text("SELECT value FROM sentinel")).scalar_one() == "preservado"
