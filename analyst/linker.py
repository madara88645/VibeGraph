"""Link per-file definitions without guessing from a project-wide short name.

An edge describes a source-level relationship. A dynamic receiver is left
unresolved rather than attached to an unrelated function in another file.
"""

from __future__ import annotations

import posixpath
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any

import networkx as nx

from analyst.languages.base import FileAnalysis, LanguageAnalyzer


@dataclass
class SourceUnit:
    path: str  # project-relative, POSIX
    analysis: FileAnalysis
    plugin: LanguageAnalyzer
    module: str
    node_ids: dict[str, str] = field(default_factory=dict)
    module_id: str = ""

    @property
    def python(self) -> bool:
        return self.plugin.language_id == "python"


@dataclass(frozen=True)
class Binding:
    module: str
    name: str
    local: bool
    unit: SourceUnit | None


class ProjectLinker:
    def __init__(self, units: list[SourceUnit]):
        self.units = units
        self.graph = nx.DiGraph()
        self.paths = {unit.path: unit for unit in units}
        self.modules: dict[tuple[bool, str], list[SourceUnit]] = defaultdict(list)
        self.py_suffixes: dict[str, list[SourceUnit]] = defaultdict(list)
        for unit in units:
            self.modules[unit.python, unit.module].append(unit)
            if unit.python:
                # An uploaded ZIP often has an outer folder or src/ prefix.
                parts = unit.module.split(".")
                for start in range(1, min(len(parts), 6)):
                    self.py_suffixes[".".join(parts[start:])].append(unit)

    def link(self) -> nx.DiGraph:
        counts = Counter(name for u in self.units for name in u.analysis.graph)
        modules = Counter(u.module for u in self.units)
        for unit in self.units:
            source = unit.analysis
            if (
                not source.top_level_definitions
                and not source.pending_calls
                and not source.exports
            ):
                continue
            key = unit.path if modules[unit.module] > 1 else unit.module
            unit.module_id = f"module:{key}"
            self.graph.add_node(
                unit.module_id,
                type="module",
                file=source.file_path,
                path=unit.path,
                label=posixpath.basename(unit.path),
                language=unit.plugin.language_id,
                entry_point=False,
            )
            for name, attrs in source.graph.nodes(data=True):
                node_id = f"{unit.path}::{name}" if counts[name] > 1 else name
                unit.node_ids[name] = node_id
                self.graph.add_node(
                    node_id,
                    **{**attrs, "path": unit.path, "label": attrs.get("label", name)},
                )
            for item in source.top_level_definitions:
                self.graph.add_edge(
                    unit.module_id, unit.node_ids[item["name"]], edge_type="contains"
                )
        for unit in self.units:
            if not unit.module_id:
                continue
            bindings = self._bindings(unit)
            for scope, info in unit.analysis.pending_calls:
                caller = unit.node_ids.get(scope, unit.module_id)
                target, evidence = self._resolve(unit, scope, info, bindings)
                self._record_call(caller, target, evidence, info.get("lineno"))
            for scope, info in unit.analysis.pending_renders:
                if scope not in unit.node_ids:
                    continue
                target, evidence = self._resolve(
                    unit, scope, info, bindings, allow_stub=False
                )
                if not target:
                    continue
                caller = unit.node_ids[scope]
                if not self.graph.has_edge(caller, target):
                    self.graph.add_edge(
                        caller, target, edge_type="renders", resolution=evidence
                    )
                edge = self.graph[caller][target]
                sites = edge.setdefault("render_sites", [])
                if len(sites) < 32 and info["lineno"] not in sites:
                    sites.append(info["lineno"])
        # Separate public module-level definitions from likely invocation
        # roots. A helper called by another function is not an entry point.
        for node_id, data in self.graph.nodes(data=True):
            if data.get("type") != "function" or not data.get("entry_point"):
                continue
            called = any(
                source != node_id
                and self.graph.nodes[source].get("type") == "function"
                and edge.get("edge_type") == "calls"
                for source, _, edge in self.graph.in_edges(node_id, data=True)
            )
            data["entry_point"] = bool(
                data.get("api_boundary")
                or data.get("label") in {"main", "run", "app"}
                or not called
            )
        return self.graph

    def _import_unit(
        self, unit: SourceUnit, imp: dict, child: str = ""
    ) -> SourceUnit | None:
        module = imp["module"]
        if unit.python:
            level = imp.get("level", 0)
            if level:
                folders = unit.path.split("/")[:-1]
                if level > len(folders) + 1:
                    return None
                prefix = folders[: len(folders) + 1 - level]
                module = ".".join(filter(None, [*prefix, module]))
            if child:
                module = ".".join(filter(None, (module, child)))
            matches = self.modules.get((True, module), [])
            if not matches and not level and module not in unit.plugin.stdlib_modules:
                matches = self.py_suffixes.get(module, [])
            return matches[0] if len(matches) == 1 else None
        if not module.startswith("."):
            return None
        stem = posixpath.normpath(posixpath.join(posixpath.dirname(unit.path), module))
        if stem in self.paths and not self.paths[stem].python:
            return self.paths[stem]
        if stem.endswith((".js", ".jsx", ".mjs", ".cjs")):
            stem = posixpath.splitext(stem)[0]  # ESM .js specifier for TS source
        for root in (stem, posixpath.join(stem, "index")):
            for ext in (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"):
                if root + ext in self.paths:
                    return self.paths[root + ext]
        return None

    def _bindings(self, unit: SourceUnit) -> dict[str, Binding]:
        bindings = {}
        for imp in unit.analysis.imports:
            module = imp["module"]
            imported = self._import_unit(unit, imp)
            for real, alias in zip(imp["names"], imp["asnames"]):
                target = imported
                name = real if imp["kind"] == "from" else ""
                if unit.python and name and (not target or name not in target.node_ids):
                    submodule = self._import_unit(unit, imp, name)
                    if submodule:
                        target, name = submodule, ""
                bindings[alias] = Binding(
                    module, name, bool(target or imp["is_local"]), target
                )
                self._record_import(unit, target, real)
        if not unit.python:
            for module, original in unit.analysis.exports.values():
                if module:
                    self._record_import(
                        unit, self._import_unit(unit, {"module": module}), original
                    )
        return bindings

    def _record_import(
        self, unit: SourceUnit, target: SourceUnit | None, symbol: str
    ) -> None:
        if not target or not target.module_id or unit is target:
            return
        edge = self.graph.get_edge_data(unit.module_id, target.module_id)
        if not edge:
            self.graph.add_edge(
                unit.module_id, target.module_id, edge_type="imports", imports=[symbol]
            )
        elif edge.get("edge_type") == "imports" and symbol not in edge["imports"]:
            edge["imports"].append(symbol)

    def _exported_symbol(self, unit: SourceUnit, symbol: str) -> str | None:
        """Follow explicit ESM aliases and re-exports, stopping at a cycle."""
        if unit.python:
            return unit.node_ids.get(symbol)
        seen = set()
        while (unit.path, symbol) not in seen:
            seen.add((unit.path, symbol))
            first, dot, rest = symbol.partition(".")
            exported = unit.analysis.exports.get(first)
            if not exported:
                return unit.node_ids.get(symbol)
            module, original = exported
            symbol = original + dot + rest
            if not module:
                return unit.node_ids.get(symbol)
            next_unit = self._import_unit(unit, {"module": module})
            if next_unit is None:
                return None
            unit = next_unit
        return None

    def _stub(self, kind: str, label: str, module: str = "") -> tuple[str, str]:
        prefix = "local" if kind == "imported_local" else kind
        node_id = f"{prefix}:{label}"
        if node_id not in self.graph:
            self.graph.add_node(
                node_id, type=kind, file=None, label=label, module=module or None
            )
        return node_id, kind

    def _resolve(
        self,
        unit: SourceUnit,
        scope: str,
        info: dict[str, Any],
        bindings: dict[str, Binding],
        *,
        allow_stub: bool = True,
    ) -> tuple[str, str]:
        def stub(kind: str, name: str, module: str = "") -> tuple[str, str]:
            if not allow_stub:
                return "", kind
            return self._stub(kind, name, module)

        name = info["name"]
        kind = info["kind"]
        if kind == "self_method":
            method = f"{info['class']}.{name}"
            if method in unit.node_ids:
                return unit.node_ids[method], "self"
            return stub("unresolved", method)

        instance = info.get("receiver_class")
        base = name if kind == "name" else instance or info.get("base")
        if not base:
            return stub("unresolved", name)
        suffix = [] if kind == "name" else info.get("parts", [name])
        qualified = ".".join([base, *suffix])
        if kind == "name":
            # Resolve a nested function from inside its declaring function.
            parent = scope
            while parent and parent != "global":
                child = f"{parent}.{name}"
                if (
                    child in unit.node_ids
                    and unit.analysis.graph.nodes[parent]["type"] == "function"
                ):
                    return unit.node_ids[child], "lexical"
                parent = parent.rpartition(".")[0]
        if qualified in unit.node_ids:
            return unit.node_ids[qualified], "instance" if instance else "local"
        binding = bindings.get(base)
        if not binding and suffix and f"{base}.{suffix[0]}" in bindings:
            binding = bindings[f"{base}.{suffix[0]}"]
            suffix = suffix[1:]
        if binding:
            symbol = ".".join(filter(None, (binding.name, *suffix)))
            if binding.unit:
                target = self._exported_symbol(binding.unit, symbol)
                if target:
                    return target, "instance" if instance else "import"
            label = ".".join(filter(None, (binding.module, symbol)))
            return stub(
                "imported_local" if binding.local else "external", label, binding.module
            )
        if kind == "name" and name in unit.plugin.builtins:
            return stub("builtin", name)
        if suffix and base in unit.plugin.stdlib_modules:
            return stub("external", qualified, base)
        return stub("unresolved", name)

    def _record_call(
        self, caller: str, target: str, evidence: str, line: int | None
    ) -> None:
        edge = self.graph.get_edge_data(caller, target)
        if not edge or edge["edge_type"] != "calls":
            self.graph.add_edge(
                caller,
                target,
                edge_type="calls",
                resolution=evidence,
                call_sites=[],
                call_count=0,
            )
            edge = self.graph[caller][target]
        edge["call_count"] += 1
        if line and len(edge["call_sites"]) < 32 and line not in edge["call_sites"]:
            edge["call_sites"].append(line)
