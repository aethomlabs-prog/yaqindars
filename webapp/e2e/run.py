"""Brauzer testlari (DEMO rejim). Ishga tushirish (webapp/ da, avval `npm run build`):
    python e2e/run.py [skrinshotlar_papkasi]
Kerak: pip install playwright && playwright install chromium"""
import os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen("npx vite preview --port 4173 --strictPort", cwd=os.path.dirname(HERE), shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(7)
try:
    for t in sorted(f for f in os.listdir(HERE) if f.endswith(".py") and f != "run.py"):
        r = subprocess.run([sys.executable, os.path.join(HERE, t), OUT], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=240)
        lines = [l for l in (r.stdout + r.stderr).splitlines() if l.strip()]
        print(f"{t}: exit={r.returncode} | " + " | ".join(lines[-3:]))
finally:
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(srv.pid), "/T", "/F"], capture_output=True)
    else:
        srv.terminate()
