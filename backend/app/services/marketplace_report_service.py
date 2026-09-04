"""Marketplace executive reporting (Sprint 19). `summary` is computed live
from real asset, download, certification, rating and collection state at
generation time — same discipline as `research_report_service` and every
other `*_report_service` in this platform."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.marketplace_hub import HubCertification, HubRating, HubReport
from app.services.asset_service import asset_service
from app.services.collection_service import collection_service
from app.services.marketplace_dashboard_service import marketplace_dashboard_service

REPORT_TYPES = ["Executive", "Marketplace", "Downloads", "Adoption", "Publisher", "Governance"]


class MarketplaceReportService:
    def list(self, db: Session) -> list[HubReport]:
        return list(db.scalars(select(HubReport).order_by(HubReport.generated_at.desc())))

    def get(self, db: Session, report_id: str) -> HubReport:
        row = db.scalar(select(HubReport).where(HubReport.report_id == report_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found")
        return row

    def to_out(self, report: HubReport) -> dict:
        return {
            "reportId": report.report_id,
            "title": report.title,
            "reportType": report.report_type,
            "generatedBy": report.generated_by,
            "generatedAt": report.generated_at,
            "summary": report.summary,
        }

    def _summarize(self, db: Session, report_type: str) -> str:
        dashboard = marketplace_dashboard_service.dashboard(db)
        assets = asset_service.list(db)
        collections = collection_service.list(db)
        certifications = db.scalars(select(HubCertification)).all()
        ratings = db.scalars(select(HubRating)).all()

        deprecated = sum(1 for a in assets if a.status == "Deprecated")
        archived = sum(1 for a in assets if a.status == "Archived")
        approved_certs = sum(1 for c in certifications if c.status == "Approved")

        if report_type == "Downloads":
            top = max(assets, key=lambda a: a.downloads, default=None)
            return (
                f"{dashboard['totalDownloads']} total download(s) across {len(assets)} asset(s). "
                f"Top asset: {top.name if top else 'n/a'} ({top.downloads if top else 0} downloads)."
            )
        if report_type == "Adoption":
            return (
                f"{dashboard['publishedAssets']} published asset(s) adopted by "
                f"{dashboard['activePublishers']} publisher(s), {dashboard['totalDownloads']} install(s) "
                f"recorded, {len(ratings)} rating(s) submitted."
            )
        if report_type == "Publisher":
            return (
                f"{dashboard['activePublishers']} active publisher(s) across {len(assets)} asset(s) "
                f"({dashboard['publishedAssets']} published, {dashboard['certifiedAssets']} certified)."
            )
        if report_type == "Governance":
            return (
                f"{approved_certs} of {len(certifications)} certification(s) approved. "
                f"{dashboard['certifiedAssets']} certified asset(s), {deprecated} deprecated, "
                f"{archived} archived out of {len(assets)} total."
            )
        if report_type == "Marketplace":
            return (
                f"{len(assets)} catalog asset(s) across {len(collections)} collection(s). "
                f"Average rating {dashboard['averageRating']}/5.0 from {len(ratings)} review(s)."
            )
        # Executive
        return (
            f"{dashboard['totalAssets']} asset(s) in the marketplace "
            f"({dashboard['publishedAssets']} published, {dashboard['certifiedAssets']} certified), "
            f"{dashboard['totalDownloads']} download(s) by {dashboard['activePublishers']} publisher(s), "
            f"{len(collections)} curated collection(s), average rating {dashboard['averageRating']}/5.0."
        )

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> HubReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unknown report type '{report_type}'."
            )

        report = HubReport(
            report_id=public_id("mrpt"),
            title=f"{report_type} Marketplace Report",
            report_type=report_type,
            summary=self._summarize(db, report_type),
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report

    def export(self, db: Session, report_id: str) -> dict:
        report = self.get(db, report_id)
        return {
            "report": self.to_out(report),
            "dashboard": marketplace_dashboard_service.dashboard(db),
        }


marketplace_report_service = MarketplaceReportService()
