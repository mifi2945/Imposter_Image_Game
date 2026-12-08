from fastapi import APIRouter, Header, HTTPException, Query, status
from database import create_question as insert_question
from database import delete_question as remove_question
from database import get_questions as select_questions
from database import get_random_round_questions as select_round_questions
from objects.question import Question, QuestionCreate, RoundQuestion
from pydantic import BaseModel
from util.auth import AuthUser

class ErrorMessage(BaseModel):
    detail: str

router = APIRouter(
    prefix="/questions",
    tags=["questions"],
    responses={404: {"description": "Not found"}},
)

@router.post("/", 
    status_code=status.HTTP_201_CREATED,
    response_model=Question,
    responses={
        201: {"description": "Question created successfully"},
        400: {"model": ErrorMessage, "description": "Invalid request body or failed validation"},
        401: {"model": ErrorMessage, "description": "Unauthorized"},
        403: {"model": ErrorMessage, "description": "Operation forbidden"}})
async def create_question(
    question: QuestionCreate,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
):
    """
    Create a new question.
    """
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operation forbidden: Admin role required",
        )
    return await insert_question(question.category, question.question)
    

@router.get("/",
            response_model=list[Question],
            responses={200: {"description": "Questions retrieved successfully"},
                       401: {"model": ErrorMessage, "description": "Unauthorized"},
                       403: {"model": ErrorMessage, "description": "Operation forbidden"}})
async def get_questions(
    _user: AuthUser,
    category: str | None = None,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
):
    """
    Get all questions.
    """
    return await select_questions(category)


@router.delete("/{question_id}", 
               status_code=status.HTTP_204_NO_CONTENT,
               responses={
                       401: {"model": ErrorMessage, "description": "Unauthorized"},
                       403: {"model": ErrorMessage, "description": "Operation forbidden"},
                       404: {"model": ErrorMessage, "description": "Question not found"}})
async def delete_question(
    question_id: int,
    user: AuthUser,
    trace_id: str = Header(default=None, alias="X-Trace-ID"),
):
    """
    Delete a question by ID.
    """
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operation forbidden: Admin role required",
        )
    if not await remove_question(question_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question with ID {question_id} not found",
        )


@router.get("/round",
            response_model=RoundQuestion,
            responses={201: {"description": "Successful Response"},
                       401: {"model": ErrorMessage, "description": "Unauthorized"},
                       403: {"model": ErrorMessage, "description": "Operation forbidden"}})
async def get_question_for_round(
    user: AuthUser,
    exclude_ids: list[int] = Query(default=[]),
    trace_id: str = Header(default=None, alias="X-Trace-ID")):
    """
    Gets questions for a round.
    """
    if user.role not in ("admin", "service"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operation forbidden: Admin or service account required",
        )
    questions = await select_round_questions(exclude_ids)
    if questions is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No unused question pair is available")
    return questions
