from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from .. import evaluation
from ..schemas import EvalCaseCreate

router = APIRouter(prefix="/evaluation", tags=["evaluation"])


@router.get("/cases")
def list_cases() -> dict:
    return {"cases": evaluation.list_cases()}


@router.post("/cases", status_code=201)
def create_case(body: EvalCaseCreate) -> dict:
    try:
        return evaluation.create_case(body.query, body.expected_document_id, body.expect_refusal)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete("/cases/{case_id}")
def delete_case(case_id: str) -> dict:
    if not evaluation.delete_case(case_id):
        raise HTTPException(status_code=404, detail="Evaluation case not found")
    return {"deleted": True, "id": case_id}


@router.post("/run")
def run_evaluation() -> dict:
    try:
        return evaluation.run_evaluation()
    except evaluation.EmptyEvaluationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/runs")
def list_runs(limit: int = Query(default=20, ge=1, le=100)) -> dict:
    return {"runs": evaluation.list_runs(limit=limit)}
