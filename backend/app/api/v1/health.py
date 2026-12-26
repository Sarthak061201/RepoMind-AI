from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.config import settings

router = APIRouter()


class Health(BaseModel):
    status: Literal["healthy"] = "healthy"
    service: Literal["repomind-backend"] = "repomind-backend"
    version: str


@router.get("/health")
def health() -> Health:
    return Health(version=settings.app_version)
