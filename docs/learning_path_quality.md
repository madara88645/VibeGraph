# How the reading order works

The **Learn** panel follows the call graph from callers into the functions they use. It gives a way to read a repository. The code is never run to generate the order.

## Generating the steps

[The path service](../app/services/learning_path.py) accepts symbols and directed calls. It drops unknown endpoints, duplicate edges, module containment, imports and explicit JSX use sites. Edges without a kind retain the original call semantics.

1. Score each symbol using entry-point hints, API and side-effect boundaries, call counts and a bounded complexity penalty.
2. Start a priority queue at the entry points. If none exist, try nodes without incoming calls. A fully cyclic graph can start from all nodes.
3. Visit outgoing calls. For disconnected subgraphs, walk the remaining candidates in score order. File, line and ID break ties.
4. An optional model can refine the first eight steps. Restrict the result to valid step IDs and preserve the remaining symbols.
5. [The quality checks](../app/services/learning_path_quality.py) verify the order. When needed, collapse strongly connected components and topologically sort the resulting acyclic graph. Use the proposed reading order to break ties between groups and inside a recursive group.

Two functions may call each other. Both cannot precede each other in a list. They therefore belong to the same reading group. A self-call also imposes no ordering constraint. Calls across groups still impose a strict order. A sibling's score can change its relative position when neither sibling calls the other.

## Acceptance criteria

| Check | Pass condition |
| --- | --- |
| Caller before callee | Every call crossing a recursive group boundary, including between ordinary singleton groups, goes forward in the order. |
| Complete and unique | Every expected symbol appears exactly once and no unknown symbol appears. |
| Valid numbering | Steps are numbered consecutively starting at one. |

Use `assess_learning_path(steps, nodes, edges)` to inspect a result. Its report lists violating edges, duplicate and missing IDs and numbering issues. `build_learning_path` and the graph-aware refinement path apply ordering repair. Model-generated wording can vary across calls.

Run `python -m pytest tests/test_learning_path_quality.py tests/test_learning_path_service.py`. Tests include mutual recursion, a long chain with a cycle, disconnected helpers, reversed input order and a model suggesting a nonexistent step.
