from dataclasses import dataclass

MIN_CHUNK_TOKENS = 64


@dataclass(frozen=True)
class EmbeddingModel:
    id: str
    display_name: str
    dimensions: int
    max_tokens: int
    languages: list[str]


EMBEDDING_MODELS: list[EmbeddingModel] = [
    EmbeddingModel(
        id="sentence-transformers/all-MiniLM-L6-v2",
        display_name="all-MiniLM-L6-v2",
        dimensions=384,
        max_tokens=256,
        languages=["en"],
    )
]


def get_embedding_model_by_id(model_id: str) -> EmbeddingModel | None:
    for model in EMBEDDING_MODELS:
        if model.id == model_id:
            return model
    return None
