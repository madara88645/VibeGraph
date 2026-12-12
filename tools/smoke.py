"""Opt-in production browser tests. Use a local server, never a live deployment.

Run python -m tools.smoke --url http://127.0.0.1:8000 after building explorer.
Use --only offline to test a single-file report without a server.
Requires Playwright for Python and the selected engine. AI requests are intercepted.
"""

import argparse
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import Browser, Page, Route, expect, sync_playwright

from app.lab.engine import grade, schedule
from app.lab.starter import starter
from tools.example_project import build, write_sources
from tools.offline import save_report


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def download(page: Page, locator) -> bytes:
    with page.expect_download(timeout=15000) as saved:
        locator.click()
    return saved.value.path().read_bytes()


def find(page: Page, query: str) -> None:
    page.keyboard.press("Control+k")
    search = page.locator(".search-input")
    expect(search).to_be_focused()
    search.fill(query)
    page.locator(".search-result-item").first.wait_for()
    search.press("Enter")
    page.locator(".node-intro").wait_for()


def check_demo(page: Page, mobile: bool) -> None:
    page.locator(".welcome-actions button").first.click()
    expect(page.locator(".vg-node-step")).to_have_count(4)
    expect(page.locator(".react-flow__controls-button").first).to_have_attribute(
        "aria-label", "Yakınlaştır" if mobile else "Zoom in"
    )
    require(
        page.locator(".vibe-header").evaluate("el => el.scrollWidth <= el.clientWidth"),
        "Header overflow",
    )
    search = page.locator(".search-bar").bounding_box()
    actions = page.locator(".top-actions").bounding_box()
    require(
        search is not None
        and actions is not None
        and (
            search["y"] >= actions["y"] + actions["height"]
            if mobile
            else abs(search["y"] - actions["y"]) < 8
        ),
        "Header controls overlap",
    )
    expect(page.locator(".inspector-content")).to_contain_text("create_step")
    if mobile:
        page.locator(".inspector .panel-title button").click()
    page.locator(".mode-btn").nth(3).click()
    page.locator(".inspector-content .vg-button.primary").click()
    page.locator(".baseline-name").wait_for()
    expect(page.locator(".project-stats b")).to_have_text(["1", "4", "1"])
    if not mobile:
        expect(page.locator(".all-files-btn")).to_have_attribute("aria-current", "true")
    report = download(
        page, page.locator(".inspector-content .vg-button.primary")
    ).decode()
    require(
        "test_focus_duration" in report and "create_step" in report,
        "Incomplete comparison checklist",
    )
    evidence = json.loads(download(page, page.locator(".review-downloads button").last))
    require(
        evidence["format"] == "vibegraph-review/1"
        and evidence["counts"] == {"changes": 1, "callers": 4, "testCandidates": 1}
        and evidence["testCandidates"][0]["symbol"] == "test_focus_duration",
        "JSON export and comparison disagree",
    )
    page.locator(".symbol-link").first.click()
    page.locator(".panel-actions .vg-button.primary").click()
    text = page.locator(".brief-dialog textarea").input_value()
    require(
        "create_step" in text
        and ("İnceleme sırası" if mobile else "Review order") in text,
        "Wrong context",
    )
    page.locator(".brief-dialog input").fill("Fix the task")
    page.locator(".brief-lab").click()
    page.locator(".lab-page").wait_for()
    expect(page.locator(".lab-page .lab-split:visible textarea").first).to_have_value(
        "Fix the task"
    )
    context = page.locator(".lab-page .lab-split:visible textarea").nth(2).input_value()
    require(
        "create_step" in context and "Fix the task" not in context,
        "Lab repeated the task in the brief",
    )
    page.locator(".lab-nav nav button").first.click()
    page.locator(".lab-results").wait_for()
    expect(page.locator(".lab-results .lab-group")).to_have_count(3)
    require(
        page.locator(".lab-page").evaluate("el => el.scrollWidth <= el.clientWidth"),
        "Agent Lab overflow",
    )
    page.locator(".lab-link").click()
    expect(page.locator(".lab-page")).not_to_be_visible()
    expect(page.locator(".node-intro h2")).to_have_text("create_step")
    page.locator(".panel-actions button").nth(3).click()
    expect(page.locator(".ep-copy")).to_contain_text("35")
    page.locator(".ep-close").click()
    page.locator(".panel-actions button").nth(2).click()
    expect(page.locator(".code-panel-content")).to_contain_text("def create_step")
    page.locator(".code-panel-close").last.click()
    page.locator(".chat-fab").click()
    page.locator(".demo-chat-chip").first.click()
    expect(page.locator(".chat-message-assistant")).to_contain_text("35")
    page.locator(".chat-drawer-close").click()
    # Mobile inspectors cover the header until the user returns to the graph.
    page.locator(".lab-link").click()
    expect(page.locator(".lab-results")).to_be_visible()
    page.locator(".lab-link").click()
    page.locator(".top-actions .top-link[aria-expanded]").first.click()
    expect(page.locator(".lp-bar-node")).not_to_be_empty()
    page.locator(".lp-bar-nav").last.click()
    expect(page.locator(".lp-bar-step")).to_contain_text("2")
    page.locator(".lp-bar-close").click()
    page.locator(".runner-trigger").click()
    page.locator(".sim-btn-play").click()
    expect(page.locator(".sim-step strong")).to_have_text("1")
    page.locator(".sim-btn-pause").click()
    page.locator(".ghost-run-summary").wait_for()
    page.locator(".runner-trigger").click()
    if not mobile:
        for suffix in ["png", "svg", "snapshot"]:
            page.locator(".export-trigger").click()
            item = {"png": 1, "svg": 2, "snapshot": 0}[suffix]
            data = download(page, page.locator(".export-menu-item").nth(item))
            if suffix == "png":
                require(
                    data.startswith(b"\x89PNG") and len(data) > 12000, "Invalid PNG"
                )
            if suffix == "svg":
                require(
                    b"<svg" in data[:200] and b"react-flow" in data,
                    "Invalid SVG",
                )
            if suffix == "snapshot":
                require(
                    json.loads(data)["format"] == "vibegraph/1"
                    and b"def create_step" not in data,
                    "Unexpected snapshot content",
                )
        symbol = page.locator(".react-flow__node").first
        symbol.focus()
        label = symbol.locator(".vg-node-label").inner_text()
        symbol.press("Enter")
        expect(page.locator(".node-intro h2")).to_have_text(label)
    require(
        page.evaluate("document.documentElement.scrollWidth <= innerWidth"),
        "Horizontal overflow",
    )


def check_project(page: Page, directory: Path, requests: list) -> None:
    folder = directory / "checkout"
    write_sources(folder)
    (folder / ".env").write_text("IGNORED_VARIABLE=fixture\n")
    (folder / "node_modules").mkdir()
    (folder / "node_modules" / "skip.ts").write_text("export function excluded() {}")
    page.locator(".welcome-buttons .primary").click()
    with page.expect_response("**/api/upload-project") as response:
        page.locator("input[webkitdirectory]").set_input_files(str(folder))
    require(response.value.ok, "Folder rejected")
    raw_upload = response.value.request.post_data_buffer or b""
    require(
        b"checkout" in raw_upload
        and b"IGNORED_VARIABLE" not in raw_upload
        and b"excluded()" not in raw_upload,
        "Unrelated files sent",
    )
    page.locator(".react-flow__node").first.wait_for()
    require(
        not page.evaluate(
            "localStorage.getItem('vg_v1_graph')?.includes('ten percent discount')"
        ),
        "Docstrings persisted",
    )
    find(page, "pricing.py:2")
    expect(page.locator(".node-intro h2")).to_have_text("total")
    expect(page.locator(".node-intro")).to_contain_text("store/pricing.py")
    page.get_by_role("button", name="Source", exact=True).click()
    expect(page.locator(".code-panel-content")).to_contain_text("amount >= 100")
    page.locator(".code-panel-close").last.click()
    page.locator(".mode-btn").nth(3).click()
    page.get_by_role("button", name="Use current as baseline").click()
    page.locator(".upload-btn").click()
    with page.expect_response("**/api/upload-project") as response:
        page.locator('input[accept=".zip"]').set_input_files(
            directory / "checkout-after.zip"
        )
    require(response.value.ok, "Zip rejected")
    expect(page.locator(".project-stats b")).to_have_text(["1", "2", "1"])
    report = download(
        page, page.locator(".inspector-content .vg-button.primary")
    ).decode()
    require(
        "shipping_quote" not in report and "test_threshold" in report,
        "Incorrect impact for a duplicate symbol",
    )
    page.locator(".list-toggle").click()
    page.locator(".symbol-table input").fill("pricing")
    expect(page.locator(".symbol-table tbody tr")).to_have_count(1)
    page.locator(".symbol-table td button").click()
    expect(page.locator(".node-intro")).to_contain_text("store/pricing.py")
    expect(page.locator(".inspector-content")).not_to_contain_text("shipping_quote")
    page.get_by_role("button", name="Source", exact=True).click()
    expect(page.locator(".code-panel-content")).to_contain_text("amount >= 150")
    page.locator(".code-panel-close").last.click()
    find(page, "orderSummary")
    expect(page.locator(".inspector-content")).to_contain_text("formatPrice")
    page.get_by_role("button", name="Source", exact=True).click()
    expect(page.locator(".code-panel-content")).to_contain_text("currency(amount)")
    page.locator(".code-panel-close").last.click()
    require(not requests, "Unexpected AI requests before configuration")
    page.locator(".ai-link").click()
    select = page.locator(".settings-fields select").first
    require(select.locator("option").count() >= 9, "Provider list missing")
    select.select_option("openai")
    page.locator("#ai-settings-key").fill("synthetic-browser-test")
    page.locator(".connection-check button").click()
    expect(page.locator(".connection-check")).to_contain_text("Model listed")
    page.locator(".settings-actions button[type=submit]").click()
    page.get_by_role("button", name="Ask AI", exact=True).click()
    expect(page.locator(".ep-copy")).to_contain_text("Fixture explanation")
    page.locator(".ep-tab").last.click()
    expect(page.locator(".ep-copy")).to_contain_text("Fixture analogy")
    page.locator(".ep-close").click()
    page.locator(".chat-fab").click()
    page.locator(".chat-input").fill("What does this call?")
    page.locator(".chat-input").press("Enter")
    expect(page.locator(".chat-message-assistant")).to_contain_text("Fixture answer")
    expect(page.locator(".chat-message-assistant img")).to_have_count(0)
    page.locator(".chat-drawer-close").click()
    find(page, "summary.test.ts:5")
    expect(page.locator(".node-intro h2")).to_have_text("test #1")
    expect(page.locator(".inspector-content")).to_contain_text("orderSummary")
    page.locator(".chat-fab").click()
    expect(page.locator(".chat-message-assistant")).to_have_count(0)
    page.locator(".chat-drawer-close").click()
    require(
        [path for path, _, _ in requests]
        == ["/api/ai-check", "/api/explain", "/api/chat/stream"],
        "Duplicate requests or silent fallback",
    )
    for _, body, headers in requests:
        require(
            headers.get("x-vibegraph-provider") == "openai"
            and headers.get("authorization") == "Bearer synthetic-browser-test",
            "Wrong provider routing",
        )
        require("synthetic-browser-test" not in str(body), "Key in request payload")
    context = requests[-1][1]
    require(
        "formatPrice" in context["callees"] and "currency" not in context["callees"],
        "Incorrect symbol grounding",
    )
    require(
        directory.parent.as_posix() + "/" not in context["project_context"]
        and "shipping_quote" not in context["project_context"],
        "Unrelated context",
    )
    page.locator(".ai-link").click()
    select.select_option("gemini")
    expect(page.locator("#ai-settings-key")).to_have_value("")
    select.select_option("openai")
    expect(page.locator("#ai-settings-key")).to_have_value("synthetic-browser-test")
    page.locator(".settings-actions .text-btn").click()
    expect(page.locator("#ai-settings-key")).to_have_value("")
    page.keyboard.press("Escape")
    require(
        not page.evaluate(
            "JSON.stringify([localStorage,sessionStorage]).includes('synthetic-browser-test')"
        ),
        "Clear key failed",
    )

    # Exercise #437 with uncached symbols on both sides of the credential
    # change. Snippet access depends on the upload, not on a provider key.
    def verify_source(query: str, fragment: str):
        find(page, query)
        with page.expect_response("**/api/snippet") as response:
            page.get_by_role("button", name="Source", exact=True).click()
        require(response.value.ok, "The uploaded source session was lost")
        expect(page.locator(".code-panel-content")).to_contain_text(fragment)
        page.locator(".code-panel-close").last.click()

    previous_requests = len(requests)
    verify_source("shipping_quote", "return total(weight)")
    page.locator(".ai-link").click()
    expect(select).to_have_value("openai")
    page.locator("#ai-settings-key").fill("synthetic-restored-test")
    page.locator(".settings-actions button[type=submit]").click()
    verify_source("test_threshold", "assert checkout(100)")
    page.reload()
    page.locator(".react-flow__node").first.wait_for()
    verify_source("orderSummary", "currency(amount)")
    require(len(requests) == previous_requests, "Source lookup invoked AI")
    page.locator(".ai-link").click()
    expect(page.locator("#ai-settings-key")).to_have_value("synthetic-restored-test")
    page.locator(".settings-actions .text-btn").click()
    page.keyboard.press("Escape")
    page.locator(".vg-brand").click()
    expect(page.locator(".welcome")).to_be_visible()
    page.locator(".resume-bar button").first.click()
    expect(page.locator(".react-flow__node").first).to_be_visible()
    page.locator(".vg-brand").click()
    page.locator(".resume-bar button").last.click()
    expect(page.locator(".welcome")).to_be_visible()
    require(
        not page.evaluate("localStorage.getItem('vg_v1_graph')"), "Clear project failed"
    )
    page.locator('input[accept*=".json"]').set_input_files(
        directory / "checkout.vibegraph.json"
    )
    expect(page.locator(".project-stats b")).to_have_text(["1", "2", "1"])
    page.locator(".symbol-link").first.click()
    expect(page.locator(".panel-actions")).not_to_contain_text("Ask AI")
    require(len(requests) == 3, "Unexpected request while reading a local map")


def check_lab(page: Page, requests: list) -> None:
    """Exercise the compiled app with a local catalog and intercepted paid requests."""
    page.locator(".lab-link").click()
    page.locator(".lab-results").wait_for()
    expect(page.locator(".lab-nav input")).not_to_be_visible()
    expect(page.locator(".lab-legend li")).to_have_count(2)
    page.get_by_label("Chart metric").select_option("tests")
    expect(page.locator(".lab-scores h2")).to_have_text("Relevant tests chosen")
    page.get_by_role("combobox", name="Exercise", exact=True).select_option("checkout")
    expect(page.locator(".lab-details .lab-evidence")).to_have_count(9)
    page.locator(".lab-pairs summary").click()
    pairs = page.locator(".lab-pairs table").first.locator("tbody tr")
    expect(pairs).to_have_count(3)
    for metric in ("solved", "tests"):
        page.get_by_label("Outcome to compare").select_option(metric)
        differences = 0
        for pair in pairs.all():
            counts = [int(n) for n in pair.locator("td").all_text_contents()]
            require(sum(counts) == 3, "Pair totals did not follow the exercise filter")
            differences += counts[0] + counts[1]
        expect(page.locator(".lab-pair-differences tbody tr")).to_have_count(
            differences
        )
    page.locator(".lab-matching summary").click()
    expect(page.locator(".lab-matching table")).to_have_count(2)
    expect(page.get_by_label("Table metric")).to_have_value("tests")
    page.locator(".lab-matching tbody button").first.click()
    expect(page.locator(".lab-visual")).to_be_focused()
    page.get_by_label("Table metric").select_option("cost")
    expect(page.get_by_label("Chart metric")).to_have_value("cost")
    page.get_by_role("button", name="Enter rates for each model").click()
    prices = page.locator(".lab-results .lab-rates input")
    expect(prices).to_have_count(4)
    for value, field in enumerate(prices.all(), 1):
        field.fill(str(value))
    expect(page.locator(".lab-table tbody tr").first).to_contain_text("$")
    actions = page.locator(".lab-filters .lab-actions")
    saved = download(page, actions.locator("button").first)
    full = json.loads(saved)
    require(
        len(full["rows"]) == 27 and full["provider"] == "local",
        "Incomplete measurement download",
    )
    md = download(page, actions.locator("button").last).decode()
    require(
        md.count("GGUF SHA-256") == 2 and "$" in md and "Paired results" in md,
        "Missing comparison in Markdown",
    )
    upload = page.get_by_label("Results JSON")

    def send(data):
        upload.set_input_files(
            {
                "name": "lab.json",
                "mimeType": "application/json",
                "buffer": json.dumps(data).encode(),
            }
        )

    send({**full, "rows": full["rows"][1:]})
    expect(page.locator(".lab-page [role=alert]")).to_be_visible()
    send({**full, "secret": "private-field"})
    expect(page.locator(".lab-page [role=alert]")).not_to_be_visible()
    expect(page.locator(".lab-noteline")).to_contain_text("Imported")
    require(
        json.loads(download(page, actions.locator("button").first)) == full,
        "Unknown report fields leaked",
    )
    require(not requests, "The results viewer sent an AI request")
    page.get_by_role("button", name="Run a model").click()
    run = page.get_by_role("button", name="Run · 3 requests")
    expect(run).to_be_disabled()
    page.locator(".lab-chips button").last.click()
    expect(page.locator(".lab-preview pre")).to_contain_text("vibegraph-trace")
    page.locator(".lab-connection button").click()
    page.locator(".settings-fields select").first.select_option("openai")
    page.locator("#ai-settings-key").fill("synthetic-lab-test")
    page.locator(".settings-actions button[type=submit]").click()
    expect(run).to_be_enabled()
    budget = page.locator(".lab-setup .lab-rates")
    budget.locator("summary").click()
    expect(budget).to_contain_text("3072 tokens")
    page.get_by_label("Planned input rate").fill("1")
    page.get_by_label("Planned output rate").fill("2")
    expect(budget.locator("[role=status]")).to_contain_text("$")
    require(not requests, "The ready state made a trial request")
    run.click()
    expect(page.locator(".lab-noteline")).to_contain_text("Measured with your provider")
    require(len(requests) == 3, "Expected one trial per condition")
    expected = schedule(["checkout"], 1, 41)
    for (path, body, headers), row in zip(requests, expected, strict=True):
        require(
            path == "/api/lab/trial"
            and set(body) == {"revision", "caseId", "model", "mode"},
            "Unexpected body",
        )
        require(
            body["mode"] == row["mode"] and body["caseId"] == "checkout",
            "Incorrect trial order",
        )
        require(
            headers.get("x-vibegraph-provider") == "openai"
            and headers.get("authorization") == "Bearer synthetic-lab-test",
            "Incorrect trial provider",
        )
    exported = download(page, actions.locator("button").first)
    require(
        b"synthetic-lab-test" not in exported and b"private-field" not in exported,
        "Sensitive data escaped",
    )
    require(
        all(r["checks"] == 4 for r in json.loads(exported)["rows"]),
        "Incorrect recorded result",
    )
    page.locator(".lab-link").click()
    page.locator(".welcome").wait_for()
    page.locator(".lab-link").click()
    expect(page.locator(".lab-noteline")).to_contain_text("Measured with your provider")
    expect(page.locator(".lab-table tbody tr").first).to_contain_text("$")
    # Restore the first row as a checkpoint, with no provider key in the file.
    # Opening it must neither trigger a paid request nor repeat the first row.
    recorded = json.loads(exported)
    checkpoint = {
        **recorded,
        "format": "vibegraph-progress/1",
        "rows": recorded["rows"][:1],
    }
    page.get_by_role("button", name="Run a model").click()
    page.get_by_label("Paused model run").set_input_files(
        {
            "name": "vibegraph-progress.json",
            "mimeType": "application/json",
            "buffer": json.dumps(checkpoint).encode(),
        }
    )
    resume = page.get_by_role("button", name="Resume · 2 requests")
    expect(resume).to_be_enabled()
    require(len(requests) == 3, "File import issued an AI request")
    resume.click()
    expect(page.locator(".lab-noteline")).to_contain_text("Resumed from a file")
    require(
        [body["mode"] for _, body, _ in requests[3:]]
        == [row["mode"] for row in expected[1:]],
        "Resume repeated a completed request",
    )


def check_field_trials(page: Page) -> None:
    """Read an example kit and take three external observations without a server."""
    page.get_by_role("button", name="My project", exact=True).click()
    archive = download(
        page, page.get_by_role("button", name="Fill example and download ZIP")
    )
    require(
        archive.startswith(b"PK") and b"checkout-lab/check.py" in archive,
        "Missing checkout starter",
    )
    page.get_by_label("Agent and model").fill("Example local agent")
    page.get_by_role("button", name="Prepare trials").click()
    for index in range(3):
        expect(page.locator(".lab-kicker")).to_have_text(f"Trial {index + 1} / 3")
        page.locator(".lab-page").evaluate(
            "el => { if(el.scrollTop !== 0) throw new Error('Unscrolled trial') }"
        )
        if index == 0:
            page.get_by_label("JUnit report").set_input_files(
                {
                    "name": "unrelated.xml",
                    "mimeType": "application/xml",
                    "buffer": b'<testsuite><testcase name="wrong-project"/></testsuite>',
                }
            )
            expect(page.locator(".lab-junit [role=alert]")).to_contain_text("All four")
        checks = starter()["testNames"]
        cases = "".join(
            f'<testcase name="{name}">'
            + ('<failure message="PRIVATE"/>' if index == 0 and i == 1 else "")
            + "</testcase>"
            for i, name in enumerate(checks)
        )
        xml = ("<testsuite>" + cases + "</testsuite>").encode()
        page.get_by_label("JUnit report").set_input_files(
            {"name": "result.xml", "mimeType": "application/xml", "buffer": xml}
        )
        expect(page.locator(".lab-junit small")).to_contain_text(
            "1 failed" if index == 0 else "4 passed"
        )
        result = page.locator("select[name=passed]")
        if index == 0:
            expect(result).to_have_value("no")
        else:
            result.select_option("yes")
        page.locator("select[name=relevant]").select_option("yes")
        page.locator("input[name=unrelated]").fill(str(index))
        page.get_by_label("Elapsed seconds").fill(str(31 + index))
        page.locator(".lab-confirm input").check()
        page.locator(".lab-setup button[type=submit]:visible").click()
        if index == 0:
            # Simulate losing the tab. Only the user's explicit private file
            # should be needed to restore both instructions and counts.
            prompt = page.get_by_label("Trial prompt").input_value()
            page.locator(".lab-study summary").click()
            draft = download(page, page.get_by_role("button", name="Save private file"))
            require(b"retail orders" in draft and b"PRIVATE" not in draft, "Draft data")
            page.get_by_role("button", name="End early").click()
            page.get_by_role("button", name="Discard partial results").click()
            page.locator(".lab-study summary").click()
            page.get_by_role("button", name="Clear draft").click()
            page.get_by_role("button", name="Clear fields").click()
            expect(page.get_by_label("Agent and model")).to_have_value("")
            page.locator(".lab-study summary").click()
            page.get_by_label("Private study file").set_input_files(
                {"name": "study.json", "mimeType": "application/json", "buffer": draft}
            )
            expect(page.get_by_label("Saved instructions")).to_be_visible()
            page.get_by_role("button", name="Resume at trial 2").click()
            expect(page.get_by_label("Trial prompt")).to_have_value(prompt)
    expect(page.locator(".lab-noteline")).to_contain_text("recorded manually")
    blob = download(page, page.locator(".lab-filters .lab-actions button").first)
    saved = json.loads(blob)
    require(
        saved["format"] == "vibegraph-field/1"
        and [r["junit"]["failed"] for r in saved["rows"]] == [1, 0, 0],
        "Lost test counts",
    )
    require(
        all(
            word not in blob
            for word in (
                b"PRIVATE",
                b"Trace before editing",
                b"pricing.py",
                b"check.py",
                b"retail orders",
            )
        ),
        "Trial data in export",
    )


def check_offline(page: Page, directory: Path) -> None:
    """No URL, server, service worker, HTTP requests or external storage."""
    page.context.set_offline(True)
    network = []
    page.on(
        "request",
        lambda request: (
            network.append(request.url)
            if urlsplit(request.url).scheme in {"http", "https"}
            else None
        ),
    )
    report = directory / "example.html"
    save_report(report)
    page.set_content(report.read_text(encoding="utf-8"))
    check_demo(page, False)
    project = json.loads((directory / "checkout.vibegraph.json").read_bytes())
    save_report(report, project)
    page.goto("about:blank")
    page.set_content(report.read_text(encoding="utf-8"))
    expect(page.locator(".project-stats b")).to_have_text(["1", "2", "1"])
    page.locator(".jsx-switch input").check()
    find(page, "Price.tsx Price")
    expect(page.locator(".inspector-content")).to_contain_text("Receipt")
    page.locator(".panel-actions button").first.click()
    expect(page.locator(".react-flow__edge-text").first).to_contain_text("JSX")
    page.locator(".vg-brand").click()
    page.locator(".lab-link").click()
    check_field_trials(page)
    require(not network, "The offline viewer tried to use the network")


def scenario(browser: Browser, url: str, name: str, directory: Path) -> None:
    mobile = name == "mobile"
    page = browser.new_page(
        viewport={"width": 390 if mobile else 1440, "height": 844 if mobile else 920},
        color_scheme="dark" if mobile else "light",
        reduced_motion="reduce" if mobile else "no-preference",
    )
    page.set_default_timeout(7000)
    errors: list[str] = []
    requests: list[tuple] = []
    page.on("pageerror", lambda exc: errors.append(str(exc)[:160]))
    page.on(
        "console",
        lambda msg: errors.append(msg.text[:160]) if msg.type == "error" else None,
    )

    def intercept(route: Route):
        request = route.request
        target = urlsplit(request.url)
        if target.scheme in ("http", "https") and target.netloc != urlsplit(url).netloc:
            errors.append("Unexpected external resource")
            route.abort()
            return
        if target.path in (
            "/api/lab/trial",
            "/api/ai-check",
            "/api/explain",
            "/api/chat",
            "/api/chat/stream",
            "/api/ghost-narrate",
        ):
            requests.append((target.path, request.post_data_json, request.headers))
            if target.path == "/api/lab/trial":
                # Fixed browser fixture. No credentials or prompts leave the test context.
                payload = request.post_data_json
                if not isinstance(payload, dict):
                    raise AssertionError("Expected a JSON trial object")
                answer = {
                    "file": "store/pricing.py",
                    "value": 100,
                    "test": "tests/test_checkout.py",
                }
                route.fulfill(
                    json={
                        **payload,
                        "provider": "openai",
                        "decoding": "object",
                        "elapsedMs": 50,
                        "inputTokens": 50,
                        "outputTokens": 22,
                        **grade("checkout", json.dumps(answer)),
                    }
                )
            elif target.path == "/api/ai-check":
                route.fulfill(json={"listed": True})
            elif target.path == "/api/chat/stream":
                route.fulfill(
                    content_type="text/event-stream",
                    body="data: Fixture answer\n\ndata: ![tracker](https://invalid.example/image)\n\ndata: [DONE]\n\n",
                )
            elif target.path == "/api/explain":
                route.fulfill(
                    json={
                        "explanation": {
                            "technical": "Fixture explanation",
                            "analogy": "Fixture analogy",
                            "key_takeaway": "Fixture takeaway",
                        }
                    }
                )
            else:
                route.abort()
        else:
            route.continue_()

    page.route("**/*", intercept)
    try:
        if name == "offline":
            check_offline(page, directory)
            require(not errors, f"Browser errors: {errors[:5]}")
            print("Passed", name, flush=True)
            return
        page.goto(url + ("/?lang=tr" if mobile else "/"))
        page.locator(".welcome").wait_for()
        expect(page.locator("html")).to_have_attribute("lang", "tr" if mobile else "en")
        if name == "lab":
            check_lab(page, requests)
        elif name == "project":
            check_project(page, directory, requests)
        else:
            check_demo(page, mobile)
            require(not requests, "The demo requested AI")
        require(not errors, f"Browser errors: {errors[:5]}")
        print("Passed", name, flush=True)
    except Exception:
        print("Failed", name, errors[:5], flush=True)
        raise
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument(
        "--browser", choices=["chromium", "firefox", "webkit"], default="chromium"
    )
    parser.add_argument(
        "--only", choices=["desktop", "mobile", "project", "lab", "offline"]
    )
    args = parser.parse_args()
    require(
        urlsplit(args.url).hostname in {"localhost", "127.0.0.1", "::1"},
        "Run against a local build only",
    )
    with TemporaryDirectory() as tmp, sync_playwright() as playwright:
        directory = Path(tmp)
        build(directory)
        engine = getattr(playwright, args.browser)
        executable = shutil.which("chromium") if args.browser == "chromium" else None
        browser = engine.launch(executable_path=executable)
        try:
            for case in (
                [args.only]
                if args.only
                else ["desktop", "mobile", "project", "lab", "offline"]
            ):
                scenario(browser, args.url.rstrip("/"), case, directory)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
