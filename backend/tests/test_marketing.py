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


def test_groups_bundles_feedback_broadcast(monkeypatch):
    sent = []
    monkeypatch.setattr(main, "send_telegram", lambda token, chat, text: sent.append((chat, text)))
    with TestClient(app) as c:
        h = company(c, "market-kofe")
        assert c.post("/api/shifts/open", headers=h, json={"openingCash": 0}).status_code == 200

        # customer group discount applies automatically by phone, larger of manual and group
        vip = c.post("/api/customer-groups", headers=h, json={"name": "VIP", "discountPct": 15}).json()
        guest = c.post("/api/customers", headers=h, json={"phone": "+998901112233", "name": "Ali", "groupId": vip["id"]})
        assert guest.status_code == 200, guest.text
        assert c.post("/api/customers", headers=h, json={"phone": "+998901112233"}).status_code == 409
        info = c.get("/api/bonus/customers/+998901112233", headers=h).json()
        assert info["groupDiscount"] == 15 and info["group"] == "VIP"
        esp = {"productId": "espresso", "size": "-", "modIds": [], "qty": 2}
        o = c.post("/api/orders", headers=h, json={"items": [esp], "payment": "karta", "customerPhone": "+998901112233"}).json()
        assert o["discount"] == int(o["subtotal"] * 0.15 / 100 + 0.5) * 100
        o2 = c.post("/api/orders", headers=h, json={"items": [esp], "payment": "karta", "customerPhone": "+998901112233", "discountPct": 20}).json()
        assert o2["discount"] == int(o2["subtotal"] * 0.20 / 100 + 0.5) * 100
        plain = c.post("/api/orders", headers=h, json={"items": [esp], "payment": "karta"}).json()
        assert plain["discount"] == 0
        lst = c.get("/api/customers", headers=h).json()
        assert lst[0]["orders"] == 0 or lst[0]["phone"] == "+998901112233"
        assert c.get("/api/customer-groups", headers=h).json()[0]["members"] == 1

        # 2+1 bundle beats a smaller percent promo
        assert c.post("/api/promotions", headers=h, json={"name": "bad", "kind": "bundle", "buyQty": 2}).status_code == 422
        assert c.post("/api/promotions", headers=h, json={"name": "bad", "kind": "percent", "pct": 0}).status_code == 422
        r = c.post("/api/promotions", headers=h, json={"name": "2+1 espresso", "kind": "bundle", "buyQty": 2, "freeQty": 1,
                                                       "target": "product", "keys": ["espresso"]})
        assert r.status_code == 200, r.text
        assert r.json()["kind"] == "bundle" and r.json()["pct"] == 0
        c.post("/api/promotions", headers=h, json={"name": "-5%", "pct": 5})
        o3 = c.post("/api/orders", headers=h, json={"items": [{**esp, "qty": 7}], "payment": "karta"}).json()
        line = o3["items"][0]
        assert line["promo"] == "2+1 espresso" and line["promoDiscount"] == 2 * line["unitPrice"]
        o4 = c.post("/api/orders", headers=h, json={"items": [{**esp, "qty": 2}], "payment": "karta"}).json()
        assert o4["items"][0]["promo"] == "-5%"

        # public feedback, rate limited, visible to managers
        assert c.get("/api/public/market-kofe/info").json()["feedback"] is True
        assert c.get("/api/public/nope-nope/info").status_code == 404
        assert c.post("/api/public/market-kofe/feedback", json={"rating": 5, "text": "Zo'r!", "orderNumber": "12"}).status_code == 200
        assert c.post("/api/public/market-kofe/feedback", json={"rating": 6}).status_code == 422
        for _ in range(3):
            c.post("/api/public/market-kofe/feedback", json={"rating": 3})
        assert c.post("/api/public/market-kofe/feedback", json={"rating": 3}).status_code == 200
        assert c.post("/api/public/market-kofe/feedback", json={"rating": 3}).status_code == 429
        fb = c.get("/api/feedbacks", headers=h).json()
        assert fb["count"] == 5 and fb["distribution"]["5"] == 1 and fb["average"] == round((5 + 3 * 4) / 5, 2)

        # broadcast needs a bot and a channel
        assert c.post("/api/marketing/broadcast", headers=h, json={"text": "Bugun -20%"}).status_code == 409
        c.put("/api/stock/config", headers=h, json={"autoStoplist": False, "telegramToken": "123456:" + "B" * 30})
        assert c.post("/api/marketing/broadcast", headers=h, json={"text": "Bugun -20%"}).status_code == 409
        cfg = c.put("/api/marketing/config", headers=h, json={"telegramChannel": "@marketkofe", "feedbackEnabled": False}).json()
        assert cfg["botConfigured"] is True
        assert c.post("/api/marketing/broadcast", headers=h, json={"text": "Bugun -20%"}).status_code == 200
        assert sent == [("@marketkofe", "Bugun -20%")]
        assert c.post("/api/public/market-kofe/feedback", json={"rating": 4}).status_code in (403, 429)

        h2 = company(c, "market-kofe-2")
        assert c.put(f"/api/customer-groups/{vip['id']}", headers=h2, json={"name": "x"}).status_code == 404
        assert c.post("/api/customers", headers=h2, json={"phone": "+998901112299", "groupId": vip["id"]}).status_code == 404
