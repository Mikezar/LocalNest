"""The module that connects to the Hugging Face Hub."""

import json
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from huggingface_hub import HfApi, hf_hub_download, snapshot_download, try_to_load_from_cache
from huggingface_hub.errors import (
    EntryNotFoundError,
    HfHubHTTPError,
    HFValidationError,
    OfflineModeIsEnabled,
    RepositoryNotFoundError,
)
from huggingface_hub.hf_api import ModelInfo, SafeTensorsInfo

from .errors import HubModelNotFoundError, HubUnavailableError
from .suitability import ALLOWED_LICENSES, EMBEDDING_PIPELINES, MAX_PARAMETERS, ModelFacts

LIBRARY = "sentence-transformers"

# What sentence-transformers loads besides the weights: configuration, tokenizer and vocabulary.
# The ONNX, OpenVINO, TensorFlow and Rust copies of the weights in many repos are never fetched.
MODEL_FILE_PATTERNS = ["*.json", "*.txt", "*.model"]
# A model counts as downloaded when these and one of the weight files are cached.
REQUIRED_FILES = ["modules.json", "config.json"]
WEIGHT_FILES = ["model.safetensors", "model.safetensors.index.json", "pytorch_model.bin"]

KNOWN_PROMPTS: dict[str, tuple[str | None, str | None]] = {
    "intfloat/e5-": ("query: ", "passage: "),
    "intfloat/multilingual-e5-": ("query: ", "passage: "),
    "BAAI/bge-small-en-v1.5": ("Represent this sentence for searching relevant passages: ", None),
    "BAAI/bge-base-en-v1.5": ("Represent this sentence for searching relevant passages: ", None),
    "BAAI/bge-large-en-v1.5": ("Represent this sentence for searching relevant passages: ", None),
}

PARAMETER_TYPE_SIZES: dict[str, int] = {
    "F64": 8,
    "I64": 8,
    "F32": 4,
    "I32": 4,
    "F16": 2,
    "BF16": 2,
    "I16": 2,
    "I8": 1,
    "U8": 1,
    "BOOL": 1,
}


@dataclass(frozen=True)
class HubSearchResult:
    name: str
    downloads: int
    likes: int
    license: str
    languages: list[str]
    size_bytes: int
    parameters: int | None


@contextmanager
def _translate_errors(name: str | None = None) -> Generator[None]:
    """Turns huggingface_hub and network errors into LocalNest's errors."""
    try:
        yield
    except (RepositoryNotFoundError, HFValidationError) as error:
        raise HubModelNotFoundError(name or "") from error
    except (HfHubHTTPError, httpx.TransportError, OfflineModeIsEnabled, OSError) as error:
        raise HubUnavailableError() from error


def search_models(query: str | None, language: str | None, limit: int) -> list[HubSearchResult]:
    """The most downloaded suitable models whose id contains `query`, for `language` if given."""
    found: dict[str, HubSearchResult] = {}

    with _translate_errors():
        for license_id in ALLOWED_LICENSES:
            tags = [LIBRARY, f"license:{license_id}"]

            if language:
                tags.append(language)

            models = HfApi().list_models(
                search=query or None,
                filter=tags,
                gated=False,
                num_parameters=f"max:{MAX_PARAMETERS}",
                sort="downloads",
                limit=limit,
                expand=["downloads", "likes", "tags", "safetensors", "pipeline_tag"],
            )
            for model in models:
                tags_of = model.tags or []
                if model.pipeline_tag not in EMBEDDING_PIPELINES or "custom_code" in tags_of:
                    continue
                found.setdefault(
                    model.id,
                    HubSearchResult(
                        name=model.id,
                        downloads=model.downloads or 0,
                        likes=model.likes or 0,
                        license=license_id,
                        languages=sorted(tag for tag in tags_of if len(tag) == 2),
                        size_bytes=_calculate_size(model.safetensors) if model.safetensors else 0,
                        parameters=model.safetensors.total if model.safetensors else None,
                    ),
                )

    ranked = sorted(found.values(), key=lambda result: result.downloads, reverse=True)
    return ranked[:limit]


def fetch_model_facts(name: str) -> ModelFacts:
    """Fetch the facts about a model from the Hugging Face Hub."""
    with _translate_errors(name):
        info = HfApi().model_info(name, files_metadata=True)
        tags = info.tags or []
        gated = bool(info.gated)

        dimensions, max_tokens = _shape(info)
        sentence_transformers_config = (
            _read_json(info.id, info.sha, "config_sentence_transformers.json") or {}
        )
        query_prefix, document_prefix = _prompts(info.id, sentence_transformers_config)

    return ModelFacts(
        name=info.id,
        revision=info.sha or "",
        library_name=info.library_name,
        pipeline_tag=info.pipeline_tag,
        license=_license(info),
        gated=gated,
        custom_code="custom_code" in tags,
        size_bytes=_weights_size(info),
        dimensions=dimensions,
        max_tokens=max_tokens,
        languages=_languages(info),
        query_prefix=query_prefix,
        document_prefix=document_prefix,
    )


def download_model(name: str, revision: str, cache_dir: Path) -> None:
    """Download the files sentence-transformers needs to load the model, at that revision."""
    with _translate_errors(name):
        info = HfApi().model_info(name, revision=revision)
        snapshot_download(
            name,
            revision=revision,
            cache_dir=cache_dir,
            allow_patterns=[*MODEL_FILE_PATTERNS, *_weight_files(info)],
        )


def is_model_downloaded(name: str, revision: str, cache_dir: Path) -> bool:
    """Whether the model can be loaded offline from `cache_dir`. Never contacts Hugging Face."""

    def cached(filename: str) -> bool:
        found = try_to_load_from_cache(name, filename, cache_dir=cache_dir, revision=revision)
        return isinstance(found, str)

    return all(cached(file) for file in REQUIRED_FILES) and any(
        cached(file) for file in WEIGHT_FILES
    )


def _calculate_size(safetensors: SafeTensorsInfo) -> int:
    size = 0
    for type, count in safetensors.parameters.items():
        size += PARAMETER_TYPE_SIZES.get(type, 0) * count
    return size


def _read_json(name: str, revision: str | None, filename: str) -> dict[str, Any] | None:
    """A small JSON file from the model's repo, or None when the repo has no such file."""
    try:
        path = hf_hub_download(name, filename, revision=revision)
    except EntryNotFoundError:
        return None
    with open(path, encoding="utf8") as file:
        data: Any = json.load(file)
    return data if isinstance(data, dict) else {"items": data}


def _shape(model: ModelInfo) -> tuple[int, int]:
    """(vector dimensions, max tokens); 0 for what the configuration doesn't say."""
    sbert = _read_json(model.id, model.sha, "sentence_bert_config.json") or {}
    max_tokens = int(sbert.get("max_seq_length") or 0)

    module_json = _read_json(model.id, model.sha, "modules.json") or {}
    modules = module_json.get("items", [])
    dimensions = 0
    for module in modules:
        kind = str(module.get("type", ""))
        path = str(module.get("path", ""))
        # Transformer -> Pooling -> Dense. The last one if present determines the output dimension
        if kind.endswith("Pooling"):
            config = _read_json(model.id, model.sha, f"{path}/config.json") or {}
            dimensions = int(config.get("word_embedding_dimension") or 0)
        elif kind.endswith("Dense") and dimensions:
            config = _read_json(model.id, model.sha, f"{path}/config.json") or {}
            dimensions = int(config.get("out_features") or dimensions)
    return dimensions, max_tokens


def _prompts(name: str, config: dict[str, Any] | None) -> tuple[str | None, str | None]:
    declared = (config or {}).get("prompts") or {}
    query = declared.get("query") or None
    document = declared.get("document") or declared.get("passage") or None
    if query or document:
        return query, document
    for prefix, known in KNOWN_PROMPTS.items():
        if name.startswith(prefix):
            return known
    return None, None


def _license(info: ModelInfo) -> str | None:
    if info.card_data and info.card_data.license:
        return str(info.card_data.license)
    tag = next((tag for tag in info.tags or [] if tag.startswith("license:")), None)
    return tag.split(":", 1)[1] if tag else None


def _languages(info: ModelInfo) -> list[str]:
    language = info.card_data.language if info.card_data else None
    if isinstance(language, str):
        return [language]
    return [str(code) for code in language or []]


def _weights_size(info: ModelInfo) -> int:
    """Bytes of the model weights at the root of the repository."""
    weights = set(_weight_files(info))
    return sum(file.size or 0 for file in info.siblings or [] if file.rfilename in weights)


def _weight_files(info: ModelInfo) -> list[str]:
    """The weight files at the root of the repository: safetensors if there are any, else .bin."""
    root_files = [file.rfilename for file in info.siblings or [] if "/" not in file.rfilename]
    safetensors = [file for file in root_files if file.endswith(".safetensors")]
    return safetensors or [file for file in root_files if file.endswith(".bin")]
