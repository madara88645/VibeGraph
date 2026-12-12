"""Verify a running VibeGraph API without credentials, uploads or inference."""

import argparse

import httpx


def _languages(data: dict) -> bool:
    return {"python", "javascript", "typescript"}.issubset(
        item["id"] for item in data["languages"] if item["extensions"]
    )


def _catalog(data: dict) -> bool:
    return any(
        item["id"] == data["provider"] and item["defaultModel"] in item["allowedModels"]
        for item in data["providers"]
    )


def _lab(data: dict) -> bool:
    # A split UI/API deployment can pass health checks but still return a
    # stale catalog. Only inspect public metadata, never trigger a trial.
    revision = data["revision"]
    tasks = [task["id"] for task in data["tasks"]]
    return (
        bool(revision and tasks and data["skill"] and data["starter"]["zip"])
        and all(task in data["rubric"] for task in tasks)
        and bool(data["recordings"])
        and all(
            run["revision"] == revision
            and run["cases"] == tasks
            and type(run["repeats"]) is int
            and run["repeats"] > 0
            and len(run["rows"]) == len(tasks) * run["repeats"] * 3
            for run in data["recordings"]
        )
    )


def verify(client: httpx.Client) -> bool:
    passed = True
    for route, check in [
        ("health", lambda data: data["status"] == "ok"),
        ("languages", _languages),
        ("ai-config", _catalog),
        ("lab", _lab),
    ]:
        path = f"/api/{route}"
        try:
            response = client.get(path)
            response.raise_for_status()
            if not check(response.json()):
                raise ValueError("Unexpected content")
        except httpx.HTTPStatusError as exc:
            print(f"[FAIL] {path} returned HTTP {exc.response.status_code}")
        except httpx.RequestError:
            print(f"[FAIL] Cannot reach {path}")
        except (KeyError, ValueError, TypeError):
            print(f"[FAIL] {path} did not return the expected JSON")
        else:
            print(f"[PASS] {path}")
            continue
        passed = False
    return passed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    with httpx.Client(base_url=args.url, timeout=8) as client:
        return 0 if verify(client) else 1


if __name__ == "__main__":
    raise SystemExit(main())
