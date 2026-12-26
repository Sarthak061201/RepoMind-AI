from typing import Literal

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.api.v1.health import router
from app.core.config import settings

development = settings.app_env == "development"
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    debug=development and settings.debug,
    openapi_url="/openapi.json" if development else None,
    redoc_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["GET"],
)
app.include_router(router, prefix="/api/v1")


class ProjectInfo(BaseModel):
    name: str
    version: str
    status: Literal["running"] = "running"


@app.get("/")
def project_info() -> ProjectInfo:
    return ProjectInfo(name=settings.app_name, version=settings.app_version)


if __name__ == "__main__":
    uvicorn.run(
        app,
        host=settings.backend_host,
        port=settings.backend_port,
        log_level=settings.log_level.lower(),
    )
