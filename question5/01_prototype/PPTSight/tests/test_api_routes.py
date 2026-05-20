from fastapi.testclient import TestClient
import time

from backend.app.config import Settings
from backend.app.main import create_app


def test_api_loads_sample_searches_and_answers(tmp_path):
    app = create_app(Settings(storage_dir=str(tmp_path / "storage"), database_path=str(tmp_path / "app.db")))
    client = TestClient(app)

    empty_dashboard = client.get("/api/dashboard")
    assert empty_dashboard.status_code == 200
    assert empty_dashboard.json()["documentsTotal"] == 0

    load_response = client.post("/api/documents/load-sample", params={"limit": 1})
    assert load_response.status_code == 200
    assert load_response.json()["documentsLoaded"] == 1
    assert load_response.json()["pagesIndexed"] > 0

    search_response = client.post("/api/search", json={"query": "Interstellar Semi-Group"})
    assert search_response.status_code == 200
    assert search_response.json()["results"]

    qa_response = client.post(
        "/api/qa",
        json={
            "id": 1,
            "questionType": "short_answer",
            "question": "Interstellar Semi-Group报告涉及哪几年？",
            "options": "",
        },
    )
    assert qa_response.status_code == 200
    assert qa_response.json()["status"] == "success"
    assert qa_response.json()["evidence"]


def test_api_fills_submission_shape(tmp_path):
    app = create_app(Settings(storage_dir=str(tmp_path / "storage"), database_path=str(tmp_path / "app.db")))
    client = TestClient(app)
    client.post("/api/documents/load-sample", params={"limit": 1})

    response = client.post(
        "/api/benchmark/fill",
        json={
            "teamId": "demo",
            "tasks": [
                {
                    "id": 1,
                    "questionType": "short_answer",
                    "question": "Interstellar Semi-Group报告涉及哪几年？",
                    "options": "",
                    "modelAnswer": "",
                    "evidence": [],
                    "confidence": None,
                    "status": "",
                    "latencyMs": None,
                }
            ],
        },
    )

    assert response.status_code == 200
    task = response.json()["tasks"][0]
    assert task["modelAnswer"]
    assert task["status"] == "success"


def test_api_benchmark_job_reports_progress(tmp_path):
    app = create_app(Settings(storage_dir=str(tmp_path / "storage"), database_path=str(tmp_path / "app.db")))
    app.state.workspace = _FakeBenchmarkWorkspace()
    client = TestClient(app)

    start_response = client.post(
        "/api/benchmark/jobs",
        json={
            "teamId": "demo",
            "tasks": [
                {
                    "id": 1,
                    "questionType": "short_answer",
                    "question": "Interstellar Semi-Group报告涉及哪几年？",
                    "options": "",
                    "modelAnswer": "",
                    "evidence": [],
                    "confidence": None,
                    "status": "",
                    "latencyMs": None,
                }
            ],
        },
    )

    assert start_response.status_code == 200
    job_id = start_response.json()["jobId"]

    deadline = time.time() + 5
    status_payload = {}
    while time.time() < deadline:
        status_response = client.get(f"/api/benchmark/jobs/{job_id}")
        assert status_response.status_code == 200
        status_payload = status_response.json()
        assert status_payload["total"] == 1
        assert 0 <= status_payload["done"] <= 1
        assert 0 <= status_payload["percent"] <= 100
        if status_payload["status"] == "completed":
            break
        time.sleep(0.05)

    assert status_payload["status"] == "completed"
    assert status_payload["done"] == 1
    assert status_payload["result"]["tasks"][0]["modelAnswer"]


class _FakeBenchmarkWorkspace:
    def fill_tasks_with_progress(self, payload, on_progress=None):
        tasks = [dict(task) for task in payload.get("tasks", [])]
        result = {**payload, "tasks": tasks}
        total = len(tasks)
        for index, task in enumerate(tasks, start=1):
            task.update({"modelAnswer": "2024、2025", "evidence": [], "status": "success", "latencyMs": 1})
            if on_progress:
                on_progress(index, total, task)
        return result


def test_api_models_returns_catalog_without_api_key(tmp_path):
    app = create_app(
        Settings(
            storage_dir=str(tmp_path / "storage"),
            database_path=str(tmp_path / "app.db"),
            llm_api_key="secret-token",
        )
    )
    client = TestClient(app)

    response = client.get("/api/models")

    assert response.status_code == 200
    payload = response.json()
    assert payload["baseUrl"] == "http://218.28.9.108:50053/v1"
    assert payload["defaultModel"] == "xfusion/DeepSeek-V4-Flash"
    assert payload["apiKeyConfigured"] is True
    assert "secret-token" not in response.text
    assert any(model["id"] == "kimi-k2.6" for model in payload["models"])


def test_api_exposes_insight_pack(tmp_path):
    app = create_app(Settings(storage_dir=str(tmp_path / "storage"), database_path=str(tmp_path / "app.db")))
    client = TestClient(app)

    response = client.get("/api/insights")

    assert response.status_code == 200
    payload = response.json()
    assert payload["summary"]["documentsTotal"] == 0
    assert payload["sourceCoverage"]["pages"] == 0
    assert payload["suggestedQuestions"] == []
