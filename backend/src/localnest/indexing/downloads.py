import logging
from pathlib import Path
from typing import Protocol

from localnest.embedding_models import hub
from localnest.indexing.models import ModelSpec

logger = logging.getLogger(__name__)


class ModelDownloader(Protocol):
    def ensure_downloaded(self, model: ModelSpec) -> None:
        """Make the model loadable offline, downloading it first if it isn't cached yet."""
        ...


class HubModelDownloader:
    """Downloads models from Hugging Face into `models_dir`, once per (name, revision)."""

    def __init__(self, models_dir: Path) -> None:
        self._models_dir = models_dir

    def ensure_downloaded(self, model: ModelSpec) -> None:
        if hub.is_model_downloaded(model.name, model.revision, self._models_dir):
            return
        logger.info("Downloading model %s at %s", model.name, model.revision)
        hub.download_model(model.name, model.revision, self._models_dir)
