"""A project map must be reproducible and anchored to actual definitions."""

import json
from pathlib import Path

import pytest

from analyst.analyzer import CodeAnalyzer
from analyst.exporter import GraphExporter


def build(root: Path, files: dict[str, str]):
    for path, source in files.items():
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(source, encoding="utf-8")
    result = CodeAnalyzer().analyze_file(str(root))
    assert not result["errors"]
    return result["graph"]


def test_duplicate_definitions_keep_their_files_and_aliased_calls(tmp_path):
    graph = build(
        tmp_path,
        {
            "left/service.py": "def normalize(): return 1\ndef run(): return normalize()",
            "right/service.py": "def normalize(): return 2\ndef run(): return normalize()",
            "cli.py": "from left.service import run as go\ndef main(): return go()",
            "other.py": "def unbound(): return run()",
        },
    )
    for directory in ("left", "right"):
        prefix = f"{directory}/service.py::"
        assert list(graph.successors(prefix + "run")) == [prefix + "normalize"]
        assert graph.nodes[prefix + "run"]["label"] == "run"
        assert graph.nodes[prefix + "run"]["path"] == f"{directory}/service.py"
    assert list(graph.successors("main")) == ["left/service.py::run"]
    assert list(graph.successors("unbound")) == ["unresolved:run"]


@pytest.mark.parametrize("ext", ["js", "ts", "tsx"])
def test_js_relative_imports_resolve_to_real_files(tmp_path, ext):
    graph = build(
        tmp_path,
        {
            "src/math/index.ts": "export function total() {return 1}",
            "src/b.ts": "export function total() {return 2}",
            f"src/cart/checkout.{ext}": """
import {total as sum} from '../math'
import * as b from '../b.js'
export function checkout() { return sum() + b.total() }
""",
        },
    )
    assert set(graph.successors("checkout")) == {
        "src/math/index.ts::total",
        "src/b.ts::total",
    }
    assert graph.has_edge("module:src.cart.checkout", "module:src.math")
    assert graph.has_edge("module:src.cart.checkout", "module:src.b")


def test_module_names_do_not_merge_across_languages(tmp_path):
    graph = build(
        tmp_path, {"one.py": "def run(): pass", "one.js": "function run() {}"}
    )
    assert len(graph.nodes) == 4
    assert graph.has_edge("module:one.py", "one.py::run")
    assert graph.has_edge("module:one.js", "one.js::run")


def test_local_receiver_reassignment_and_nested_scope(tmp_path):
    graph = build(
        tmp_path,
        {
            "api.py": """
class Store:
    def read(self): pass
def handle():
    store = Store()
    store.read()
    def nested(store):
        store.read()
    store = None
    store.read()
    nested(store)
"""
        },
    )
    assert graph.has_edge("handle", "Store.read")
    assert graph.has_edge("handle", "handle.nested")
    assert graph.has_edge("handle", "unresolved:read")
    assert not graph.has_edge("handle.nested", "Store.read")


def test_ts_receiver_reassignment(tmp_path):
    graph = build(
        tmp_path,
        {
            "service.ts": """
class Store { read() { return 1 } }
function handle(other: any) {
  let store = new Store()
  store.read()
  store = other
  store.read()
}
"""
        },
    )
    assert graph.has_edge("handle", "Store.read")
    assert graph.has_edge("handle", "unresolved:read")
    assert graph["handle"]["Store.read"]["call_sites"] == [5]


def test_call_sites_and_relationship_kinds_survive_export(tmp_path):
    graph = build(
        tmp_path,
        {
            "pkg/a.py": "from .b import charge\ndef checkout():\n    charge()\n    charge()\n",
            "pkg/b.py": "def charge(): pass",
        },
    )
    data = GraphExporter().export_to_react_flow(graph)
    edges = {(e["source"], e["target"]): e["data"] for e in data["edges"]}
    assert edges["checkout", "charge"]["call_sites"] == [3, 4]
    assert edges["checkout", "charge"]["call_count"] == 2
    assert edges["checkout", "charge"]["resolution"] == "import"
    assert edges["module:pkg.a", "module:pkg.b"]["kind"] == "imports"
    assert edges["module:pkg.a", "checkout"]["kind"] == "contains"
    assert data["file_dependencies"] == [
        {
            "source_file": str(tmp_path / "pkg/a.py"),
            "target_file": str(tmp_path / "pkg/b.py"),
            "imports": ["charge"],
        }
    ]


def test_demo_chain_is_real_and_static_bundle_matches():
    result = CodeAnalyzer().analyze_file("app/demo_project")
    graph = result["graph"]
    route = [
        "handle_request",
        "build_daily_plan",
        "LearningPlanner.build_plan",
        "create_step",
    ]
    for source, target in zip(route, route[1:]):
        assert graph[source][target]["edge_type"] == "calls"
    assert graph["bootDashboard"]["ThemeController.setMode"]["resolution"] == "instance"
    assert graph["bootDashboard"]["DemoClient.fetchPlan"]["resolution"] == "instance"
    demo = json.loads(Path("explorer/public/demo_graph_data.json").read_text())
    assert demo == GraphExporter().export_to_react_flow(graph)


@pytest.mark.parametrize("ext", ["jsx", "tsx"])
def test_component_render_links_are_distinct_from_calls(tmp_path, ext):
    graph = build(
        tmp_path,
        {
            f"ui/Tile.{ext}": "export default function Product(){return <p/>}",
            "ui/index.ts": "export {default as Card} from './Tile';",
            f"ui/Counter.{ext}": "const Counter = React.memo(() => <b>1</b>); export default Counter",
            f"List.{ext}": """import {Card as Item} from './ui'
import Count from './ui/Counter'
import * as UI from './ui'
import {Icon} from 'external-lib'
export function List() {
  return <section><Count/><Icon/>{items.map(item => <Item/>)}
    <UI.Card></UI.Card></section>
}
""",
        },
    )
    assert graph["List"]["Product"] == {
        "edge_type": "renders",
        "render_sites": [6, 7],
        "resolution": "import",
    }
    assert graph["List"]["Counter"]["edge_type"] == "renders"
    assert set(graph.successors("List")) == {"Product", "Counter", "unresolved:map"}
    edges = GraphExporter().export_to_react_flow(graph)["edges"]
    assert any(
        e["target"] == "Product" and e["data"].get("render_sites") == [6, 7]
        for e in edges
    )


def test_default_aliases_reexports_and_cycles(tmp_path):
    graph = build(
        tmp_path,
        {
            "a.ts": "function total(){return 10}; export default total;",
            "b.ts": "export {default as price} from './a'",
            "runner.ts": "import cost from './a'; import {price} from './b'; export function run(){return cost()+price()}",
            "one.ts": "export {sub} from './two'",
            "two.ts": "export {sub} from './one'",
            "other.ts": "import {sub} from './one'; export function other(){return sub()}",
        },
    )
    assert graph["run"]["total"]["call_count"] == 2
    assert graph.has_edge("module:b", "module:a")
    assert not graph.has_edge("other", "total")
    assert graph.has_edge("other", "local:./one.sub")


def test_nested_and_anonymous_components_do_not_leak_into_parent_calls(tmp_path):
    graph = build(
        tmp_path,
        {
            "Badge.jsx": "export default () => <span/>",
            "Page.jsx": """import Badge from "./Badge";
export function Page(){
    function Row(){ return <Badge/> }
    return <Row/>
}""",
        },
    )
    assert graph["Page"]["Page.Row"]["edge_type"] == "renders"
    assert graph["Page.Row"]["default"]["edge_type"] == "renders"
    assert not graph.has_edge("Page", "default")


@pytest.mark.parametrize(
    "path", ["cart.test.js", "cart.spec.ts", "__tests__/cart.tsx", "tests/cart.jsx"]
)
def test_anonymous_test_callbacks_are_callers_without_leaking_titles(tmp_path, path):
    import json
    from analyst.exporter import portable_snapshot

    prefix = "../" if "/" in path else "./"
    contents = """
import { checkout as go } from "PREFIXstore";
describe("private suite", () => {
  it("private title", () => { expect(go(100)).toBe(90); });
  test.each([1,2])("private title", (amount) => { go(amount); });
  test.skip("skipped", () => { go(100); });
  describe("nested", () => {
    test("private title", async function () { await go(2); });
  });
});
""".replace("PREFIX", prefix)
    graph = build(
        tmp_path, {"store.js": "export function checkout(n){return n}", path: contents}
    )
    cases = [key for key in graph.predecessors("checkout") if key.startswith("test:")]
    assert len(cases) == 3
    assert [graph.nodes[key]["label"] for key in cases] == [
        "test #1",
        "test #2",
        "test #3",
    ]
    assert [graph[key]["checkout"]["call_sites"] for key in cases] == [[4], [5], [8]]
    assert "private" not in json.dumps(portable_snapshot(graph, "fixture"))
    previous = {key: graph.nodes[key]["fingerprint"] for key in cases}
    graph = build(tmp_path, {path: "it('inserted',()=>{});\n" + contents})
    assert all(
        graph.nodes[key]["fingerprint"] == fingerprint
        for key, fingerprint in previous.items()
    )


def test_production_method_named_test_is_not_a_test_case(tmp_path):
    graph = build(tmp_path, {"web.js": "function check(){}; test('a', () => check())"})
    assert not any(key.startswith("test:") for key in graph)
