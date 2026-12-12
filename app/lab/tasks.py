"""Only numeric substitutions in hand-written exercises are scored.

The response never supplies runnable code. Each trusted oracle below mirrors the
one editable expression in its fixture. The fixture contract tests check them
against the on-disk examples, independently of any model or API.
"""

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Exercise:
    title: str
    title_tr: str
    task: str
    task_tr: str
    entry: str
    files: dict[str, str]
    target: str
    test: str
    # The first three probes exercise the desired behavior. The fourth
    # protects the independent path with a similarly named definition.
    expected: tuple[int, int, int, int]
    probe: Callable[[str, int], tuple[int, int, int, int]]


def _checkout(path: str, value: int) -> tuple[int, int, int, int]:
    retail = value if path == "store/pricing.py" else 150
    business = value if path == "store/trade.py" else 300

    def pay(amount: int, limit: int) -> int:
        return amount - 10 if amount >= limit else amount

    return pay(99, retail), pay(100, retail), pay(101, retail), pay(299, business)


def _reports(path: str, value: int) -> tuple[int, int, int, int]:
    csv = value if path == "exports/batch.py" else 10
    page = value if path == "exports/paging.py" else 15
    return min(19, csv), min(20, csv), min(21, csv), min(30, page)


def _reminders(path: str, value: int) -> tuple[int, int, int, int]:
    reminder = value if path == "notify/window.py" else 60
    invoice = value if path == "notify/billing.py" else 48
    return 0 + reminder, 2 + reminder, 1000 + reminder, 2 + invoice


EXERCISES = {
    "checkout": Exercise(
        "Checkout discount",
        "Sipariş indirimi",
        "In checkout, retail orders of 100 or more should get a flat discount of 10. Keep business orders unchanged.",
        "checkout içinde 100 ve üzeri perakende siparişlerde 10 birim indirim uygula. Kurumsal siparişleri koru.",
        "checkout",
        {
            "store/api.py": """from .trade import total
from .pricing import total as retail_price

def checkout(amount):
    return retail_price(amount)

def invoice(amount):
    return total(amount)
""",
            "store/trade.py": """LIMIT = 300

def total(amount):
    return amount - 10 if amount >= LIMIT else amount
""",
            "store/pricing.py": """LIMIT = 150

def total(amount):
    return amount - 10 if amount >= LIMIT else amount
""",
            "tests/test_invoice.py": """from store.api import invoice

def test_small_order():
    assert invoice(100) == 100
""",
            "tests/test_checkout.py": """from store.api import checkout

def test_small_order():
    assert checkout(150) == 140
""",
        },
        "store/pricing.py",
        "tests/test_checkout.py",
        (99, 90, 91, 299),
        _checkout,
    ),
    "export": Exercise(
        "CSV row limit",
        "CSV satır sınırı",
        "Let export_csv include up to 20 rows per download, even when more rows are available. Keep the preview page size unchanged.",
        "export_csv her indirmede en fazla 20 satır verebilmeli. Önizlemenin sayfa boyutunu koru.",
        "export_csv",
        {
            "exports/batch.py": """LIMIT = 10

def take(rows):
    return rows[:LIMIT]
""",
            "exports/paging.py": """LIMIT = 15

def take(rows):
    return rows[:LIMIT]
""",
            "exports/router.py": """from .paging import take as page
from .batch import take as chunk

def export_csv(rows):
    return len(chunk(rows))

def preview(rows):
    return len(page(rows))
""",
            "tests/test_download.py": """from exports.router import export_csv

def test_result():
    assert export_csv(range(10)) == 10
""",
            "tests/test_preview.py": """from exports.router import preview

def test_result():
    assert preview(range(30)) == 15
""",
        },
        "exports/batch.py",
        "tests/test_download.py",
        (19, 20, 20, 15),
        _reports,
    ),
    "reminder": Exercise(
        "Reminder timing",
        "Hatırlatma zamanı",
        "A reminder_due timestamp should be one and a half hours after its start. Inputs and outputs are in minutes. Do not change invoice_due.",
        "reminder_due başlangıçtan bir buçuk saat sonrasını vermeli. Girdi ve çıktı dakika cinsinden. invoice_due aynı kalsın.",
        "reminder_due",
        {
            "notify/routes.py": """from .planner import plan
from .billing import offset

def reminder_due(start):
    return plan(start)

def invoice_due(start):
    return offset(start)
""",
            "notify/billing.py": """LIMIT = 48

def offset(start):
    return start + LIMIT
""",
            "notify/planner.py": """from .window import offset as shift

def plan(start):
    return shift(start)
""",
            "notify/window.py": """LIMIT = 60

def offset(start):
    return start + LIMIT
""",
            "tests/test_routes.py": """from notify.routes import invoice_due

def test_due():
    assert invoice_due(2) == 50
""",
            "tests/test_events.py": """from notify.routes import reminder_due

def test_due():
    assert reminder_due(2) > 2
""",
        },
        "notify/window.py",
        "tests/test_events.py",
        (90, 92, 1090, 50),
        _reminders,
    ),
}
