import sys

import pytest

from validate_report import check_review, main


@pytest.mark.parametrize("data", [[], [{"legacy": True}]])
def test_legacy_testing_reports(data):
    check_review(data)


def test_invalid_file_and_read_errors(tmp_path, monkeypatch):
    file = tmp_path / "report.json"
    monkeypatch.setattr(sys, "argv", ["validate_report.py", str(file)])
    assert main() == 1
    file.write_text("invalid json")
    assert main() == 1
    file.write_text("[]")
    assert main() == 0


@pytest.fixture
def review():
    symbol = {"symbol": "price", "path": "price.py", "type": "function", "line": 1}
    return {
        "analysis": "static",
        "format": "vibegraph-review/1",
        "depth": 1,
        "counts": {"changes": 1, "callers": 1, "testCandidates": 0},
        "changes": [{**symbol, "kind": "changed"}],
        "callers": [{**symbol, "distance": 1, "evidence": {"version": "baseline"}}],
        "testCandidates": [],
    }


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("format", "vibegraph/1"),
        ("depth", False),
        ("depth", 0),
        ("counts", None),
        ("analysis", "runtime"),
        ("callers", []),
        ("changes", [{}]),
        ("testCandidates", None),
    ],
)
def test_bad_review_shape(review, key, value):
    with pytest.raises(ValueError):
        check_review({**review, key: value})


def test_inconsistent_change_or_evidence(review):
    check_review(review)
    for row, key, value in (
        ("changes", "kind", "pending"),
        ("callers", "distance", 2),
        ("callers", "evidence", {"version": "invalid"}),
    ):
        with pytest.raises(ValueError):
            check_review({**review, row: [{**review[row][0], key: value}]})
