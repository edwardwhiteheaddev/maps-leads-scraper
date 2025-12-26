import asyncio
import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field


WEB_INTERNAL_URL = os.getenv("WEB_INTERNAL_URL", "http://web:3000").rstrip("/")
WORKER_SHARED_SECRET = os.getenv("WORKER_SHARED_SECRET", "")


def _require_auth(authorization: Optional[str]) -> None:
    if not WORKER_SHARED_SECRET:
        raise HTTPException(status_code=500, detail="WORKER_SHARED_SECRET is not set")
    if authorization != f"Bearer {WORKER_SHARED_SECRET}":
        raise HTTPException(status_code=401, detail="Unauthorized")


class StartRunRequest(BaseModel):
    runId: str = Field(min_length=1)
    ownerKey: str = Field(min_length=1)
    userId: str = Field(min_length=1)
    storageMode: str = Field(default="cloud")
    config: Dict[str, Any]


@dataclass
class RunningProc:
    proc: asyncio.subprocess.Process


app = FastAPI()
_running: dict[str, RunningProc] = {}


@app.get("/health")
async def health():
    return {"ok": True}


@app.post("/runs/start")
async def start_run(
    req: StartRunRequest, authorization: Optional[str] = Header(default=None)
):
    _require_auth(authorization)

    if req.storageMode != "cloud":
        raise HTTPException(status_code=400, detail="worker only supports cloud mode")

    if req.runId in _running:
        return {"ok": True, "alreadyRunning": True}

    asyncio.create_task(_run_scraper(req))
    return {"ok": True}


@app.post("/runs/{run_id}/cancel")
async def cancel_run(run_id: str, authorization: Optional[str] = Header(default=None)):
    _require_auth(authorization)

    r = _running.get(run_id)
    if not r:
        return {"ok": True, "status": "not_running"}

    try:
        r.proc.terminate()
    except Exception:
        pass

    return {"ok": True, "status": "cancelling"}


async def _post_json(path: str, payload: dict) -> None:
    url = f"{WEB_INTERNAL_URL}{path}"
    headers = {"Authorization": f"Bearer {WORKER_SHARED_SECRET}"}
    async with httpx.AsyncClient(timeout=15.0) as client:
        await client.post(url, json=payload, headers=headers)


async def _run_scraper(req: StartRunRequest) -> None:
    run_id = req.runId
    owner_key = req.ownerKey

    scraper_path = Path(__file__).resolve().parents[1] / "scraper_runner.py"
    py = sys.executable

    stats: dict[str, int] = {"totalQueries": 0, "totalLeads": 0}
    json_output_path: Optional[str] = None

    try:
        proc = await asyncio.create_subprocess_exec(
            py,
            str(scraper_path),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env={**os.environ},
        )
        _running[run_id] = RunningProc(proc=proc)

        config = dict(req.config)
        config.update(
            {"run_id": run_id, "owner_key": owner_key, "storage_mode": "cloud"}
        )

        assert proc.stdin is not None
        proc.stdin.write((json.dumps(config) + "\n").encode("utf-8"))
        await proc.stdin.drain()
        proc.stdin.close()

        assert proc.stdout is not None
        while True:
            line = await proc.stdout.readline()
            if not line:
                break
            text = line.decode("utf-8", errors="replace").strip()
            if not text:
                continue

            try:
                evt = json.loads(text)
            except Exception:
                await _post_json(
                    f"/api/internal/runs/{run_id}/event",
                    {
                        "ownerKey": owner_key,
                        "event": "parse_error",
                        "payload": {"line": text[:500]},
                    },
                )
                continue

            event = str(evt.get("event") or "")
            payload = evt.get("payload") or {}

            if event == "run_stats":
                try:
                    stats["totalLeads"] = int(payload.get("leads") or 0)
                    stats["totalQueries"] = int(payload.get("queries") or 0)
                except Exception:
                    pass

            if event == "run_completed":
                # We'll handle completion via /complete so the web can persist to Turso.
                json_output_path = (
                    payload.get("json") if isinstance(payload, dict) else None
                )
                continue

            await _post_json(
                f"/api/internal/runs/{run_id}/event",
                {
                    "ownerKey": owner_key,
                    "event": event or "unknown",
                    "payload": payload if isinstance(payload, dict) else {},
                },
            )

        code = await proc.wait()

        if code != 0:
            err = "Scraper exited with non-zero code"
            await _post_json(
                f"/api/internal/runs/{run_id}/fail",
                {"ownerKey": owner_key, "userId": req.userId, "error": err},
            )
            return

        if not json_output_path:
            err = "No JSON output path returned by scraper"
            await _post_json(
                f"/api/internal/runs/{run_id}/fail",
                {"ownerKey": owner_key, "userId": req.userId, "error": err},
            )
            return

        # Read scraper JSON results and submit to web.
        json_path = Path(json_output_path)
        if not json_path.is_absolute():
            # scraper_runner writes relative paths under its CWD
            json_path = (Path.cwd() / json_path).resolve()

        leads = json.loads(json_path.read_text(encoding="utf-8"))
        if not isinstance(leads, list):
            leads = []

        await _post_json(
            f"/api/internal/runs/{run_id}/complete",
            {
                "ownerKey": owner_key,
                "userId": req.userId,
                "leads": leads,
                "stats": stats,
            },
        )
    except Exception as e:
        await _post_json(
            f"/api/internal/runs/{run_id}/fail",
            {"ownerKey": owner_key, "userId": req.userId, "error": str(e)},
        )
    finally:
        _running.pop(run_id, None)
        # Best-effort cleanup in worker container.
        try:
            run_dir = Path.cwd() / "runs" / owner_key / run_id
            if run_dir.exists():
                import shutil

                shutil.rmtree(run_dir, ignore_errors=True)
        except Exception:
            pass
