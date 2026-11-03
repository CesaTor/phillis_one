"""Machine-scope Second Brain root routes: read, validate and set this PC's organization folder.

The setting lives outside every profile (``<install root>/second-brain.yaml``), so these routes
carry no profile in the body; the worker runs under the dashboard profile's config scope, which
is where the launch home (and therefore the install root) resolves.
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from hermes_cli.second_brain import SecondBrainError, resolve_root, set_root, validate_root
from hermes_cli.web_routers._common import config_scoped_to_thread

_log = logging.getLogger("hermes_cli.web_server")

router = APIRouter()


class RootBody(BaseModel):
    root: str
    operator: Optional[str] = None


def _payload(path, *, deep: bool = True) -> dict:
    if path is None:
        return {"root": None, "ok": False, "problems": ["No second-brain root is set."], "warnings": []}
    check = validate_root(path, deep=deep)
    return {
        "root": str(check.path),
        "ok": check.ok,
        "problems": list(check.problems),
        "warnings": list(check.warnings),
    }


@router.get("/api/second-brain/root")
async def get_root():
    def read() -> dict:
        try:
            return _payload(resolve_root(), deep=False)
        except SecondBrainError as exc:
            return {"root": None, "ok": False, "problems": [str(exc)], "warnings": []}

    return await config_scoped_to_thread(None, read)


@router.post("/api/second-brain/root")
async def write_root(body: RootBody):
    try:
        check = await config_scoped_to_thread(None, lambda: set_root(body.root, operator=body.operator))
    except SecondBrainError as exc:
        raise HTTPException(status_code=400, detail=str(exc).replace("\n", " ")) from exc
    return {"root": str(check.path), "ok": True, "problems": [], "warnings": list(check.warnings)}
