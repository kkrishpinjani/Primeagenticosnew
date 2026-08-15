"""Prometheus exposition format.

A malformed scrape body is silently dropped by Prometheus, so these tests
assert the grammar as well as the values.
"""

import re

import pytest

from app.services.prometheus import NS, render_metrics
from app.services.workflow_executor import workflow_executor

SAMPLE = re.compile(r"^[a-zA-Z_:][a-zA-Z0-9_:]*(\{.*\})? -?[0-9.]+$")


class TestFormat:
    def test_every_line_is_a_comment_or_a_valid_sample(self, db):
        body = render_metrics(db)

        for line in body.splitlines():
            if not line or line.startswith("#"):
                continue
            assert SAMPLE.match(line), f"malformed exposition line: {line!r}"

    def test_help_and_type_precede_each_family(self, db):
        body = render_metrics(db)
        declared: set[str] = set()

        for line in body.splitlines():
            if line.startswith("# TYPE "):
                declared.add(line.split()[2])
            elif line and not line.startswith("#"):
                family = line.split("{")[0].split(" ")[0]
                assert family in declared, f"{family} emitted before its TYPE"

    def test_body_ends_with_a_newline(self, db):
        assert render_metrics(db).endswith("\n")

    def test_metrics_are_namespaced(self, db):
        for line in render_metrics(db).splitlines():
            if line and not line.startswith("#"):
                assert line.startswith(f"{NS}_")


class TestValues:
    def test_counts_reflect_recorded_runs(self, db, workflow_factory, execute_request):
        wf = workflow_factory()
        workflow_executor.execute(db, wf.workflow_id, execute_request())

        body = render_metrics(db)
        assert f'{NS}_workflow_runs_total{{status="Completed"}} 1' in body
        assert f"{NS}_workflows_total 1" in body

    def test_reports_token_and_tool_counters(self, db):
        body = render_metrics(db)
        assert f"{NS}_llm_tokens_total" in body
        assert f"{NS}_tool_invocations_total" in body

    def test_reports_memory_coverage_inputs(self, db):
        """Both series are needed; the gap between them is the useful signal."""
        body = render_metrics(db)
        assert f"{NS}_memories_total" in body
        assert f"{NS}_memories_embedded" in body

    def test_scrape_is_token_guarded_when_configured(self, db, monkeypatch):
        """The endpoint is exempt from session auth, so its own guard must work."""
        from rest_framework.test import APIRequestFactory

        from app.core import config
        from core.views import monitoring

        monkeypatch.setattr(config.settings, "METRICS_TOKEN", "scrape-me")
        factory = APIRequestFactory()

        # Driven through the view rather than the function: DRF turns the
        # raised HTTPException into the response the scraper actually receives.
        denied = monitoring.prometheus_metrics(
            factory.get("/api/v1/monitoring/metrics", {"token": "wrong"})
        )
        assert denied.status_code == 401

        ok = monitoring.prometheus_metrics(
            factory.get("/api/v1/monitoring/metrics", {"token": "scrape-me"})
        )
        assert ok.status_code == 200

    def test_scrape_is_open_when_no_token_is_set(self, db, monkeypatch):
        from rest_framework.test import APIRequestFactory

        from app.core import config
        from core.views import monitoring

        monkeypatch.setattr(config.settings, "METRICS_TOKEN", "")
        response = monitoring.prometheus_metrics(
            APIRequestFactory().get("/api/v1/monitoring/metrics")
        )
        assert response.status_code == 200

    def test_label_values_are_escaped(self, db):
        # No raw quotes may appear inside a label value.
        for line in render_metrics(db).splitlines():
            if "{" in line and not line.startswith("#"):
                labels = line[line.index("{") + 1 : line.rindex("}")]
                assert not re.search(r'(?<!\\)"[^,=]*"[^,]*"', labels)
