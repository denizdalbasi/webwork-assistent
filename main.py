from dataclasses import asdict

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# --- PDF Reading, Question Extraction, & PDF Generation ---
from system.pdf_extractor.pdf_builder import (
    build_pdf_with_visual,
    build_question_pages_pdf,
)
from system.pdf_extractor.pdf_parser import extract_text, render_page_png
from system.pdf_extractor.question_finder import (
    find_question_pages,
    find_questions,
)

# --- Leaderboard and Question Statistics ---
from system.leaderboard_api import router as leaderboard_router
from system.statistics import StatisticsService

app = FastAPI()
app.include_router(leaderboard_router)
stats_service = StatisticsService()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "status": "ok",
        "endpoints": ["/extract-questions", "/statistics", "/statistics/completions"],
    }


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)


@app.post("/extract-questions")
async def extract_questions_endpoint(file: UploadFile = File(...)):
    pdf_bytes = await file.read()
    question_pages = find_question_pages(pdf_bytes)
    questions = find_questions(extract_text(pdf_bytes))
    pdf_stream = build_question_pages_pdf(
        pdf_bytes,
        question_pages,
        fallback_questions=questions,
    )
    return Response(
        content=pdf_stream.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="practice_questions.pdf"'},
    )


class CompletionPayload(BaseModel):
    user_id: str
    question_id: str
    attempts: int = Field(ge=1)
    time_spent: float = Field(ge=0.0)


@app.post("/statistics/completions")
def record_completion(payload: CompletionPayload):
    try:
        recorded = stats_service.record_completion(
            user_id=payload.user_id,
            question_id=payload.question_id,
            attempts=payload.attempts,
            time_spent=payload.time_spent,
        )
        return {"recorded": recorded}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/statistics")
def get_statistics():
    stats = stats_service.get_statistics()
    homeworks = stats_service.get_statistics_by_homework()
    return {
        "questions": [asdict(q) for q in stats],
        "homeworks": [asdict(h) for h in homeworks],
    }

@app.middleware("http")
async def allow_private_network(request, call_next):
    response = await call_next(request)
    if request.headers.get("access-control-request-private-network") == "true":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


class CalcEvalPayload(BaseModel):
    expression: str


@app.post("/calculator/eval")
def eval_expression(payload: CalcEvalPayload):
    # Add your safe math evaluation logic here if needed
    return {"expression": payload.expression}