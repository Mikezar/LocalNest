"""LocalNest's rules for which Hugging Face models are suitable."""

from dataclasses import dataclass

ALLOWED_LICENSES = ("apache-2.0", "mit")
EMBEDDING_PIPELINES = ("sentence-similarity", "feature-extraction")

MAX_PARAMETERS = 600_000_000
MAX_MODEL_BYTES = 2_500_000_000
MIN_MAX_TOKENS = 64


@dataclass(frozen=True)
class ModelFacts:
    """What LocalNest needs to know about a Hub model, read without downloading its weights."""

    name: str
    revision: str
    library_name: str | None
    pipeline_tag: str | None
    license: str | None
    gated: bool
    custom_code: bool
    size_bytes: int
    dimensions: int
    max_tokens: int
    languages: list[str]
    query_prefix: str | None
    document_prefix: str | None


def validate(facts: ModelFacts) -> list[str]:
    """Validates the model facts and return a list of issues."""
    found: list[str] = []

    if facts.library_name != "sentence-transformers":
        found.append("It is not a sentence-transformers model.")

    if facts.pipeline_tag not in EMBEDDING_PIPELINES:
        found.append(
            f"It does not produce embeddings (its task is {facts.pipeline_tag or 'unknown'})."
        )
    if facts.license not in ALLOWED_LICENSES:
        allowed = " or ".join(ALLOWED_LICENSES)
        found.append(f"Its licence ({facts.license or 'none given'}) is not {allowed}.")

    if facts.gated:
        found.append("It requires accepting terms on Hugging Face before downloading.")

    if facts.custom_code:
        found.append("It runs its own code when loaded.")

    if facts.size_bytes > MAX_MODEL_BYTES:
        found.append(
            f"It is too large to run well on a CPU ({facts.size_bytes / 1e9:.1f} GB, "
            f"the limit is {MAX_MODEL_BYTES / 1e9:.1f} GB)."
        )

    if facts.library_name == "sentence-transformers" and not facts.gated:
        if facts.dimensions == 0 or facts.max_tokens == 0:
            found.append("Its sentence-transformers configuration doesn't give its vector size.")

        elif facts.max_tokens < MIN_MAX_TOKENS:
            found.append(f"It accepts only {facts.max_tokens} tokens per chunk.")
    return found
