import os
import tempfile
import time

os.environ["ALLOW_PUBLIC_REGISTRATION"] = "1"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def company(c, slug):
    r = c.post("/api/auth/register", json={"companyName": slug, "slug": slug, "ownerName": "Ega", "ownerPin": "1111"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_accounts_transactions_pnl_and_categories():
    with TestClient(app) as c:
        h = company(c, "moliya-kofe")
        accounts = c.get("/api/finance/accounts", headers=h).json()
        assert sorted(a["kind"] for a in accounts) == ["bank", "card", "cash"] and all(a["isDefault"] for a in accounts)
        cash = next(a for a in accounts if a["kind"] == "cash")
        card = next(a for a in accounts if a["kind"] == "card")
        bank = next(a for a in accounts if a["kind"] == "bank")
        assert c.put(f"/api/finance/accounts/{cash['id']}", headers=h,
                     json={"name": "Kassa", "kind": "cash", "openingBalance": 100000}).status_code == 200
        assert c.put(f"/api/finance/accounts/{cash['id']}", headers=h,
                     json={"name": "Kassa", "kind": "bank", "openingBalance": 0}).status_code == 409
        time.sleep(0.01)

        assert c.post("/api/shifts/open", headers=h, json={"openingCash": 0}).status_code == 200
        latte = {"productId": "latte", "size": "M", "modIds": [], "qty": 1}
        o_cash = c.post("/api/orders", headers=h, json={"items": [latte], "payment": "naqd"}).json()
        o_card = c.post("/api/orders", headers=h, json={"items": [latte, latte], "payment": "karta"}).json()
        c.post("/api/expenses", headers=h, json={"amount": 20000, "category": "Kommunal", "payment": "cash"})
        c.post("/api/expenses", headers=h, json={"amount": 5000, "category": "Kommunal", "payment": "bank"})
        assert c.post("/api/finance/transfer", headers=h, json={"fromId": cash["id"], "toId": bank["id"], "amount": 50000}).status_code == 200
        assert c.post("/api/finance/transfer", headers=h, json={"fromId": cash["id"], "toId": cash["id"], "amount": 1}).status_code == 400
        other = c.post("/api/finance/txns", headers=h, json={"accountId": bank["id"], "amount": 7000, "category": "Bank foizi"})
        assert other.status_code == 200
        assert c.post("/api/finance/txns", headers=h, json={"accountId": bank["id"], "amount": 0, "category": "x"}).status_code == 400

        bal = {a["id"]: a["balance"] for a in c.get("/api/finance/accounts", headers=h).json()}
        assert bal[cash["id"]] == 100000 + o_cash["total"] - 20000 - 50000
        assert bal[card["id"]] == o_card["total"]
        assert bal[bank["id"]] == -5000 + 50000 + 7000

        txns = c.get("/api/finance/txns", headers=h).json()
        types = [r["type"] for r in txns["rows"]]
        assert types.count("transfer") == 2 and "sales" in types and "income" in types
        flow = txns["cashflow"][-1]
        assert flow["inflow"] == o_cash["total"] + o_card["total"] + 7000 and flow["outflow"] == 25000

        pnl = c.get("/api/finance/pnl", headers=h).json()["total"]
        assert pnl["netRevenue"] == o_cash["total"] + o_card["total"]
        assert pnl["cogs"] == o_cash["cost"] + o_card["cost"]
        assert pnl["expenses"] == {"Kommunal": 25000} and pnl["otherIncome"] == 7000
        assert pnl["netProfit"] == pnl["netRevenue"] - pnl["cogs"] - 25000 + 7000

        # deleting one side of a transfer removes both
        tr = next(r for r in txns["rows"] if r["type"] == "transfer")
        assert c.delete(f"/api/finance/txns/{tr['id']}", headers=h).status_code == 200
        assert [r["type"] for r in c.get("/api/finance/txns", headers=h).json()["rows"]].count("transfer") == 0

        cats = c.post("/api/expense-categories", headers=h, json={"name": "Ijara"}).json()
        assert cats[0] == "Ijara" and "Kommunal" in cats
        assert "Ijara" not in c.delete("/api/expense-categories/Ijara", headers=h).json()

        h2 = company(c, "moliya-kofe-2")
        assert c.post("/api/finance/txns", headers=h2, json={"accountId": bank["id"], "amount": 1, "category": "x"}).status_code == 404
