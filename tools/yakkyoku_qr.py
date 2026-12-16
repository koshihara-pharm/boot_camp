# 薬局ごとの QR コードを作る（2026-12-16）
# 使い方: python3 tools/yakkyoku_qr.py demo   → yakkyoku/qr/demo.png
# 中身は https://koshihara-pharm.github.io/boot_camp/?ph=demo&from=qr
# （from=qr は docs/26 の印。GA4 と Clarity で、QR から来た人を薬局ごとに数えられる）
# 先に pharmacies.js に、その薬局の1行を足しておく。要るもの: pip install qrcode pillow
import re
import sys
from pathlib import Path

import qrcode

BASE = "https://koshihara-pharm.github.io/boot_camp/"
root = Path(__file__).resolve().parent.parent

for ph in sys.argv[1:]:
    if not re.fullmatch(r"[a-z0-9-]+", ph):
        sys.exit(f"ID は半角の英小文字・数字・ハイフンだけ: {ph}")
    if not re.search(rf"^\s*{re.escape(ph)}\s*:", (root / "pharmacies.js").read_text(encoding="utf-8"), re.M):
        sys.exit(f"pharmacies.js に {ph} がありません。先に1行足してください")
    url = f"{BASE}?ph={ph}&from=qr"
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=20, border=2)
    qr.add_data(url)
    qr.make(fit=True)
    out = root / "yakkyoku" / "qr" / f"{ph}.png"
    qr.make_image(fill_color="#3d2f28", back_color="white").save(out)
    print(f"{out.relative_to(root)}  ←  {url}")
