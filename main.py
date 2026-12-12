import argparse
import json
import ipaddress
from pathlib import Path
import os
import shutil
import subprocess
import webbrowser
import sys
from analyst.analyzer import CodeAnalyzer
from analyst.revision import revision_snapshot, working_tree_paths
from analyst.exporter import GraphExporter, portable_snapshot
from teacher.basic_reporter import BasicTeacher
from rich.console import Console
from rich.panel import Panel
from rich.markdown import Markdown
import uvicorn
from app import create_app
from tools.frontend import ROOT, ensure_viewer

console = Console()
warning_console = Console(stderr=True)


def setup_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="VibeGraph • code explorer")
    parser.add_argument(
        "command",
        choices=[
            "analyze",
            "export",
            "snapshot",
            "report",
            "review",
            "context",
            "start",
        ],
        help="Command to run",
    )
    parser.add_argument(
        "target",
        nargs="?",
        default=".",
        help="Target file or directory to analyze (default: current directory)",
    )
    parser.add_argument(
        "--out",
        help="Output file for export, snapshot, report, review or context",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Start the local server without opening a browser",
    )
    comparison = parser.add_mutually_exclusive_group()
    comparison.add_argument(
        "--base",
        metavar="REV",
        help="Compare with a local Git revision (review defaults to HEAD)",
    )
    comparison.add_argument(
        "--before",
        metavar="DIR",
        help="Compare with an older project folder, including unpacked releases without Git",
    )
    parser.add_argument(
        "--rebuild",
        action="store_true",
        help="Rebuild the standalone viewer before creating a report",
    )
    parser.add_argument(
        "--depth",
        type=int,
        choices=[1, 2, 3, 5, 10],
        help="Review callers up to this many hops (default 3)",
    )
    parser.add_argument(
        "--include-jsx",
        action="store_true",
        help="Include JSX component use sites in review or context",
    )
    parser.add_argument(
        "--lang",
        choices=["en", "tr"],
        help="Output language for review or context (default en)",
    )
    parser.add_argument(
        "--format", choices=["md", "json"], help="Review format (default md)"
    )
    parser.add_argument(
        "--symbol", help="Focus for context, e.g. Cart.total or store/cart.py:20"
    )
    parser.add_argument(
        "--task",
        choices=["change", "debug", "explain"],
        help="Context task (default change)",
    )
    parser.add_argument(
        "--goal",
        help="Optional task description for the context (up to 480 characters)",
    )
    parser.add_argument(
        "--budget",
        type=int,
        choices=[500, 1000, 2000, 4000],
        help="Approximate token budget for context (default 1000)",
    )
    return parser


def local_analyzer(target):
    try:
        return CodeAnalyzer(include_paths=working_tree_paths(Path(target).resolve()))
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc


def handle_analyze(args):
    console.print(Panel(f"[bold green]Analyzing {args.target}...[/bold green]"))

    # 1. Analyze
    analyzer = local_analyzer(args.target)
    result = analyzer.analyze_file(args.target)

    if "error" in result:
        console.print(f"[bold red]Error:[/bold red] {result['error']}")
        return

    graph = result["graph"]

    # 2. Teach
    teacher = BasicTeacher()
    lesson_content = teacher.generate_lesson(graph, args.target)

    # 3. Display
    console.print(
        Panel(Markdown(lesson_content), title="Vibe Lesson", border_style="blue")
    )


def handle_export(args):
    console.print(
        Panel(f"[bold green]Exporting analysis of {args.target}...[/bold green]")
    )

    # 1. Analyze
    analyzer = local_analyzer(args.target)
    result = analyzer.analyze_file(args.target)

    if "error" in result:
        console.print(f"[bold red]Error:[/bold red] {result['error']}")
        return

    graph = result["graph"]

    # 2. Export
    exporter = GraphExporter()

    output_path = args.out or "graph_data.json"
    exporter.export_to_react_flow(graph, output_path)

    console.print(f"[bold blue]Graph exported to:[/bold blue] {output_path}")


def _local_map(target: Path, name: str) -> dict:
    result = local_analyzer(target).analyze_file(str(target))
    if "error" in result:
        raise SystemExit(result["error"])
    if not result["graph"]:
        raise SystemExit("No supported definitions or calls were found.")
    data = portable_snapshot(result["graph"], name[:180])
    if result.get("errors"):
        data["meta"]["incomplete"] = True
        for error in result["errors"]:
            warning_console.print(error, markup=False, style="yellow")
    if data["meta"]["truncated"]:
        warning_console.print(
            "Summary graph only. The project exceeds the 10,000 node limit."
        )
    return data


def _snapshot_data(args):
    target = Path(args.target).resolve()
    before = getattr(args, "before", None)
    base = getattr(args, "base", None)
    if before is not None:
        if not before or not Path(before).is_dir() or not target.is_dir():
            raise SystemExit("Use two existing project directories with --before.")
    data = _local_map(target, target.name or "Project")
    if before is not None:
        previous = Path(before).resolve()
        # Each root has its own relative paths and Git exclusions. Include a
        # role label since unpacked releases often have the same folder name.
        data["baseline"] = _local_map(previous, f"{previous.name[:158]} · before")
    elif isinstance(base, str) and base:
        try:
            data["baseline"] = revision_snapshot(target, base)
        except ValueError as exc:
            raise SystemExit(
                f"{exc} To compare two folders, use --before DIR."
            ) from exc
    if (
        len(data["edges"]) > 50000
        or len(data.get("baseline", {}).get("edges", [])) > 50000
    ):
        raise SystemExit(
            "Choose a smaller directory. The explorer supports up to 50,000 edges per map."
        )
    if len(json.dumps(data, ensure_ascii=False).encode("utf-8")) >= 15 * 1024 * 1024:
        raise SystemExit(
            "Choose a smaller directory. The explorer supports snapshots up to 15 MB."
        )
    return data


def handle_snapshot(args):
    data = _snapshot_data(args)
    path = Path(args.out or f"{data['name']}.vibegraph.json")
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")
    console.print(f"Saved {len(data['nodes'])} nodes to {path}", markup=False)


def handle_report(args):
    from tools.offline import save_report

    data = _snapshot_data(args)
    path = Path(args.out or f"{data['name']}.vibegraph.html")
    try:
        save_report(path, data, rebuild=args.rebuild)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc
    console.print(
        f"Saved an offline map to {path}. Review paths and symbol names before sharing.",
        markup=False,
    )


def handle_agent_export(args):
    node = shutil.which("node")
    if not node:
        raise SystemExit(
            "Install Node.js to run review or context. No npm install is required."
        )
    if args.command == "review" and args.before is None:
        args.base = args.base or "HEAD"
    project = _snapshot_data(args)
    options = {
        "command": args.command,
        "language": args.lang or "en",
        "depth": args.depth or 3,
        "jsx": args.include_jsx,
        "format": args.format or "md",
        "task": args.task or "change",
        "goal": args.goal or "",
        "symbol": (args.symbol or "").strip(),
        "budget": args.budget or 1000,
    }
    payload = json.dumps({"project": project, "options": options}, ensure_ascii=False)
    try:
        result = subprocess.run(
            [node, str(ROOT / "tools" / "agent.mjs")],
            input=payload.encode("utf-8"),
            capture_output=True,
            check=True,
            timeout=60,
            cwd=ROOT,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        if (
            isinstance(exc, subprocess.CalledProcessError)
            and exc.returncode == 2
            and exc.stderr
        ):
            raise SystemExit(exc.stderr.decode("utf-8", errors="replace")) from exc
        raise SystemExit(
            f"Cannot build the {args.command}. Check the directory, map limits and Node.js version."
        ) from exc
    if args.out:
        path = Path(args.out)
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(result.stdout)
        console.print(f"Saved the {args.command} to {path}", markup=False)
    else:
        sys.stdout.write(result.stdout.decode("utf-8"))


class LocalServer(uvicorn.Server):
    """Wait until the server is listening before opening the default browser."""

    async def startup(self, sockets=None):
        await super().startup(sockets)
        if self.started:
            webbrowser.open(self.url)

    url: str


def handle_start(args):
    snapshot = _snapshot_data(args)
    try:
        ensure_viewer()
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", 8000))
    try:
        address = ipaddress.ip_address(host)
        if address.version == 6:
            browser_host = "[::1]" if address.is_unspecified else f"[{host}]"
        else:
            browser_host = "127.0.0.1" if address.is_unspecified else host
    except ValueError:
        browser_host = host
    url = f"http://{browser_host}:{port}/?project=local"
    console.print(f"Local map available at {url}", markup=False)
    application = create_app(local_graph=snapshot)
    if args.no_browser:
        uvicorn.run(application, host=host, port=port)
    else:
        server = LocalServer(uvicorn.Config(application, host=host, port=port))
        server.url = url
        server.run()


def main():
    parser = setup_parser()
    args = parser.parse_args()

    if (args.before is not None or args.base is not None) and args.command not in {
        "snapshot",
        "report",
        "review",
        "start",
    }:
        parser.error(
            "--base and --before are available with snapshot, report, review and start."
        )
    if args.rebuild is True and args.command != "report":
        parser.error("--rebuild is available with report.")
    if args.command != "review" and (args.depth or args.format):
        parser.error("--depth and --format are only available with review.")
    if args.command not in {"review", "context"} and (args.lang or args.include_jsx):
        parser.error("--lang and --include-jsx are available with review and context.")
    if args.command == "context":
        if not args.symbol or not args.symbol.strip():
            parser.error("context needs --symbol NAME or --symbol PATH:LINE.")
        if len(args.goal or "") > 480:
            parser.error("--goal must be 480 characters or fewer.")
    elif any(
        value is not None for value in (args.symbol, args.task, args.budget, args.goal)
    ):
        parser.error(
            "--symbol, --task, --goal and --budget are only available with context."
        )
    if args.no_browser and args.command != "start":
        parser.error("--no-browser is available with start.")
    if args.command in {"review", "context"}:
        handle_agent_export(args)
    elif args.command == "report":
        handle_report(args)
    elif args.command == "analyze":
        handle_analyze(args)
    elif args.command == "export":
        handle_export(args)
    elif args.command == "snapshot":
        handle_snapshot(args)
    elif args.command == "start":
        handle_start(args)


if __name__ == "__main__":
    main()
