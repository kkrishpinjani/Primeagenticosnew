"""GraphRAG over Neo4j.

Reads the live graph â€” including nodes this platform did not create, since the
Neo4j instance is shared with other projects. Writes are namespaced: everything
PrimeAgenticOS creates carries the `:PrimeAgenticOS` marker label, and the
destructive helpers only ever match on it. Nothing outside that namespace is
modified or deleted.

The query console is read-only by construction: any statement containing a write
clause is rejected before it reaches the driver.
"""

import logging
import re
from typing import Any

from app.core.errors import HTTPException, status

from app.core.config import settings

log = logging.getLogger(__name__)

# Marker label applied to every node this platform creates.
OWNED = "PrimeAgenticOS"

WRITE_CLAUSES = re.compile(
    r"\b(create|merge|delete|detach|set|remove|drop|call\s+db\.index|foreach|load\s+csv)\b",
    re.IGNORECASE,
)


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


def _jsonable(value: Any) -> Any:
    """
    Neo4j returns its own temporal and spatial types (`neo4j.time.DateTime`,
    `Point`, â€¦) which pydantic cannot serialise. Coerce anything that is not a
    JSON primitive to a string so a node with a date property does not 500 the
    whole response.
    """
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    iso = getattr(value, "isoformat", None)
    if callable(iso):
        return iso()
    return str(value)


def _clean(props: dict) -> dict:
    return {k: _jsonable(v) for k, v in (props or {}).items()}


class GraphRAGService:
    def __init__(self) -> None:
        self._driver = None

    # ------------------------------------------------------------- driver
    def _get_driver(self):
        if self._driver is not None:
            return self._driver
        try:
            from neo4j import GraphDatabase
        except ImportError as exc:
            raise _unavailable("The neo4j driver is not installed.") from exc

        try:
            self._driver = GraphDatabase.driver(
                settings.NEO4J_URI,
                auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD),
                connection_timeout=8,
            )
            self._driver.verify_connectivity()
        except Exception as exc:  # noqa: BLE001
            self._driver = None
            raise _unavailable(
                f"Neo4j is not reachable at {settings.NEO4J_URI}: {exc}"
            ) from exc
        return self._driver

    def _run(self, cypher: str, **params) -> list[dict]:
        driver = self._get_driver()
        try:
            with driver.session(database=settings.NEO4J_DATABASE) as session:
                return [record.data() for record in session.run(cypher, **params)]
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cypher failed: {exc}",
            ) from exc

    # ------------------------------------------------------------- health
    def health(self) -> dict:
        try:
            rows = self._run("MATCH (n) RETURN count(n) AS nodes")
            rels = self._run("MATCH ()-[r]->() RETURN count(r) AS rels")
            return {
                "provider": "neo4j",
                "available": True,
                "uri": settings.NEO4J_URI,
                "database": settings.NEO4J_DATABASE,
                "nodes": rows[0]["nodes"] if rows else 0,
                "relationships": rels[0]["rels"] if rels else 0,
            }
        except HTTPException as exc:
            return {
                "provider": "neo4j",
                "available": False,
                "uri": settings.NEO4J_URI,
                "error": str(exc.detail),
            }

    # -------------------------------------------------------------- stats
    def stats(self) -> dict:
        labels = self._run(
            "MATCH (n) UNWIND labels(n) AS label "
            "RETURN label, count(*) AS count ORDER BY count DESC"
        )
        rel_types = self._run(
            "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS count ORDER BY count DESC"
        )
        totals = self._run("MATCH (n) RETURN count(n) AS nodes")
        rels = self._run("MATCH ()-[r]->() RETURN count(r) AS rels")
        owned = self._run(f"MATCH (n:{OWNED}) RETURN count(n) AS owned")

        return {
            "nodes": totals[0]["nodes"] if totals else 0,
            "relationships": rels[0]["rels"] if rels else 0,
            "ownedNodes": owned[0]["owned"] if owned else 0,
            # `PrimeAgenticOS` is our marker, not a domain label â€” hide it.
            "labels": [row for row in labels if row["label"] != OWNED],
            "relationshipTypes": rel_types,
        }

    # --------------------------------------------------------------- read
    def subgraph(self, limit: int = 60, label: str | None = None) -> dict:
        """Nodes plus the relationships between them, shaped for the viewer."""
        if label:
            cypher = (
                f"MATCH (n:`{label}`) WITH n LIMIT $limit "
                "OPTIONAL MATCH (n)-[r]-(m) "
                "RETURN collect(DISTINCT n) AS nodes, collect(DISTINCT r) AS rels, "
                "collect(DISTINCT m) AS neighbours"
            )
            rows = self._run(cypher, limit=limit)
        else:
            rows = self._run(
                "MATCH (n) WITH n LIMIT $limit "
                "OPTIONAL MATCH (n)-[r]-(m) "
                "RETURN collect(DISTINCT n) AS nodes, collect(DISTINCT r) AS rels, "
                "collect(DISTINCT m) AS neighbours",
                limit=limit,
            )

        if not rows:
            return {"nodes": [], "edges": []}

        row = rows[0]
        nodes: dict[str, dict] = {}

        def add(raw) -> None:
            if raw is None:
                return
            element_id = str(raw.get("~id") or raw.get("elementId") or id(raw))
            nodes.setdefault(element_id, raw)

        # neo4j Records return dicts for nodes; re-query with explicit shape so
        # ids and labels are reliable rather than driver-version dependent.
        detailed = self._run(
            "MATCH (n) WITH n LIMIT $limit "
            "RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props",
            limit=limit,
        )
        for item in detailed:
            nodes[item["id"]] = {
                "id": item["id"],
                "labels": [l for l in item["labels"] if l != OWNED],
                "owned": OWNED in item["labels"],
                "properties": _clean(item["props"]),
                "title": self._title(item["props"], item["labels"]),
            }

        edges_raw = self._run(
            "MATCH (a)-[r]->(b) "
            "WHERE elementId(a) IN $ids AND elementId(b) IN $ids "
            "RETURN elementId(r) AS id, elementId(a) AS source, elementId(b) AS target, "
            "type(r) AS type",
            ids=list(nodes.keys()),
        )

        return {"nodes": list(nodes.values()), "edges": edges_raw}

    @staticmethod
    def _title(props: dict, labels: list[str]) -> str:
        for key in ("name", "title", "id", "key", "label", "email"):
            if props.get(key):
                return str(props[key])
        domain = [l for l in labels if l != OWNED]
        return domain[0] if domain else "Node"

    def neighbours(self, node_id: str, depth: int = 1) -> dict:
        depth = max(1, min(depth, 3))
        rows = self._run(
            f"MATCH (n) WHERE elementId(n) = $id "
            # Scoped CALL form; the bare `CALL { WITH n ... }` is deprecated in Neo4j 5.
            f"CALL (n) {{ MATCH p = (n)-[*1..{depth}]-(m) RETURN p LIMIT 100 }} "
            "WITH nodes(p) AS ns, relationships(p) AS rs "
            "UNWIND ns AS node WITH collect(DISTINCT node) AS allNodes, rs "
            "UNWIND rs AS rel "
            "RETURN collect(DISTINCT {id: elementId(rel), source: elementId(startNode(rel)), "
            "target: elementId(endNode(rel)), type: type(rel)}) AS edges, "
            "[n IN allNodes | {id: elementId(n), labels: labels(n), props: properties(n)}] AS nodes",
            id=node_id,
        )
        if not rows:
            return {"nodes": [], "edges": []}

        row = rows[0]
        nodes = [
            {
                "id": n["id"],
                "labels": [l for l in n["labels"] if l != OWNED],
                "owned": OWNED in n["labels"],
                "properties": _clean(n["props"]),
                "title": self._title(n["props"], n["labels"]),
            }
            for n in row["nodes"]
        ]
        return {"nodes": nodes, "edges": row["edges"]}

    def search(self, term: str, limit: int = 25) -> list[dict]:
        """Case-insensitive match across common identifying properties."""
        rows = self._run(
            "MATCH (n) WHERE any(k IN ['name','title','id','key','label','email','text'] "
            "WHERE n[k] IS NOT NULL AND toLower(toString(n[k])) CONTAINS toLower($term)) "
            "RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props "
            "LIMIT $limit",
            term=term,
            limit=limit,
        )
        return [
            {
                "id": r["id"],
                "labels": [l for l in r["labels"] if l != OWNED],
                "owned": OWNED in r["labels"],
                "properties": _clean(r["props"]),
                "title": self._title(r["props"], r["labels"]),
            }
            for r in rows
        ]

    def query(self, cypher: str) -> dict:
        """Run an ad-hoc READ-ONLY Cypher statement."""
        statement = cypher.strip().rstrip(";")
        if not statement:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Enter a Cypher statement.",
            )
        if WRITE_CLAUSES.search(statement):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "The query console is read-only. CREATE, MERGE, SET, DELETE and "
                    "similar clauses are rejected â€” this Neo4j is shared with other "
                    "projects."
                ),
            )
        if "limit" not in statement.lower():
            statement = f"{statement} LIMIT 100"

        rows = self._run(statement)
        columns = list(rows[0].keys()) if rows else []
        return {"columns": columns, "rows": rows, "rowCount": len(rows)}

    # -------------------------------------------------------------- write
    def upsert_entity(self, label: str, key: str, properties: dict[str, Any]) -> dict:
        """Create or update a node inside our own namespace."""
        safe_label = re.sub(r"[^A-Za-z0-9_]", "", label) or "Entity"
        rows = self._run(
            f"MERGE (n:`{safe_label}`:{OWNED} {{key: $key}}) "
            "SET n += $props, n.updatedAt = datetime() "
            "RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props",
            key=key,
            props=properties,
        )
        row = rows[0]
        return {
            "id": row["id"],
            "labels": [l for l in row["labels"] if l != OWNED],
            "properties": _clean(row["props"]),
        }

    def relate(self, from_key: str, to_key: str, rel_type: str) -> dict:
        safe_type = re.sub(r"[^A-Za-z0-9_]", "", rel_type).upper() or "RELATED_TO"
        rows = self._run(
            f"MATCH (a:{OWNED} {{key: $from_key}}), (b:{OWNED} {{key: $to_key}}) "
            f"MERGE (a)-[r:`{safe_type}`]->(b) RETURN type(r) AS type",
            from_key=from_key,
            to_key=to_key,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Both nodes must exist in the PrimeAgenticOS namespace.",
            )
        return {"type": rows[0]["type"], "from": from_key, "to": to_key}

    def clear_owned(self) -> dict:
        """Delete only what this platform created."""
        rows = self._run(
            f"MATCH (n:{OWNED}) WITH n, count(n) AS _ DETACH DELETE n RETURN count(*) AS removed"
        )
        return {"removed": rows[0]["removed"] if rows else 0}


graphrag_service = GraphRAGService()
