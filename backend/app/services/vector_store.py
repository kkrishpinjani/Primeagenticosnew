"""Qdrant vector store.

Talks to Qdrant's REST API with httpx rather than pulling in `qdrant-client`,
which drags grpc and protobuf along for what is a handful of calls.

Safety: this class only ever touches `settings.QDRANT_COLLECTION`. The Qdrant
instance is shared with other projects, so collection names are never inferred
and nothing outside our own collection is read or written.
"""

import hashlib
import logging
import uuid

import httpx
from app.core.errors import HTTPException, status

from app.core.config import settings

log = logging.getLogger(__name__)


def _store_key() -> str:
    """
    Stable id for the relational database these vectors belong to.

    One Qdrant collection can be shared by several deployments (a SQLite dev
    run and a MySQL run, say). Without this discriminator their points sit in
    the same index, and a search returns ids that do not exist in the caller's
    database â€” the real matches get crowded out by unresolvable neighbours.
    Every point carries the key and every search filters on it.
    """
    return hashlib.sha256(settings.DATABASE_URL.encode()).hexdigest()[:12]


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


class QdrantStore:
    def __init__(self) -> None:
        self.base = settings.QDRANT_URL.rstrip("/")
        self.collection = settings.QDRANT_COLLECTION
        self.dimensions = settings.EMBED_DIMENSIONS

    # ------------------------------------------------------------- health
    def health(self) -> dict:
        try:
            with httpx.Client(timeout=6) as client:
                response = client.get(f"{self.base}/collections")
                response.raise_for_status()
                names = [c["name"] for c in response.json()["result"]["collections"]]

                info = {}
                if self.collection in names:
                    detail = client.get(f"{self.base}/collections/{self.collection}")
                    if detail.status_code == 200:
                        result = detail.json()["result"]
                        info = {
                            "points": result.get("points_count", 0),
                            "dimensions": result["config"]["params"]["vectors"]["size"],
                        }

            return {
                "provider": "qdrant",
                "available": True,
                "url": self.base,
                "collection": self.collection,
                "collectionExists": self.collection in names,
                "otherCollections": [n for n in names if n != self.collection],
                **info,
            }
        except Exception as exc:  # noqa: BLE001 - reported, not raised
            return {
                "provider": "qdrant",
                "available": False,
                "url": self.base,
                "collection": self.collection,
                "error": str(exc),
            }

    # --------------------------------------------------------- collection
    def ensure_collection(self) -> None:
        """Create our collection if absent. Never alters an existing one."""
        try:
            with httpx.Client(timeout=15) as client:
                existing = client.get(f"{self.base}/collections/{self.collection}")
                if existing.status_code == 200:
                    size = existing.json()["result"]["config"]["params"]["vectors"]["size"]
                    if size != self.dimensions:
                        raise _unavailable(
                            f"Collection '{self.collection}' has {size}-dim vectors but the "
                            f"embedding model produces {self.dimensions}. Use a different "
                            "QDRANT_COLLECTION or re-create it."
                        )
                    return

                created = client.put(
                    f"{self.base}/collections/{self.collection}",
                    json={
                        "vectors": {"size": self.dimensions, "distance": "Cosine"}
                    },
                )
                created.raise_for_status()
                log.info("Created Qdrant collection '%s'", self.collection)
        except HTTPException:
            raise
        except httpx.HTTPError as exc:
            raise _unavailable(f"Qdrant is not reachable at {self.base}: {exc}") from exc

    # ------------------------------------------------------------- points
    @staticmethod
    def _point_id(memory_id: str) -> str:
        # Qdrant ids must be UUIDs or unsigned ints; derive a stable UUID.
        # Namespaced by store so the same memory_id in two databases cannot
        # collide on a single point.
        return str(
            uuid.uuid5(uuid.NAMESPACE_URL, f"primeagenticos/{_store_key()}/{memory_id}")
        )

    def upsert(self, memory_id: str, vector: list[float], payload: dict) -> None:
        self.ensure_collection()
        try:
            with httpx.Client(timeout=30) as client:
                response = client.put(
                    f"{self.base}/collections/{self.collection}/points",
                    params={"wait": "true"},
                    json={
                        "points": [
                            {
                                "id": self._point_id(memory_id),
                                "vector": vector,
                                "payload": {
                                    **payload,
                                    "memoryId": memory_id,
                                    "store": _store_key(),
                                },
                            }
                        ]
                    },
                )
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise _unavailable(f"Could not write to Qdrant: {exc}") from exc

    def count_for_store(self) -> int | None:
        """Points belonging to THIS database, or None if Qdrant can't say.

        `health()["points"]` counts every deployment sharing the collection, so
        it over-reports and cannot detect that our own vectors are missing â€”
        which is exactly what happens after the DSN changes and the store key
        with it. This counts behind the same filter `search` applies.
        """
        try:
            with httpx.Client(timeout=10) as client:
                response = client.post(
                    f"{self.base}/collections/{self.collection}/points/count",
                    json={
                        "exact": True,
                        "filter": {
                            "must": [{"key": "store", "match": {"value": _store_key()}}]
                        },
                    },
                )
                if response.status_code != 200:
                    return None
                return response.json()["result"]["count"]
        except (httpx.HTTPError, KeyError, ValueError):
            return None

    def search(
        self, vector: list[float], limit: int = 5, kind: str | None = None
    ) -> list[dict]:
        self.ensure_collection()
        must: list[dict] = [{"key": "store", "match": {"value": _store_key()}}]
        if kind:
            must.append({"key": "kind", "match": {"value": kind}})

        body: dict = {
            "vector": vector,
            "limit": limit,
            "with_payload": True,
            "filter": {"must": must},
        }

        try:
            with httpx.Client(timeout=30) as client:
                response = client.post(
                    f"{self.base}/collections/{self.collection}/points/search", json=body
                )
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise _unavailable(f"Qdrant search failed: {exc}") from exc

        return [
            {
                "memoryId": hit["payload"].get("memoryId"),
                "score": round(hit["score"], 4),
                "payload": hit["payload"],
            }
            for hit in response.json()["result"]
        ]

    def delete(self, memory_id: str) -> None:
        try:
            with httpx.Client(timeout=15) as client:
                client.post(
                    f"{self.base}/collections/{self.collection}/points/delete",
                    params={"wait": "true"},
                    json={"points": [self._point_id(memory_id)]},
                )
        except httpx.HTTPError:
            # The relational row is the source of truth; a stale vector is
            # recoverable and must not block the delete.
            log.warning("Could not remove vector for %s", memory_id)


vector_store = QdrantStore()
