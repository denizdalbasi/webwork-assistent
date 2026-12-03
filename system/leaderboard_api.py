"""API routes for enrolling, recording activity, and reading assignment standings."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from system.leaderboard import Leaderboard

router = APIRouter(prefix="/leaderboard")
store = Leaderboard()
bearer = HTTPBearer(auto_error=False)
ID_PATTERN = r"^[0-9a-f]{64}$"
Identifier = Annotated[str, Field(pattern=ID_PATTERN)]


def get_token(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    if credentials is None or len(credentials.credentials) != 43:
        raise HTTPException(status_code=401, detail="Join the leaderboard first.")
    return credentials.credentials


Token = Annotated[str, Depends(get_token)]


class Enrollment(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_]{3,20}$")


class Activity(BaseModel):
    assignment: Identifier
    question: Identifier
    session: str = Field(pattern=r"^[0-9a-f-]{36}$")
    milliseconds: int = Field(ge=0, le=2_147_483_647)
    attempts: int = Field(ge=0, le=100_000)
    completed: bool


@router.post("/members", status_code=201)
def join(payload: Enrollment):
    try:
        return {"username": payload.username, "token": store.join(payload.username)}
    except sqlite3.IntegrityError as error:
        raise HTTPException(status_code=409, detail="That username is already taken.") from error


@router.delete("/members/me", status_code=204)
def leave(token: Token):
    store.leave(token)
    return Response(status_code=204)


@router.put("/activity", status_code=204)
def record(payload: Activity, token: Token):
    if not store.record(token, **payload.model_dump()):
        raise HTTPException(status_code=401, detail="This leaderboard membership has expired.")
    return Response(status_code=204)


@router.get("/assignments/{assignment}")
def standings(assignment: Annotated[str, Path(pattern=ID_PATTERN)], token: Token):
    rows = store.standings(token, assignment)
    if rows is None:
        raise HTTPException(status_code=401, detail="This leaderboard membership has expired.")
    return {"rows": rows}
