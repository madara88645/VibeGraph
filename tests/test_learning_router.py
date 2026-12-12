"""Tests for app/routers/learning.py — /api/learning-path endpoint."""

import os
import tempfile

from unittest.mock import MagicMock, patch

import networkx as nx
from fastapi.testclient import TestClient

from app import create_app

app = create_app()
client = TestClient(app, raise_server_exceptions=False)


def _make_temp_py(content: str = "def hello():\n    pass\n") -> str:
    tmp_dir = tempfile.mkdtemp(prefix="vibegraph_test_")
    path = os.path.join(tmp_dir, "sample.py")
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    return path


class TestLearningPath:
    @patch("app.routers.learning.deps.get_teacher_for_request")
    def test_opt_out_is_deterministic_even_with_credentials(self, get_teacher):
        body = {"refine": False, "nodes": [{"id": "main", "data": {"file": "main.py"}}]}
        first = client.post(
            "/api/learning-path", json=body, headers={"Authorization": "Bearer demo"}
        )
        second = client.post("/api/learning-path", json=body)
        assert first.status_code == second.status_code == 200
        assert first.json() == second.json()
        get_teacher.assert_not_called()

    def test_graph_payload_returns_baseline_without_api_key(self):
        nodes = [
            {
                "id": "main",
                "data": {
                    "label": "main",
                    "file": "repo/main.py",
                    "type": "function",
                    "entry_point": True,
                    "lineno": 1,
                },
            },
            {
                "id": "helper",
                "data": {
                    "label": "helper",
                    "file": "repo/utils.py",
                    "type": "function",
                    "lineno": 4,
                },
            },
        ]
        edges = [{"source": "main", "target": "helper"}]

        resp = client.post(
            "/api/learning-path",
            json={"nodes": nodes, "edges": edges, "selected_file": "repo/main.py"},
        )

        assert resp.status_code == 200
        data = resp.json()
        assert data["selected_file"] == "repo/main.py"
        assert [step["node_id"] for step in data["steps"]] == ["main", "helper"]
        assert data["steps"][0]["file_path"] == "repo/main.py"

    @patch("app.routers.learning.deps.get_teacher_for_request")
    def test_ai_refinement_filters_hallucinated_nodes(self, mock_get_teacher):
        nodes = [
            {
                "id": "main",
                "data": {"label": "main", "file": "main.py", "entry_point": True},
            },
            {"id": "helper", "data": {"label": "helper", "file": "helper.py"}},
        ]
        edges = []
        mock_teacher = MagicMock()
        mock_teacher.refine_learning_path.return_value = [
            {"node_id": "fake_node", "reason": "Invented"},
            {"node_id": "helper", "reason": "Review helper next"},
        ]
        mock_get_teacher.return_value = mock_teacher

        resp = client.post(
            "/api/learning-path",
            json={
                "nodes": nodes,
                "edges": edges,
                "selected_file": "main.py",
                "model": "anthropic/claude-haiku-4.5",
            },
            headers={"Authorization": "Bearer test-key"},
        )

        assert resp.status_code == 200
        step_ids = [step["node_id"] for step in resp.json()["steps"]]
        assert step_ids == ["helper", "main"]
        assert "fake_node" not in step_ids

    @patch("app.routers.learning.deps.get_teacher_for_request")
    @patch("app.routers.learning.CodeAnalyzer")
    def test_valid_request(self, mock_analyzer_cls, mock_get_teacher):
        path = _make_temp_py("def hello():\n    pass\n\ndef world():\n    hello()\n")

        graph = nx.DiGraph()
        graph.add_node("hello", type="function")
        graph.add_node("world", type="function")
        graph.add_edge("world", "hello")

        mock_analyzer = MagicMock()
        mock_analyzer.analyze_file.return_value = {"graph": graph}
        mock_analyzer_cls.return_value = mock_analyzer

        mock_teacher = MagicMock()
        mock_teacher.suggest_learning_path.return_value = [
            {"step": 1, "node_id": "hello", "reason": "No dependencies"},
            {"step": 2, "node_id": "world", "reason": "Calls hello"},
        ]
        mock_get_teacher.return_value = mock_teacher

        resp = client.post("/api/learning-path", json={"file_path": path})
        assert resp.status_code == 200
        data = resp.json()
        assert data["file_path"] == path
        assert len(data["steps"]) == 2
        assert data["steps"][0]["node_id"] == "hello"
        _, kwargs = mock_teacher.suggest_learning_path.call_args
        assert kwargs["allowed_node_ids"] == ["hello", "world"]

    def test_nonexistent_file_returns_404(self):
        tmp_dir = tempfile.mkdtemp(prefix="vibegraph_test_")
        fake = os.path.join(tmp_dir, "nope.py")
        resp = client.post("/api/learning-path", json={"file_path": fake})
        assert resp.status_code == 404

    def test_unsafe_path_returns_403(self):
        resp = client.post(
            "/api/learning-path",
            json={"file_path": "../../etc/passwd"},
        )
        assert resp.status_code == 403

    @patch("app.routers.learning.CodeAnalyzer")
    def test_analysis_error_returns_400(self, mock_analyzer_cls):
        path = _make_temp_py()

        mock_analyzer = MagicMock()
        mock_analyzer.analyze_file.return_value = {"error": "Parse failed"}
        mock_analyzer_cls.return_value = mock_analyzer

        resp = client.post("/api/learning-path", json={"file_path": path})
        assert resp.status_code == 400
        assert "Parse failed" in resp.json()["detail"]
