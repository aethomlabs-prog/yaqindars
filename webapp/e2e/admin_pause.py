"""Admin: markazni pauza qilish va o'chirish (DEMO)."""
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; errors = []
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={"width": 1280, "height": 1000})
    page.add_init_script("try{localStorage.setItem('yd_onboarded_v1','1')}catch(e){}")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.on("dialog", lambda d: d.accept("ochir") if d.type == "prompt" else d.accept())
    page.goto("http://localhost:4173/?demo=1&mode=admin"); page.wait_for_selector("text=Markazlar", timeout=15000); page.wait_for_timeout(800)
    page.get_by_role("button", name="Markazlar").first.click(); page.wait_for_timeout(500)
    rows = page.get_by_role("button", name="O‘chirish", exact=True)
    before = rows.count()
    page.get_by_role("button", name="Pauza", exact=True).first.click(); page.wait_for_timeout(600)
    print("pauza belgisi:", page.locator("text=Pauzada >> visible=true").count() > 0)
    page.get_by_role("button", name="Davom ettirish", exact=True).first.click(); page.wait_for_timeout(600)
    print("davom ettirildi:", page.get_by_role("button", name="Davom ettirish").count() == 0)
    page.get_by_role("button", name="O‘chirish", exact=True).first.click(); page.wait_for_timeout(700)
    print("ochirildi:", before, "->", page.get_by_role("button", name="O‘chirish", exact=True).count())
    page.screenshot(path=f"{OUT}/admin_pause.png")
    b.close()
print("ERRORS:", errors)
