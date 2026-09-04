"""Core marketplace-hub asset CRUD, installation, versions, certifications
and ratings (Sprint 19). `asset_publishing_service.py` owns creation and
lifecycle transitions (Draft → ... → Archived); this module owns everything
that happens to an asset once it exists — read, generic field edits,
deletion, install tracking, and its sub-resource lists.
"""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.marketplace_hub import (
    HubAsset,
    HubAssetVersion,
    HubCertification,
    HubInstallation,
    HubRating,
)
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit


def _now() -> datetime:
    return datetime.now(UTC)


def _checksum(asset_id: str, version: str) -> str:
    return hashlib.sha256(f"{asset_id}:{version}:{_now().isoformat()}".encode()).hexdigest()


class AssetService:
    # --------------------------------------------------------------- reads
    def list(self, db: Session) -> list[HubAsset]:
        return list(db.scalars(select(HubAsset).order_by(HubAsset.downloads.desc(), HubAsset.created_at.desc())))

    def get(self, db: Session, asset_id: str) -> HubAsset:
        row = db.scalar(select(HubAsset).where(HubAsset.asset_id == asset_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Asset '{asset_id}' was not found")
        return row

    def to_out(self, asset: HubAsset) -> dict:
        return {
            "assetId": asset.asset_id,
            "name": asset.name,
            "description": asset.description,
            "assetType": asset.asset_type,
            "status": asset.status,
            "visibility": asset.visibility,
            "publisher": asset.publisher,
            "currentVersion": asset.current_version,
            "license": asset.license,
            "documentation": asset.documentation,
            "sourceModule": asset.source_module,
            "sourceId": asset.source_id,
            "rating": round(asset.rating or 0.0, 2),
            "ratingsCount": asset.ratings_count,
            "downloads": asset.downloads,
            "tags": asset.tags or [],
            "createdAt": asset.created_at,
            "updatedAt": asset.updated_at,
        }

    # -------------------------------------------------------------- update
    def update(self, db: Session, asset_id: str, payload, actor: str = "system") -> HubAsset:
        from app.services.asset_publishing_service import asset_publishing_service

        asset = self.get(db, asset_id)
        changes: list[str] = []

        if payload.name is not None and payload.name.strip():
            asset.name = payload.name.strip()
        if payload.description is not None:
            asset.description = payload.description
        if payload.documentation is not None:
            asset.documentation = payload.documentation
        if payload.publisher is not None:
            asset.publisher = payload.publisher
        if payload.license is not None:
            asset.license = payload.license
        if payload.tags is not None:
            asset.tags = payload.tags
        if payload.visibility is not None:
            asset.visibility = payload.visibility

        if payload.currentVersion and payload.currentVersion != asset.current_version:
            asset.current_version = payload.currentVersion
            db.add(
                HubAssetVersion(
                    version_id=public_id("mver"),
                    asset_id=asset.asset_id,
                    version=payload.currentVersion,
                    release_notes=payload.releaseNotes or "",
                    checksum=_checksum(asset.asset_id, payload.currentVersion),
                )
            )
            changes.append(f"version → {payload.currentVersion}")

        if payload.status and payload.status != asset.status:
            asset_publishing_service.transition(db, asset, payload.status, actor)
            changes.append(f"status → {payload.status}")

        db.commit()
        db.refresh(asset)

        if changes:
            record_audit(
                db,
                actor=actor,
                action="marketplace.asset.update",
                target=asset.name,
                resource="marketplace_hub_asset",
                resource_id=asset.asset_id,
                detail="; ".join(changes),
            )
        return asset

    def delete(self, db: Session, asset_id: str, actor: str = "system") -> None:
        asset = self.get(db, asset_id)
        name = asset.name
        db.delete(asset)
        db.commit()
        record_audit(
            db,
            actor=actor,
            action="marketplace.asset.delete",
            target=name,
            resource="marketplace_hub_asset",
            resource_id=asset_id,
        )

    # ------------------------------------------------------------- install
    def install(self, db: Session, asset_id: str, actor: str) -> dict:
        asset = self.get(db, asset_id)
        if asset.status in ("Draft", "Review"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{asset.name}' is still {asset.status.lower()} and is not yet installable.",
            )

        db.add(
            HubInstallation(
                installation_id=public_id("minst"),
                asset_id=asset.asset_id,
                installed_by=actor,
            )
        )
        asset.downloads += 1
        db.commit()
        db.refresh(asset)

        event_bus.publish(
            f"Installed marketplace asset '{asset.name}'",
            channel="platform",
            level="success",
            source="marketplace_hub",
            meta={"assetId": asset.asset_id, "assetType": asset.asset_type},
        )
        record_audit(
            db,
            actor=actor,
            action="marketplace.asset.install",
            target=asset.name,
            resource="marketplace_hub_asset",
            resource_id=asset.asset_id,
        )
        return self.to_out(asset)

    # ------------------------------------------------------------ versions
    def versions(self, db: Session, asset_id: str) -> list[HubAssetVersion]:
        self.get(db, asset_id)
        return list(
            db.scalars(
                select(HubAssetVersion)
                .where(HubAssetVersion.asset_id == asset_id)
                .order_by(HubAssetVersion.published_at.desc())
            )
        )

    def version_out(self, version: HubAssetVersion) -> dict:
        return {
            "versionId": version.version_id,
            "assetId": version.asset_id,
            "version": version.version,
            "releaseNotes": version.release_notes,
            "checksum": version.checksum,
            "publishedAt": version.published_at,
        }

    # ------------------------------------------------------- certifications
    def certifications(self, db: Session, asset_id: str) -> list[HubCertification]:
        self.get(db, asset_id)
        return list(
            db.scalars(
                select(HubCertification)
                .where(HubCertification.asset_id == asset_id)
                .order_by(HubCertification.created_at.desc())
            )
        )

    def certification_out(self, certification: HubCertification) -> dict:
        return {
            "certificationId": certification.certification_id,
            "assetId": certification.asset_id,
            "reviewer": certification.reviewer,
            "status": certification.status,
            "comments": certification.comments,
            "reviewedAt": certification.reviewed_at,
        }

    # -------------------------------------------------------------- ratings
    def ratings(self, db: Session, asset_id: str) -> list[HubRating]:
        self.get(db, asset_id)
        return list(
            db.scalars(select(HubRating).where(HubRating.asset_id == asset_id).order_by(HubRating.updated_at.desc()))
        )

    def rating_out(self, rating: HubRating) -> dict:
        return {
            "ratingId": rating.rating_id,
            "assetId": rating.asset_id,
            "reviewer": rating.reviewer,
            "stars": rating.stars,
            "review": rating.review,
            "createdAt": rating.created_at,
        }

    def add_rating(self, db: Session, asset_id: str, payload, reviewer: str) -> HubRating:
        asset = self.get(db, asset_id)

        existing = db.scalar(
            select(HubRating).where(HubRating.asset_id == asset_id, HubRating.reviewer == reviewer)
        )
        if existing:
            existing.stars = payload.stars
            existing.review = payload.review
            row = existing
        else:
            row = HubRating(
                rating_id=public_id("mrate"),
                asset_id=asset_id,
                reviewer=reviewer,
                stars=payload.stars,
                review=payload.review,
            )
            db.add(row)
        db.commit()

        rows = list(db.scalars(select(HubRating).where(HubRating.asset_id == asset_id)))
        asset.rating = round(sum(r.stars for r in rows) / len(rows), 2) if rows else 0.0
        asset.ratings_count = len(rows)
        db.commit()
        db.refresh(row)
        return row

    # --------------------------------------------------------------- counts
    def total_installations(self, db: Session) -> int:
        return db.scalar(select(func.count()).select_from(HubInstallation)) or 0


asset_service = AssetService()
