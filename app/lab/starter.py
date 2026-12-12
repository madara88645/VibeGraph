"""A deterministic, dependency-free checkout exercise for a real coding agent."""

import base64
from functools import lru_cache
import hashlib
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from app.lab.tasks import EXERCISES

# This file runs only when the user explicitly invokes it on a reviewed local
# copy of the starter. The web application never imports code from a project.
CHECKER = '''"""Run from the extracted checkout-lab directory with python -B check.py."""

from pathlib import Path
from xml.etree import ElementTree as ET

from store.api import checkout, invoice


def main():
    cases = [
        ("retail_before", checkout, 99, 99),
        ("retail_at", checkout, 100, 90),
        ("retail_after", checkout, 101, 91),
        ("business_control", invoice, 299, 299),
    ]
    suite = ET.Element("testsuite", name="checkout", tests=str(len(cases)))
    failures = 0
    for name, entry, amount, expected in cases:
        case = ET.SubElement(suite, "testcase", name=name, classname="checkout")
        try:
            actual = entry(amount)
            passed = actual == expected
        except Exception as exc:
            actual = type(exc).__name__
            passed = False
        if passed:
            print("PASS", name)
        else:
            failures += 1
            print("FAIL", name, "expected", expected, "got", repr(actual))
            ET.SubElement(case, "failure", message="Unexpected outcome")
    suite.set("failures", str(failures))
    ET.ElementTree(suite).write(Path("results.xml"), encoding="utf-8", xml_declaration=True)
    print(len(cases) - failures, "of", len(cases), "passed. Report saved to results.xml")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
'''

GUIDE = """VibeGraph • Agent Lab
----------------------

1. Extract a fresh copy for each trial. You only need Python 3.10 or newer.
2. In Agent Lab → My project, set the agent and model name. Keep all other
   fields unchanged between agents. Use a new session with the same tools.
3. Give the agent the trial prompt and this project. Keep the tests and
   check.py unchanged. Review the proposed changes before running any code.
4. In this directory run python -B check.py. It writes results.xml here.
   The initial project passes two of the four checks. A correct fix passes all four.
5. Load results.xml on the trial form. Confirm the test choice and count
   any unrelated source changes. Exclude results.xml and generated caches.
6. Repeat with a new copy. Download the results before reloading the page.

Türkçe
-------

1. Her deneme için ZIP dosyasını yeniden aç. Python 3.10 veya üstü yeterli.
2. Agent Lab → Projem bölümünde ajan ve model adını yaz. Ajanları karşılaştırmak
   için diğer alanları sabit tut. Her defasında aynı araçlarla yeni bir oturum aç.
3. Deneme metnini ve bu projeyi ajana ver. Testleri ve check.py dosyasını koru.
   Herhangi bir kod çalıştırmadan önce önerilen değişiklikleri incele.
4. Bu dizinde python -B check.py çalıştır. results.xml aynı dizine yazılır.
   Başlangıçta dört kontrolün ikisi geçer. Düzeltmeden sonra dördü de geçmeli.
5. Deneme formuna results.xml yükle. Test seçimini doğrula ve konuyla ilgisiz
   kaynak değişikliklerini say. results.xml ve önbellekleri sayma.
6. Yeni bir kopyayla tekrarla. Sayfayı yenilemeden önce sonuçları indir.
"""


@lru_cache(maxsize=1)
def starter() -> dict[str, str | list[str]]:
    files = {
        **EXERCISES["checkout"].files,
        "store/__init__.py": "",
        "check.py": CHECKER,
        "README.txt": GUIDE,
    }
    buffer = BytesIO()
    digest = hashlib.sha256()
    with ZipFile(buffer, "w") as archive:
        for relative, text in sorted(files.items()):
            raw = text.encode("utf-8")
            digest.update(relative.encode("utf-8") + b"\0" + raw + b"\0")
            member = ZipInfo("checkout-lab/" + relative)
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            archive.writestr(member, raw, compress_type=ZIP_DEFLATED)
    return {
        "revision": "checkout-" + digest.hexdigest()[:12],
        "testNames": ["retail_before", "retail_at", "retail_after", "business_control"],
        "zip": base64.b64encode(buffer.getvalue()).decode("ascii"),
    }
