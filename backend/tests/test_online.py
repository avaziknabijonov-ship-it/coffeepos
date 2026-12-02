import os
import tempfile

os.environ["ALLOW_PUBLIC_REGISTRATION"] = "1"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

import app.main as main  # noqa: E402
from app.main import app  # noqa: E402


def company(c, slug):
    r = c.post("/api/auth/register", json={"companyName": slug, "slug": slug, "ownerName": "Ega", "ownerPin": "1111"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


ESP = {"productId": "espresso", "size": "-", "modIds": [], "qty": 2}


def test_online_order_flow(monkeypatch):
    sent = []
    monkeypatch.setattr(main, "send_telegram", lambda token, chat, text: sent.append(text))
    main._public_hits.clear()
    with TestClient(app) as c:
        h = company(c, "onlayn-kofe")
        menu = c.get("/api/public/onlayn-kofe/menu").json()
        assert menu["online"]["enabled"] is False and any(p["id"] == "espresso" for p in menu["products"])
        assert "recipe" not in menu["products"][0]["sizes"][0]
        order = {"kind": "pickup", "items": [ESP], "name": "Ali", "phone": "+998901234567"}
        assert c.post("/api/public/onlayn-kofe/orders", json=order).status_code == 403

        cfg = c.put("/api/online/config", headers=h, json={"enabled": True, "pickup": True, "delivery": True, "deliveryFee": 10000,
                                                           "minOrder": 0, "telegramChat": "-100500"}).json()
        assert cfg["delivery"] is True
        c.put("/api/stock/config", headers=h, json={"autoStoplist": False, "telegramToken": "123456:" + "C" * 30})
        # table orders are on by default but need a real table
        assert c.post("/api/public/onlayn-kofe/orders", json={**order, "kind": "table"}).status_code == 422
        assert c.post("/api/public/onlayn-kofe/orders", json={**order, "kind": "delivery", "address": ""}).status_code == 422

        r = c.post("/api/public/onlayn-kofe/orders", json={**order, "kind": "delivery", "address": "Chilonzor 5-uy", "comment": "tez"})
        assert r.status_code == 200, r.text
        placed = r.json()
        assert placed["total"] == 2 * 15000 + 10000 and sent and "Yangi onlayn buyurtma" in sent[0]
        st = c.get(f"/api/public/onlayn-kofe/orders/{placed['id']}?token={placed['token']}").json()
        assert st["status"] == "new" and "phone" not in st and "address" not in st
        assert c.get(f"/api/public/onlayn-kofe/orders/{placed['id']}?token=wrong").status_code == 404

        # staff sees it in sync; accepting needs an open shift
        assert c.get("/api/sync", headers=h).json()["online"][0]["id"] == placed["id"]
        assert c.post(f"/api/online-orders/{placed['id']}/accept", headers=h).status_code == 409
        assert c.post("/api/shifts/open", headers=h, json={"openingCash": 0}).status_code == 200
        acc = c.post(f"/api/online-orders/{placed['id']}/accept", headers=h).json()
        assert acc["status"] == "accepted" and acc["checkId"]
        assert c.post(f"/api/online-orders/{placed['id']}/accept", headers=h).status_code == 409
        chk = next(x for x in c.get("/api/sync", headers=h).json()["checks"] if x["id"] == acc["checkId"])
        assert chk["tableName"] == "Yetkazish" and "Chilonzor" in chk["comment"] and chk["unsent"] == 2

        assert c.post(f"/api/online-orders/{placed['id']}/deliver", headers=h, json={"courier": "Bobur"}).json()["status"] == "delivering"
        done = c.post(f"/api/online-orders/{placed['id']}/complete", headers=h, json={"payment": "naqd", "clientKey": "online-pay-000001"})
        assert done.status_code == 200, done.text
        sale = done.json()["order"]
        assert sale["total"] == placed["total"] and any(i["productId"] == "__delivery" for i in sale["items"])
        assert done.json()["online"]["status"] == "done"
        assert c.get(f"/api/public/onlayn-kofe/orders/{placed['id']}?token={placed['token']}").json()["status"] == "done"

        # reject flow
        r2 = c.post("/api/public/onlayn-kofe/orders", json=order).json()
        rej = c.post(f"/api/online-orders/{r2['id']}/reject", headers=h, json={"reason": "yopilmoqdamiz"}).json()
        assert rej["status"] == "rejected"
        assert c.post(f"/api/online-orders/{r2['id']}/deliver", headers=h, json={"courier": "x"}).status_code == 409

        # minimum order and rate limit
        c.put("/api/online/config", headers=h, json={"enabled": True, "minOrder": 1_000_000})
        assert c.post("/api/public/onlayn-kofe/orders", json=order).status_code == 409
        assert c.post("/api/public/onlayn-kofe/orders", json=order).status_code == 429

        other = company(c, "onlayn-kofe-2")
        assert c.post(f"/api/online-orders/{r2['id']}/accept", headers=other).status_code == 404
