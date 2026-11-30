"""Ro'yxatdan o'tish (DEMO): manzilsiz o'tadi, «Rasmlar» qadami (ixtiyoriy) — 2 ta rasm qo'shib, birini o'chiradi."""
import base64, os, sys, tempfile
from playwright.sync_api import sync_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
# 1×1 JPEG
JPG = base64.b64decode("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=")
tmp = tempfile.mkdtemp()
files = []
for n in ("a.jpg", "b.jpg"):
    p = os.path.join(tmp, n); open(p, "wb").write(JPG); files.append(p)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, geolocation={"latitude": 40.357, "longitude": 71.285, "accuracy": 40}, permissions=["geolocation"])
    page = ctx.new_page()
    page.add_init_script("try{localStorage.removeItem('yd-register-draft')}catch(e){}")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://localhost:4173/?demo=1&mode=register"); page.wait_for_selector("text=Tarifni tanlang", timeout=20000)
    nxt = lambda: page.get_by_role("button", name="Davom etish").click()
    page.get_by_role("radio").first.click(); nxt()
    page.get_by_placeholder("Masalan, «Bilimdon» o‘quv markazi").fill("Sinov markazi")
    page.locator("input[inputmode=tel]").fill("+998 90 123 45 67"); nxt()
    page.wait_for_selector("text=Joylashuv"); page.wait_for_timeout(2500)
    print("manzil ixtiyoriy:", page.locator("text=ixtiyoriy").count() > 0)
    nxt(); page.wait_for_timeout(400)
    ok_title = page.locator("h1", has_text="Rasmlar").count() > 0
    print("manzilsiz o'tdi, Rasmlar qadami:", ok_title)
    if not ok_title:
        errors.append("Rasmlar qadamiga o'tmadi (manzil majburiymi?)")
    page.locator("input[type=file]").set_input_files(files); page.wait_for_timeout(1200)
    n = page.locator("img[alt$='-rasm']").count()
    page.get_by_role("button", name="Rasmni o‘chirish").first.click(); page.wait_for_timeout(200)
    m = page.locator("img[alt$='-rasm']").count()
    print("rasmlar qo'shildi/o'chirildi:", n, "->", m)
    if (n, m) != (2, 1):
        errors.append(f"rasmlar {n}->{m}")
    page.screenshot(path=f"{OUT}/register_photos.png")
    nxt(); page.wait_for_timeout(300)
    print("keyingi qadam:", page.locator("h1").last.inner_text())
    b.close()
print("ERRORS:", errors)
