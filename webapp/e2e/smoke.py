"""Asosiy sahifalar xatosiz ochiladi (DEMO)."""
import sys
from playwright.sync_api import sync_playwright
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, geolocation={"latitude": 40.357, "longitude": 71.285, "accuracy": 40}, permissions=["geolocation"])
    page = ctx.new_page()
    page.add_init_script("try{localStorage.setItem('yd_onboarded_v1','1')}catch(e){}")
    page.on("pageerror", lambda e: errors.append(str(e)))
    for name, url, sel in [("bosh sahifa", "/?demo=1", "text=Hozir bo‘sh joy bor"), ("kabinet", "/?demo=1&mode=owner", "text=Xulosa"),
                           ("admin", "/?demo=1&mode=admin", "text=Botga /start"), ("ro'yxatdan o'tish", "/?demo=1&mode=register", "text=Markazlar uchun")]:
        page.goto("http://localhost:4173" + url)
        try:
            page.wait_for_selector(sel, timeout=15000); print(name, "OK")
        except Exception as e:
            errors.append(f"{name}: {str(e)[:60]}")
    page.goto("http://localhost:4173/?demo=1"); page.wait_for_selector("text=Hozir bo‘sh joy bor")
    page.locator("text=Bilimdon").first.click(); page.wait_for_timeout(900)
    if not page.locator("text=Guruhlar").count():
        errors.append("markaz sahifasi ochilmadi")
    b.close()
print("ERRORS:", errors)
