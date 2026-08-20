"""Platform Engineering reports (Sprint 17). `summary` is computed live from
real pipeline, deployment, GitOps and cluster state at generation time —
same discipline as `governance_report_service` / `finops_report_service` /
`security_report_service`.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.platform_engineering import PlatformEngineeringReport
from app.services.ci_pipeline_service import ci_pipeline_service
from app.services.gitops_service import gitops_service
from app.services.kubernetes_service import kubernetes_service
from app.services.platform_dashboard_service import platform_dashboard_service
from app.services.platform_deployment_service import platform_deployment_service

REPORT_TYPES = ["Executive", "Deployment", "Pipeline", "Cluster", "Release", "DORA"]


class PlatformReportService:
    def list(self, db: Session) -> list[PlatformEngineeringReport]:
        return list(
            db.scalars(
                select(PlatformEngineeringReport).order_by(
                    PlatformEngineeringReport.generated_at.desc()
                )
            )
        )

    def get(self, db: Session, report_id: str) -> PlatformEngineeringReport:
        row = db.scalar(
            select(PlatformEngineeringReport).where(PlatformEngineeringReport.report_id == report_id)
        )
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def generate(self, db: Session, report_type: str, generated_by: str = "system") -> PlatformEngineeringReport:
        if report_type not in REPORT_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown report type '{report_type}'.",
            )

        dashboard = platform_dashboard_service.dashboard(db)
        deployments = platform_deployment_service.deployments(db)
        repos = gitops_service.repositories(db)
        clusters = kubernetes_service.clusters(db)
        out_of_sync = sum(1 for r in repos if r["syncStatus"] == "OutOfSync")

        summary = (
            f"Platform health {dashboard['platformHealthScore']}%, "
            f"{dashboard['successfulPipelines']} successful / {dashboard['failedPipelines']} failed pipeline(s), "
            f"{dashboard['activeDeployments']} active deployment(s) of {len(deployments)} total, "
            f"{len(repos)} repositor{'y' if len(repos) == 1 else 'ies'} tracked ({out_of_sync} out of sync), "
            f"{dashboard['healthyClusters']}/{len(clusters)} cluster(s) healthy, "
            f"{dashboard['releaseFrequency']} release(s) in the last 30 days."
        )

        report = PlatformEngineeringReport(
            report_id=public_id("platrpt"),
            title=f"{report_type} Platform Report",
            report_type=report_type,
            summary=summary,
            generated_by=generated_by,
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report


platform_report_service = PlatformReportService()
