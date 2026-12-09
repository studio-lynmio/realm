"""Database connection and pooling utilities for workflow engine."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DEFAULT_DATABASE_URL = (
    "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_dev"
)


def get_db_url(override: str | None = None) -> str:
    """Returns database URL from argument, TEST_DATABASE_URL, or DATABASE_URL."""
    if override:
        return override
    return (
        os.environ.get("TEST_DATABASE_URL")
        or os.environ.get("DATABASE_URL")
        or DEFAULT_DATABASE_URL
    )


def get_connection(
    dsn: str | None = None,
    *,
    autocommit: bool = False,
) -> psycopg.Connection[dict[str, Any]]:
    """Opens a synchronous psycopg connection with dict_row factory."""
    url = get_db_url(dsn)
    return psycopg.connect(url, row_factory=dict_row, autocommit=autocommit)


def create_pool(
    dsn: str | None = None,
    *,
    min_size: int = 1,
    max_size: int = 10,
) -> ConnectionPool:
    """Creates a psycopg ConnectionPool configured with dict_row."""
    url = get_db_url(dsn)
    return ConnectionPool(
        conninfo=url,
        min_size=min_size,
        max_size=max_size,
        kwargs={"row_factory": dict_row},
        open=True,
    )


async def listen_for_events(
    dsn: str | None = None,
    channel: str = "workflow_events",
    timeout_sec: float = 2.0,
) -> AsyncIterator[str]:
    """Async generator yielding notification payloads on the specified PostgreSQL channel.

    Yields empty string or timeout signal when timeout expires without notification.
    """
    url = get_db_url(dsn)
    async with await psycopg.AsyncConnection.connect(
        url, autocommit=True
    ) as conn:
        await conn.execute(f"LISTEN {channel}")
        gen = conn.notifies()
        while True:
            try:
                # wait for next notify with timeout
                import asyncio

                notify = await asyncio.wait_for(
                    anext(gen), timeout=timeout_sec
                )
                yield notify.payload
            except TimeoutError:
                yield ""
            except (asyncio.CancelledError, GeneratorExit):
                break
