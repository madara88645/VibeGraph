"""Pydantic request/response models for the VibeGraph API."""

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationInfo, field_validator

from app.ai_models import DEFAULT_OPENROUTER_MODEL
from app.utils.sanitize import sanitize_llm_input

MAX_FILE_PATH_LENGTH = 1000
MAX_NODE_ID_LENGTH = 255
MAX_PROJECT_CONTEXT_LENGTH = 4000
MAX_QUESTION_LENGTH = 2000
MAX_CONTENT_LENGTH = 4000
MAX_HISTORY_LENGTH = 100
MAX_MODEL_NAME_LENGTH = 120
MODEL_EXAMPLE = DEFAULT_OPENROUTER_MODEL


def _normalize_model_name(value: str | None) -> str | None:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return value


class ExplainRequest(BaseModel):
    file_path: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    node_id: str = Field(max_length=MAX_NODE_ID_LENGTH)
    language: str | None = Field(default=None, max_length=40)
    start_line: int | None = Field(default=None, ge=1)
    end_line: int | None = Field(default=None, ge=1)
    level: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    model: str | None = Field(default=None, max_length=MAX_MODEL_NAME_LENGTH)
    callers: list[str] = Field(default_factory=list, max_length=100)
    callees: list[str] = Field(default_factory=list, max_length=100)
    neighbors: list[str] = Field(default_factory=list, max_length=200)

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "file_path": "my_project/app.py",
                    "node_id": "main",
                    "level": "beginner",
                    "model": MODEL_EXAMPLE,
                }
            ]
        }
    }

    @field_validator("model", mode="before")
    @classmethod
    def normalize_model(cls, value: str | None) -> str | None:
        return _normalize_model_name(value)

    @field_validator("node_id", "file_path", mode="before", check_fields=False)
    @classmethod
    def sanitize_explain_identifiers(
        cls, value: str | None, info: ValidationInfo
    ) -> str | None:
        if isinstance(value, str):
            max_length = (
                MAX_NODE_ID_LENGTH
                if info.field_name == "node_id"
                else MAX_FILE_PATH_LENGTH
            )
            if len(value) > max_length:
                raise ValueError(f"String should have at most {max_length} characters")
            return sanitize_llm_input(value, max_length=max_length, truncate=False)
        return value

    @field_validator("callers", "callees", "neighbors")
    @classmethod
    def validate_explain_node_context_lists(cls, values: list[str]) -> list[str]:
        sanitized_values = []
        for value in values:
            if not isinstance(value, str):
                raise ValueError("context values must be strings")
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("context values must not be empty")
            if len(cleaned) > MAX_NODE_ID_LENGTH:
                raise ValueError(
                    f"context value length cannot exceed {MAX_NODE_ID_LENGTH}"
                )
            sanitized_values.append(
                sanitize_llm_input(
                    cleaned, max_length=MAX_NODE_ID_LENGTH, truncate=False
                )
            )
        return sanitized_values


class SnippetRequest(BaseModel):
    file_path: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    node_id: str = Field(max_length=MAX_NODE_ID_LENGTH)
    language: str | None = Field(default=None, max_length=40)
    start_line: int | None = Field(default=None, ge=1)
    end_line: int | None = Field(default=None, ge=1)

    model_config = {
        "json_schema_extra": {
            "examples": [{"file_path": "my_project/app.py", "node_id": "main"}]
        }
    }

    @field_validator("node_id", "file_path", mode="before", check_fields=False)
    @classmethod
    def sanitize_snippet_identifiers(
        cls, value: str | None, info: ValidationInfo
    ) -> str | None:
        if isinstance(value, str):
            max_length = (
                MAX_NODE_ID_LENGTH
                if info.field_name == "node_id"
                else MAX_FILE_PATH_LENGTH
            )
            if len(value) > max_length:
                raise ValueError(f"String should have at most {max_length} characters")
            return sanitize_llm_input(value, max_length=max_length, truncate=False)
        return value


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=MAX_CONTENT_LENGTH)

    @field_validator("content", mode="before")
    @classmethod
    def sanitize_content(cls, value: str) -> str:
        if isinstance(value, str):
            if len(value) > MAX_CONTENT_LENGTH:
                raise ValueError(
                    f"String should have at most {MAX_CONTENT_LENGTH} characters"
                )
            return sanitize_llm_input(
                value, max_length=MAX_CONTENT_LENGTH, truncate=False
            )
        return value


class ChatRequest(BaseModel):
    node_id: str | None = Field(default=None, max_length=MAX_NODE_ID_LENGTH)
    file_path: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    language: str | None = Field(default=None, max_length=40)
    start_line: int | None = Field(default=None, ge=1)
    end_line: int | None = Field(default=None, ge=1)
    project_context: str | None = Field(
        default=None,
        max_length=MAX_PROJECT_CONTEXT_LENGTH,
    )
    question: str = Field(max_length=MAX_QUESTION_LENGTH)
    model: str | None = Field(default=None, max_length=MAX_MODEL_NAME_LENGTH)
    history: list[ChatMessage] = Field(
        default_factory=list,
        max_length=MAX_HISTORY_LENGTH,
    )
    callers: list[str] = Field(default_factory=list, max_length=100)
    callees: list[str] = Field(default_factory=list, max_length=100)
    neighbors: list[str] = Field(default_factory=list, max_length=200)

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "node_id": "main",
                    "file_path": "my_project/app.py",
                    "question": "What does this function do?",
                    "model": MODEL_EXAMPLE,
                    "history": [],
                }
            ]
        }
    }

    @field_validator("model", mode="before")
    @classmethod
    def normalize_model(cls, value: str | None) -> str | None:
        return _normalize_model_name(value)

    @field_validator("node_id", "file_path", mode="before", check_fields=False)
    @classmethod
    def sanitize_chat_identifiers(
        cls, value: str | None, info: ValidationInfo
    ) -> str | None:
        if isinstance(value, str):
            max_length = (
                MAX_NODE_ID_LENGTH
                if info.field_name == "node_id"
                else MAX_FILE_PATH_LENGTH
            )
            if len(value) > max_length:
                raise ValueError(f"String should have at most {max_length} characters")
            return sanitize_llm_input(value, max_length=max_length, truncate=False)
        return value

    @field_validator("question", mode="before")
    @classmethod
    def sanitize_question(cls, value: str) -> str:
        if isinstance(value, str):
            if len(value) > MAX_QUESTION_LENGTH:
                raise ValueError(
                    f"String should have at most {MAX_QUESTION_LENGTH} characters"
                )
            return sanitize_llm_input(
                value, max_length=MAX_QUESTION_LENGTH, truncate=False
            )
        return value

    @field_validator("project_context", mode="before")
    @classmethod
    def sanitize_project_context(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            if len(value) > MAX_PROJECT_CONTEXT_LENGTH:
                raise ValueError(
                    f"String should have at most {MAX_PROJECT_CONTEXT_LENGTH} characters"
                )
            return sanitize_llm_input(
                value, max_length=MAX_PROJECT_CONTEXT_LENGTH, truncate=False
            )
        return value

    @field_validator("callers", "callees", "neighbors")
    @classmethod
    def validate_chat_node_context_lists(cls, values: list[str]) -> list[str]:
        sanitized_values = []
        for value in values:
            if not isinstance(value, str):
                raise ValueError("context values must be strings")
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("context values must not be empty")
            if len(cleaned) > MAX_NODE_ID_LENGTH:
                raise ValueError(
                    f"context value length cannot exceed {MAX_NODE_ID_LENGTH}"
                )
            sanitized_values.append(
                sanitize_llm_input(
                    cleaned, max_length=MAX_NODE_ID_LENGTH, truncate=False
                )
            )
        return sanitized_values


class LearningPathRequest(BaseModel):
    # Preserve the original API contract for clients predating this flag.
    # The workspace explicitly opts out until the user requests a revision.
    refine: bool = True
    file_path: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    selected_file: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    nodes: list[dict[str, Any]] = Field(default_factory=list, max_length=5000)
    edges: list[dict[str, Any]] = Field(default_factory=list, max_length=20000)
    model: str | None = Field(default=None, max_length=MAX_MODEL_NAME_LENGTH)

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "file_path": "my_project/app.py",
                    "model": MODEL_EXAMPLE,
                }
            ]
        }
    }

    @field_validator("model", mode="before")
    @classmethod
    def normalize_model(cls, value: str | None) -> str | None:
        return _normalize_model_name(value)

    @field_validator("file_path", "selected_file", mode="before", check_fields=False)
    @classmethod
    def sanitize_learning_identifiers(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            if len(value) > MAX_FILE_PATH_LENGTH:
                raise ValueError(
                    f"String should have at most {MAX_FILE_PATH_LENGTH} characters"
                )
            return sanitize_llm_input(
                value, max_length=MAX_FILE_PATH_LENGTH, truncate=False
            )
        return value


class GhostNarrateRequest(BaseModel):
    node_id: str = Field(max_length=MAX_NODE_ID_LENGTH)
    file_path: str | None = Field(default=None, max_length=MAX_FILE_PATH_LENGTH)
    language: str | None = Field(default=None, max_length=40)
    start_line: int | None = Field(default=None, ge=1)
    end_line: int | None = Field(default=None, ge=1)
    previous_node_id: str | None = Field(
        default=None,
        max_length=MAX_NODE_ID_LENGTH,
    )
    strategy: str = Field(default="smart", max_length=50)
    model: str | None = Field(default=None, max_length=MAX_MODEL_NAME_LENGTH)
    context_nodes: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("context_nodes")
    @classmethod
    def validate_context_nodes(cls, v: list[str]) -> list[str]:
        sanitized_values = []
        for node in v:
            cleaned = node.strip()
            if not cleaned:
                raise ValueError("context node must not be empty")
            if len(cleaned) > MAX_NODE_ID_LENGTH:
                raise ValueError(
                    f"context node length cannot exceed {MAX_NODE_ID_LENGTH}"
                )
            sanitized_values.append(
                sanitize_llm_input(
                    cleaned, max_length=MAX_NODE_ID_LENGTH, truncate=False
                )
            )
        return sanitized_values

    @field_validator("strategy", mode="before")
    @classmethod
    def sanitize_strategy(cls, value: str) -> str:
        if isinstance(value, str):
            if len(value) > 50:
                raise ValueError("String should have at most 50 characters")
            return sanitize_llm_input(value, max_length=50, truncate=False)
        return value

    @field_validator("model", mode="before")
    @classmethod
    def normalize_model(cls, value: str | None) -> str | None:
        return _normalize_model_name(value)

    @field_validator(
        "node_id", "file_path", "previous_node_id", mode="before", check_fields=False
    )
    @classmethod
    def sanitize_ghost_identifiers(
        cls, value: str | None, info: ValidationInfo
    ) -> str | None:
        if isinstance(value, str):
            max_length = (
                MAX_FILE_PATH_LENGTH
                if info.field_name == "file_path"
                else MAX_NODE_ID_LENGTH
            )
            if len(value) > max_length:
                raise ValueError(f"String should have at most {max_length} characters")
            return sanitize_llm_input(value, max_length=max_length, truncate=False)
        return value


class ExplanationDetail(BaseModel):
    analogy: str
    technical: str
    key_takeaway: str
    is_error: bool | None = None


class ExplainResponse(BaseModel):
    node_id: str
    explanation: ExplanationDetail
    snippet: str


class SnippetResponse(BaseModel):
    node_id: str
    snippet: str
    file_path: str | None
    language: str | None = None
    start_line: int | None
    end_line: int | None
    full_source: str | None


class ChatResponse(BaseModel):
    node_id: str | None
    answer: str


class LearningStep(BaseModel):
    step: int
    node_id: str
    reason: str
    node_name: str | None = None
    file_path: str | None = None
    score: float | None = None
    signals: dict[str, Any] | None = None


class LearningPathResponse(BaseModel):
    file_path: str | None = None
    selected_file: str | None = None
    steps: list[LearningStep]


class GraphExportMeta(BaseModel):
    truncated: bool
    total_nodes: int
    total_edges: int
    kept_nodes: int
    kept_edges: int
    budget: int | None = None


class UploadResponse(BaseModel):
    name: str | None = None
    nodes: list[dict[str, Any]]
    edges: list[dict[str, Any]]
    meta: GraphExportMeta | None = None
    file_dependencies: list[dict[str, Any]] | None = None
    project_context: str | None = None
    warnings: list[str] | None = None
