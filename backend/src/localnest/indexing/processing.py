from io import BytesIO
from pathlib import Path
from typing import Protocol

from docling.document_converter import DocumentConverter
from docling_core.transforms.chunker.doc_chunk import DocChunk
from docling_core.transforms.chunker.hybrid_chunker import HybridChunker
from docling_core.transforms.chunker.tokenizer.huggingface import HuggingFaceTokenizer
from docling_core.types.doc.document import DoclingDocument
from transformers import PreTrainedTokenizerBase

from localnest.indexing.errors import DocumentProcessingError
from localnest.indexing.models import ChunkingSpec, ProcessedChunk


class DocumentProcessor(Protocol):
    def process(self, path: Path, spec: ChunkingSpec) -> list[ProcessedChunk]:
        """Parse a file and split it into chunks, in document order."""
        ...


class DoclingProcessor:
    """Parses with Docling and chunks with HybridChunker, using the index model's tokenizer."""

    def __init__(self, models_dir: Path) -> None:
        self._models_dir = models_dir
        self._converter: DocumentConverter | None = None
        self._tokenizers: dict[tuple[str, str], PreTrainedTokenizerBase] = {}

    def process(self, path: Path, spec: ChunkingSpec) -> list[ProcessedChunk]:

        tokenizer = HuggingFaceTokenizer(
            tokenizer=self._tokenizer(spec), max_tokens=spec.max_tokens
        )
        chunker = HybridChunker(tokenizer=tokenizer)
        try:
            document = self._convert(path)
            return [
                ProcessedChunk(
                    text=chunk.text,
                    contextualized_text=chunker.contextualize(chunk),
                    headings=tuple(chunk.meta.headings or ()),
                )
                for chunk in chunker.chunk(document)
                if isinstance(chunk, DocChunk)
            ]
        except Exception as e:
            raise DocumentProcessingError(path.name, str(e) or type(e).__name__) from e

    def _convert(self, path: Path) -> DoclingDocument:
        from docling_core.types.io import DocumentStream

        converter = self._get_converter()
        if path.suffix.lower() == ".txt":
            source = DocumentStream(name=f"{path.stem}.md", stream=BytesIO(path.read_bytes()))
            return converter.convert(source).document

        return converter.convert(path).document

    def _get_converter(self) -> DocumentConverter:
        if self._converter is None:
            from docling.datamodel.base_models import InputFormat
            from docling.document_converter import DocumentConverter

            self._converter = DocumentConverter(
                allowed_formats=[InputFormat.PDF, InputFormat.DOCX, InputFormat.MD]
            )
        return self._converter

    def _tokenizer(self, spec: ChunkingSpec) -> PreTrainedTokenizerBase:
        from transformers import AutoTokenizer

        key = (spec.model_name, spec.model_revision)
        if key not in self._tokenizers:
            self._tokenizers[key] = AutoTokenizer.from_pretrained(
                spec.model_name,
                revision=spec.model_revision,
                cache_dir=self._models_dir,
                local_files_only=True,
            )
        return self._tokenizers[key]
