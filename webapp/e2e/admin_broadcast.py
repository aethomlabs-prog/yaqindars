"""Admin → Xabarnoma (DEMO): matn + tugma, oldindan ko'rish, «Hamma»ga yuborish, jarayon «Yuborildi» gacha."""
import sys
from playwright.sync_api import sync_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={"width": 1280, "height": 1000})
    page.add_init_script("try{localStorage.setItem('yd_onboarded_v1','1')}catch(e){}")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto("http://localhost:4173/?demo=1&mode=admin"); page.wait_for_selector("text=Botga /start", timeout=20000)
    page.get_by_role("button", name="Xabarnoma").first.click(); page.wait_for_timeout(500)
    page.get_by_placeholder("Masalan: 🎉 Rishtonda").fill("🎉 Yangi markazlar qo‘shildi! Bo‘sh joylarni ko‘ring.")
    page.get_by_placeholder("📱 Ilovani ochish").fill("📱 Ilovani ochish")
    page.get_by_placeholder("https://…").fill("https://yaqindars-i9ml.vercel.app/")
    print("oldindan ko'rish:", page.locator("text=Yangi markazlar qo‘shildi").count() >= 2)
    page.get_by_role("radio", name="Hamma").click() if page.get_by_role("radio", name="Hamma").count() else page.get_by_text("Hamma", exact=True).first.click()
    page.get_by_role("button", name="Yuborish", exact=True).click()
    page.wait_for_selector("text=Yuborildi", timeout=15000)
    print("tarixda yuborildi:", page.locator("text=Yuborildi").count() > 0, "| bloklagan ko'rsatildi:", page.locator("text=bloklagan").count() > 0)
    page.screenshot(path=f"{OUT}/admin_broadcast.png")
    b.close()
print("ERRORS:", errors)
