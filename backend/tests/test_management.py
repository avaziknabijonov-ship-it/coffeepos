import os
import tempfile

os.environ["ALLOW_PUBLIC_REGISTRATION"] = "1"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def register(c, slug):
    r = c.post("/api/auth/register", json={"companyName": slug, "slug": slug, "ownerName": "Ega", "ownerPin": "1111"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def login(c, slug, pin, ua="tablet"):
    r = c.post("/api/auth/login", json={"company": slug, "pin": pin}, headers={"User-Agent": ua})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_sessions_branches_receipt():
    with TestClient(app) as c:
        h = register(c, "boshqa-kofe")
        c.post("/api/staff", headers=h, json={"name": "Kassir", "role": "kassir", "pin": "2222"})
        k1 = login(c, "boshqa-kofe", "2222", "Kassa planshet")
        k2 = login(c, "boshqa-kofe", "2222", "Telefon")
        assert c.get("/api/me", headers=k1).status_code == 200

        sessions = c.get("/api/sessions", headers=h).json()
        assert {s["userAgent"] for s in sessions} >= {"Kassa planshet", "Telefon"}
        assert sum(1 for s in sessions if s["current"]) == 1
        assert c.get("/api/sessions", headers=k1).status_code == 403
        tablet = next(s for s in sessions if s["userAgent"] == "Kassa planshet")
        assert c.post(f"/api/sessions/{tablet['id']}/revoke", headers=h).status_code == 200
        assert c.get("/api/me", headers=k1).status_code == 401
        assert c.get("/api/me", headers=k2).status_code == 200
        kassir_id = next(s for s in c.get("/api/staff", headers=h).json() if s["name"] == "Kassir")["id"]
        assert c.post(f"/api/sessions/revoke-staff/{kassir_id}", headers=h).json()["revoked"] == 1
        assert c.get("/api/me", headers=k2).status_code == 401

        # branches: owner-only, linked group, switching without a PIN, consolidated numbers
        c.post("/api/staff", headers=h, json={"name": "Admin", "role": "admin", "pin": "3333"})
        a = login(c, "boshqa-kofe", "3333")
        assert c.get("/api/branches", headers=a).status_code == 403
        assert c.post("/api/branches", headers=h, json={"companyName": "Filial 2", "slug": "boshqa-kofe", "ownerPin": "4444"}).status_code == 409
        r = c.post("/api/branches", headers=h, json={"companyName": "Filial 2", "slug": "boshqa-kofe-2", "ownerPin": "4444"})
        assert r.status_code == 200, r.text
        br = c.get("/api/branches", headers=h).json()
        assert [b["slug"] for b in br["branches"]] == ["boshqa-kofe", "boshqa-kofe-2"]
        sw = c.post("/api/branches/boshqa-kofe-2/switch", headers=h)
        assert sw.status_code == 200 and sw.json()["company"]["slug"] == "boshqa-kofe-2"
        h2 = {"Authorization": "Bearer " + sw.json()["token"]}
        assert c.post("/api/shifts/open", headers=h2, json={"openingCash": 0}).status_code == 200
        c.post("/api/orders", headers=h2, json={"items": [{"productId": "espresso", "size": "-", "modIds": [], "qty": 1}], "payment": "karta"})
        br2 = c.get("/api/branches", headers=h2).json()
        assert br2["today"]["orders"] == 1 and next(b for b in br2["branches"] if b["current"])["slug"] == "boshqa-kofe-2"
        # an unrelated company is not reachable
        register(c, "begona-kofe")
        assert c.post("/api/branches/begona-kofe/switch", headers=h).status_code == 404

        # receipt template is delivered with the menu
        assert c.get("/api/menu", headers=h).json()["receipt"] == {"header": "", "footer": "", "showFeedback": False}
        cfg = c.put("/api/receipt/config", headers=h, json={"header": "Toshkent, Navoiy 1", "footer": "Rahmat!", "showFeedback": True}).json()
        assert cfg["showFeedback"] is True and c.get("/api/menu", headers=h).json()["receipt"]["footer"] == "Rahmat!"
