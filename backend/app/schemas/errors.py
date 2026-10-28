from pydantic import BaseModel


class ErrorObject(BaseModel):
    code: str
    message: str
    details: list[dict] = []


class ErrorResponse(BaseModel):
    error: ErrorObject
