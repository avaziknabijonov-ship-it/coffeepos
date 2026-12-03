import os
import tempfile

os.environ["ALLOW_PUBLIC_REGISTRATION"] = "1"
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def company(c, slug):
    r = c.post("/api/auth/register", json={"companyName": slug, "slug": slug, "ownerName": "Ega", "ownerPin": "1111"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def purchase(c, h, number, qty, price, wh=0, status="unpaid", supplier="Sut zavodi", received=1780000000000):
    return c.post("/api/purchases", headers=h, json={
        "number": number, "supplier": supplier, "received_at": received, "payment_status": status,
        "warehouse_id": wh, "lines": [{"ing": "milk", "qty": qty, "unit_price": price}]})


def wh_stock(c, h, wid):
    return next(w for w in c.get("/api/warehouses", headers=h).json() if w["id"] == wid)["stock"]


def test_warehouses_transfers_and_supplier_debts():
    with TestClient(app) as c:
        slug = "ombor-kofe"
        h = company(c, slug)
        back = c.post("/api/warehouses", headers=h, json={"name": "Orqa ombor"}).json()
        assert [w["id"] for w in c.get("/api/warehouses", headers=h).json()] == [0, back["id"]]

        # delivery into the back store does not touch the sales stock
        r = purchase(c, h, "W1", 10000, 10, wh=back["id"])
        assert r.status_code == 200, r.text
        assert r.json()["warehouseId"] == back["id"] and r.json()["debt"] == 100000
        assert wh_stock(c, h, back["id"])["milk"] == 10000
        assert wh_stock(c, h, 0)["milk"] == 0
        # second delivery to main at another price: cost averages over all warehouses
        assert purchase(c, h, "W2", 10000, 20, status="paid", received=1780000001000).status_code == 200
        milk = next(i for i in c.get("/api/menu", headers=h).json()["ingredients"] if i["id"] == "milk")
        assert abs(milk["cost"] - 15) < 1e-6

        # transfer back store -> main
        bad = {"fromWh": back["id"], "toWh": 0, "lines": [{"ing": "milk", "qty": 20000}]}
        assert c.post("/api/transfers", headers=h, json=bad).status_code == 409
        t = c.post("/api/transfers", headers=h, json={**bad, "lines": [{"ing": "milk", "qty": 4000}]})
        assert t.status_code == 200, t.text
        assert t.json()["status"] == "done"
        assert wh_stock(c, h, back["id"])["milk"] == 6000 and wh_stock(c, h, 0)["milk"] == 14000
        assert c.post("/api/transfers", headers=h, json={"fromWh": 0, "toWh": 0, "lines": [{"ing": "milk", "qty": 1}]}).status_code == 400

        # barista requests, manager approves; rejection changes nothing
        c.post("/api/staff", headers=h, json={"name": "Bar", "role": "barista", "pin": "3333"})
        b = {"Authorization": "Bearer " + c.post("/api/auth/login", json={"company": slug, "pin": "3333"}).json()["token"]}
        assert c.post("/api/transfers", headers=b, json={**bad, "lines": [{"ing": "milk", "qty": 1}]}).status_code == 403
        req = c.post("/api/transfers/request", headers=b, json={**bad, "lines": [{"ing": "milk", "qty": 1000}]}).json()
        assert req["status"] == "requested" and wh_stock(c, h, 0)["milk"] == 14000
        assert len(c.get("/api/transfers", headers=b).json()) == 1
        assert c.post(f"/api/transfers/{req['id']}/approve", headers=b).status_code == 403
        assert c.post(f"/api/transfers/{req['id']}/approve", headers=h).json()["status"] == "done"
        assert wh_stock(c, h, 0)["milk"] == 15000
        assert c.post(f"/api/transfers/{req['id']}/reject", headers=h).status_code == 409
        req2 = c.post("/api/transfers/request", headers=b, json={**bad, "lines": [{"ing": "milk", "qty": 1}]}).json()
        assert c.post(f"/api/transfers/{req2['id']}/reject", headers=h).json()["status"] == "rejected"

        # write-off in the back store, warehouse can't be deleted while it holds stock
        adj = c.post(f"/api/warehouses/{back['id']}/adjust", headers=h, json={"ing": "milk", "qty": 500, "reason": "writeoff", "note": "expired"})
        assert adj.status_code == 200 and adj.json()["qty"] == 4500
        assert c.delete(f"/api/warehouses/{back['id']}", headers=h).status_code == 409

        # cancelling the back-store invoice needs its stock there
        p1 = next(p for p in c.get("/api/purchases", headers=h).json() if p["number"] == "W1")
        assert c.post(f"/api/purchases/{p1['id']}/cancel", headers=h).status_code == 409

        # supplier debts: W1 unpaid 100000, W2 paid; pay in two parts
        purchase(c, h, "W3", 1000, 30, received=1780000002000)  # +30000 debt
        debts = c.get("/api/suppliers/debts", headers=h).json()
        assert debts["totalDebt"] == 130000 and debts["suppliers"][0]["debt"] == 130000
        assert c.post("/api/suppliers/pay", headers=h, json={"supplier": "Sut zavodi", "amount": 200000}).status_code == 409
        assert c.post("/api/suppliers/pay", headers=h, json={"supplier": "Sut zavodi", "amount": 1000, "payment": "cash"}).status_code == 409
        pay = c.post("/api/suppliers/pay", headers=h, json={"supplier": "Sut zavodi", "amount": 110000}).json()
        assert [a["amount"] for a in pay["allocations"]] == [100000, 10000]
        purchases = {p["number"]: p for p in c.get("/api/purchases", headers=h).json()}
        assert purchases["W1"]["paymentStatus"] == "paid" and purchases["W3"]["paymentStatus"] == "partial"
        assert c.get("/api/suppliers/debts", headers=h).json()["totalDebt"] == 20000

        # cash supplier payments reduce the expected cash in the shift
        assert c.post("/api/shifts/open", headers=h, json={"openingCash": 50000}).status_code == 200
        assert c.post("/api/suppliers/pay", headers=h, json={"supplier": "Sut zavodi", "amount": 20000, "payment": "cash"}).status_code == 200
        assert c.get("/api/shifts/current", headers=h).json()["expectedCash"] == 30000

        other = company(c, "ombor-kofe-2")
        assert c.post(f"/api/transfers/{req2['id']}/approve", headers=other).status_code == 404
        assert c.post("/api/purchases", headers=other, json={"number": "X", "supplier": "s", "received_at": 1, "warehouse_id": back["id"],
                                                              "lines": [{"ing": "milk", "qty": 1, "unit_price": 1}]}).status_code == 404
