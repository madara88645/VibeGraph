"""Quality checks and repair for repo-wide learning paths."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import networkx as nx

from app.services.learning_path import normalize_graph


@dataclass
class QualityReport:
    caller_before_callee: bool
    complete_and_unique: bool
    step_numbers_valid: bool
    violating_edges: list[tuple[str, str]] = field(default_factory=list)
    violations: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return (
            self.caller_before_callee
            and self.complete_and_unique
            and self.step_numbers_valid
        )


def _backward_edges(
    order: list[str], outgoing: dict[str, list[str]]
) -> list[tuple[str, str]]:
    positions = {node_id: index for index, node_id in enumerate(order)}
    return [
        (source, target)
        for source, targets in outgoing.items()
        if source in positions
        for target in targets
        if target in positions and positions[source] > positions[target]
    ]


def _component_graph(order: list[str], outgoing: dict[str, list[str]]) -> nx.DiGraph:
    """Group mutually recursive calls. No linear order can satisfy a cycle."""
    graph = nx.DiGraph()
    graph.add_nodes_from(order)
    graph.add_edges_from(
        (source, target)
        for source, targets in outgoing.items()
        if source in graph
        for target in targets
        if target in graph
    )
    return nx.condensation(graph)


def _ordered_node_ids(steps: list[dict[str, Any]]) -> list[str]:
    ids: list[str] = []
    for step in steps:
        node_id = step.get("node_id")
        if isinstance(node_id, str) and node_id:
            ids.append(node_id)
    return ids


def assess_learning_path(
    steps: list[dict[str, Any]],
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
) -> QualityReport:
    normalized_nodes, outgoing, _ = normalize_graph(nodes, edges)
    expected_ids = set(normalized_nodes)
    ordered_ids = _ordered_node_ids(steps)
    violating_edges = _backward_edges(ordered_ids, outgoing)
    if violating_edges:
        components = _component_graph(ordered_ids, outgoing).graph["mapping"]
        violating_edges = [
            (caller, callee)
            for caller, callee in violating_edges
            if components[caller] != components[callee]
        ]

    caller_before_callee = not violating_edges

    seen: set[str] = set()
    duplicates: list[str] = []
    for node_id in ordered_ids:
        if node_id in seen:
            duplicates.append(node_id)
        seen.add(node_id)

    complete_and_unique = (
        len(ordered_ids) == len(expected_ids)
        and seen == expected_ids
        and not duplicates
    )

    expected_steps = list(range(1, len(steps) + 1))
    actual_steps = [step.get("step") for step in steps]
    step_numbers_valid = actual_steps == expected_steps

    violations: list[str] = []
    if not caller_before_callee:
        for caller, callee in violating_edges:
            violations.append(
                f"caller_before_callee: {caller} must appear before {callee}"
            )
    if duplicates:
        violations.append(f"complete_and_unique: duplicate node_ids {duplicates}")
    if seen != expected_ids:
        missing = sorted(expected_ids - seen)
        extra = sorted(seen - expected_ids)
        if missing:
            violations.append(f"complete_and_unique: missing node_ids {missing}")
        if extra:
            violations.append(f"complete_and_unique: unknown node_ids {extra}")
    if not step_numbers_valid:
        violations.append(
            f"step_numbers_valid: expected {expected_steps}, got {actual_steps}"
        )

    return QualityReport(
        caller_before_callee=caller_before_callee,
        complete_and_unique=complete_and_unique,
        step_numbers_valid=step_numbers_valid,
        violating_edges=violating_edges,
        violations=violations,
    )


def repair_caller_before_callee(
    ordered_ids: list[str],
    outgoing: dict[str, list[str]],
) -> list[str]:
    """Keep the original priority among ready groups and within each cycle."""
    if not _backward_edges(ordered_ids, outgoing):
        return list(ordered_ids)
    components = _component_graph(ordered_ids, outgoing)
    group_for = components.graph["mapping"]
    members: dict[int, list[str]] = {}
    for node_id in ordered_ids:
        members.setdefault(group_for[node_id], []).append(node_id)
    # SCC numbers depend on DFS order. Rank by first input position instead.
    priority = {key: index for index, key in enumerate(members)}
    groups = nx.lexicographical_topological_sort(components, key=priority.__getitem__)
    return [node_id for group in groups for node_id in members[group]]


def apply_learning_path_quality(
    steps: list[dict[str, Any]],
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not steps:
        return steps

    _, outgoing, _ = normalize_graph(nodes, edges)
    ordered_ids = _ordered_node_ids(steps)
    repaired_ids = repair_caller_before_callee(ordered_ids, outgoing)
    if repaired_ids == ordered_ids and all(
        step.get("step") == index for index, step in enumerate(steps, start=1)
    ):
        return steps
    by_id = {
        step["node_id"]: step for step in steps if isinstance(step.get("node_id"), str)
    }
    return [
        {**by_id[node_id], "step": index}
        for index, node_id in enumerate(repaired_ids, start=1)
        if node_id in by_id
    ]
