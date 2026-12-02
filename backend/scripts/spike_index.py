from uuid import uuid4

from docling import document_converter
from docling_core.transforms.chunker.hybrid_chunker import HybridChunker
from docling_core.transforms.chunker.tokenizer.huggingface import HuggingFaceTokenizer
from qdrant_client import QdrantClient, models
from qdrant_client.models import Distance
from sentence_transformers import SentenceTransformer

result = document_converter.DocumentConverter().convert("")
print(len(result.pages))
print(result.document.export_to_markdown()[:500])

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
tokenizer = HuggingFaceTokenizer.from_pretrained(MODEL_NAME, max_tokens=256)
chunker = HybridChunker(tokenizer=tokenizer)
chunks = chunker.chunk(result.document)
strs = [chunker.contextualize(chunk) for chunk in chunks]
model = SentenceTransformer(MODEL_NAME)
vectors = model.encode(strs, batch_size=32, normalize_embeddings=True)

print(vectors.shape)


client = QdrantClient(path="")

if not client.collection_exists("test_collection"):
    client.create_collection(
        collection_name="test_collection",
        vectors_config=models.VectorParams(size=vectors.shape[1], distance=Distance.COSINE),
    )
client.upsert(
    collection_name="test_collection",
    points=[
        models.PointStruct(
            id=uuid4(),
            vector=vector.tolist(),
            payload={"text": strs[i]},
        )
        for i, vector in enumerate(vectors)
    ],
)

query = "Netherlands"

results = client.query_points(
    collection_name="test_collection",
    query=model.encode(query, batch_size=32, normalize_embeddings=True).tolist(),
    with_payload=True,
    limit=3,
)

for result in results.points:
    print(f"result.score: {result.score}, result.payload: {result.payload}")
