"""Create two tiny, reviewable revisions of a checkout calculator.

python -m tools.example_project /path/to/output
"""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from analyst.analyzer import CodeAnalyzer
from analyst.exporter import portable_snapshot


def write_sources(target: Path, threshold: int | float = 100) -> None:
    files = {
        "store/checkout.py": """from .pricing import total as price_order


def checkout(amount):
    return {"total": price_order(amount)}
""",
        "store/pricing.py": f'''def total(amount):
    """Apply a ten percent discount to qualifying orders."""
    return round(amount * 0.9, 2) if amount >= {threshold} else amount
''',
        "store/shipping.py": """def total(weight):
    return weight * 4


def shipping_quote(weight):
    return total(weight)
""",
        "tests/test_checkout.py": """from store.checkout import checkout


def test_threshold():
    assert checkout(100)["total"] == 90
""",
        "ui/summary.test.ts": """import { expect, it } from "vitest";
import { orderSummary } from "./summary";

it("formats amounts to two decimal places", () => {
  expect(orderSummary(12)).toBe("12.00");
});
""",
        "ui/Receipt.tsx": """import Price from "./Price";

export function Receipt({ amount }: { amount: number }) {
  return <section><Price amount={amount} /></section>;
}
""",
        "ui/Price.tsx": """import { orderSummary } from "./summary";

export default function Price({ amount }: { amount: number }) {
  return <strong>{orderSummary(amount)}</strong>;
}
""",
        "ui/summary.ts": """import { formatPrice as currency } from "./money";

export function orderSummary(amount: number) {
  return currency(amount);
}
""",
        "ui/money.ts": """export function formatPrice(amount: number) {
  return amount.toFixed(2);
}
""",
    }
    for path, source in files.items():
        f = target / path
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(source, encoding="utf-8", newline="\n")


def build(target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    baseline = None
    with TemporaryDirectory() as folder:
        root = Path(folder) / "checkout"
        # The revisions need distinct mtimes AND source sizes. Some unzip
        # tools overwrite file timestamps when extracting both versions into
        # the same folder. A stale .pyc could then hide the regression.
        for day, (version, threshold) in enumerate(
            (("before", 100), ("after", 150.0)), start=1
        ):
            write_sources(root, threshold)
            with ZipFile(
                target / f"checkout-{version}.zip", "w", compression=ZIP_DEFLATED
            ) as output:
                for file in sorted(root.rglob("*")):
                    if file.is_file():
                        info = ZipInfo(
                            file.relative_to(root.parent).as_posix(),
                            date_time=(2026, 1, day, 0, 0, 0),
                        )
                        output.writestr(
                            info, file.read_bytes(), compress_type=ZIP_DEFLATED
                        )
            analysis = CodeAnalyzer().analyze_file(str(root))
            if analysis.get("errors") or analysis.get("error"):
                raise RuntimeError(analysis.get("errors") or analysis.get("error"))
            snapshot = portable_snapshot(analysis["graph"], f"Checkout · {version}")
            if baseline:
                snapshot["baseline"] = baseline
            baseline = snapshot
        (target / "checkout.vibegraph.json").write_text(
            json.dumps(baseline, ensure_ascii=False) + "\n", encoding="utf-8"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    build(parser.parse_args().out)
