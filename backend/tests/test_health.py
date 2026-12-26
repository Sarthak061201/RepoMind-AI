from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.main import app

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as session:
        yield session


async def test_root(client: AsyncClient) -> None:
    response = await client.get("/")
    assert response.status_code == 200
    assert response.json() == {
        "name": "RepoMind AI",
        "version": "0.1.0",
        "status": "running",
    }


async def test_health(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "repomind-backend",
        "version": "0.1.0",
    }


async def test_unknown_route(client: AsyncClient) -> None:
    response = await client.get("/missing")
    assert response.status_code == 404


async def test_frontend_origin(client: AsyncClient) -> None:
    response = await client.get("/", headers={"Origin": settings.frontend_url})
    assert response.headers["access-control-allow-origin"] == settings.frontend_url


async def test_untrusted_origin(client: AsyncClient) -> None:
    headers = {"Origin": "https://untrusted.example"}
    response = await client.get("/", headers=headers)
    assert "access-control-allow-origin" not in response.headers
    headers["Access-Control-Request-Method"] = "GET"
    response = await client.options("/", headers=headers)
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
