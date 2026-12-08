import datetime as dt
import io
import json
import math
import os
import tempfile
import wave

import numpy as np
import pandas as pd
from starlette.testclient import TestClient

import api
import analytics as an
import categorizer as cz
import goals as gl
import insights as ins
import report as rp
import tts

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BANK_A_PATH = os.path.join(BASE_DIR, "data", "sample_bank_a.csv")
BANK_B_PATH = os.path.join(BASE_DIR, "data", "sample_bank_b.csv")

# Share the loaded model bundle across test clients to keep tests fast without mutating disk files.
_SHARED_BUNDLE = cz.load_model(os.path.join(BASE_DIR, cz.MODEL_PATH))
_SHARED_SCORES = cz.messy_scores(_SHARED_BUNDLE)


def make_client(tmpdir, static_dir=None):
    store = api.WorkspaceStore(
        corrections_path=os.path.join(tmpdir, "corrections.csv"),
        budgets_path=os.path.join(tmpdir, "budgets.json"),
        goals_path=os.path.join(tmpdir, "goals.json"),
        model_path=os.path.join(tmpdir, "categorizer.joblib"),
        matrix_path=os.path.join(BASE_DIR, cz.MATRIX_PATH),
        bundle=_SHARED_BUNDLE,
        scores=dict(_SHARED_SCORES),
    )
    app = api.create_app(store=store, static_dir=static_dir or os.path.join(tmpdir, "no_dist"))
    return TestClient(app), store


def fake_wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(b"\x00\x00" * 2400)
    return buf.getvalue()


def test_sanitize_handles_special_types():
    payload = {
        "nan": float("nan"),
        "inf": float("inf"),
        "ninf": float("-inf"),
        "np_float": np.float64(12.5),
        "np_nan": np.float64("nan"),
        "np_int": np.int64(7),
        "np_bool": np.bool_(True),
        "ts": pd.Timestamp("2026-05-15 10:30:00"),
        "nat": pd.NaT,
        "date": dt.date(2026, 5, 16),
        "period": pd.Period("2026-05", freq="M"),
        "arr": np.array([1.0, float("nan"), 3.0]),
    }
    raw = api.SafeJSONResponse(payload).body.decode("utf-8")
    parsed = json.loads(raw)
    assert parsed["nan"] is None
    assert parsed["inf"] is None
    assert parsed["ninf"] is None
    assert parsed["np_float"] == 12.5
    assert parsed["np_nan"] is None
    assert parsed["np_int"] == 7
    assert parsed["np_bool"] is True
    assert parsed["ts"] == "2026-05-15"
    assert parsed["nat"] is None
    assert parsed["date"] == "2026-05-16"
    assert parsed["period"] == "2026-05"
    assert parsed["arr"] == [1.0, None, 3.0]


def test_initial_state_and_unloaded_guards():
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = make_client(tmp)
        res = client.get("/api/state")
        assert res.status_code == 200
        state = res.json()
        assert state["loaded"] is False
        assert state["source_mode"] == "none"
        assert state["sources"] == []
        assert state["upload_summary"] is None
        assert state["months"] == []
        assert state["categories"] == cz.CATEGORIES
        assert state["credit_labels"] == ["Income", "Refund"]
        assert state["self_transfer_label"] == an.SELF_TRANSFER
        assert state["has_self_transfers"] is False
        assert state["date_bounds"] is None
        assert state["amount_max"] == 0.0
        assert state["row_count"] == 0
        assert state["model"]["name"] == _SHARED_BUNDLE["name"]
        assert state["model"]["n_corrections"] == 0
        assert state["model"]["retrain_result"] is None
        assert "hybrid" in state["model"]["scores"] and "ml_only" in state["model"]["scores"]
        assert state["languages"] == rp.LANGUAGES
        assert isinstance(state["has_gemini_key"], bool)

        for url in ["/api/dashboard", "/api/transactions", "/api/insights", "/api/export/2026-05"]:
            r = client.get(url)
            assert r.status_code == 400, f"Expected 400 for {url}, got {r.status_code}"

        r = client.post("/api/corrections", json={"updates": []})
        assert r.status_code == 400


def test_sample_dashboard_and_transactions():
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = make_client(tmp)
        res = client.post("/api/sample")
        assert res.status_code == 200
        state = res.json()
        assert state["loaded"] is True
        assert state["source_mode"] == "sample"
        assert state["sources"] == ["sample data"]
        assert state["upload_summary"] is None
        assert state["row_count"] > 100
        assert len(state["months"]) >= 3
        assert state["date_bounds"]["min"] <= state["date_bounds"]["max"]
        assert state["amount_max"] > 0

        dash = client.get("/api/dashboard")
        assert dash.status_code == 200
        d = dash.json()
        assert set(d["summary"].keys()) == {"spent", "transfers", "income", "savings", "savings_pct"}
        assert set(d["mom"].keys()) == {"spent", "transfers", "income", "savings", "savings_pct"}
        assert d["summary"]["spent"] > 0
        assert len(d["categories"]) > 0
        assert abs(sum(c["pct"] for c in d["categories"]) - 100.0) < 0.01
        assert len(d["monthly"]) >= 3
        assert len(d["top_merchants"]) <= 5
        assert len(d["biggest_transactions"]) <= 5
        assert d["has_self_transfers"] is False

        tx = client.get("/api/transactions")
        assert tx.status_code == 200
        t = tx.json()
        assert t["total_count"] == state["row_count"]
        assert t["filtered_count"] == state["row_count"]
        assert t["totals"]["spent"] == d["summary"]["spent"]
        assert len(t["rows"]) == state["row_count"]
        first = t["rows"][0]
        assert set(first.keys()) == {
            "id", "date", "merchant", "description", "type", "amount", "category", "source", "editable"
        }

        tx_food = client.get("/api/transactions", params={"categories": "Food", "min_amount": "100"})
        assert tx_food.status_code == 200
        tf = tx_food.json()
        assert tf["filtered_count"] > 0
        assert all(r["category"] == "Food" and r["amount"] >= 100 for r in tf["rows"])

        tx_search = client.get("/api/transactions", params={"search": "swiggy"})
        assert tx_search.status_code == 200
        assert all(
            "swiggy" in (r["merchant"] + " " + r["description"]).lower()
            for r in tx_search.json()["rows"]
        )

        bad = client.get("/api/transactions", params={"start": "not-a-date"})
        assert bad.status_code == 400


def test_upload_preview_single_multi_and_errors():
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = make_client(tmp)
        with open(BANK_A_PATH, "rb") as fa, open(BANK_B_PATH, "rb") as fb:
            bytes_a, bytes_b = fa.read(), fb.read()

        prev = client.post(
            "/api/upload/preview-labels",
            files=[
                ("files", ("statement.csv", bytes_a, "text/csv")),
                ("files", ("statement.csv", bytes_b, "text/csv")),
            ],
        )
        assert prev.status_code == 200
        labels_out = prev.json()["labels"]
        assert labels_out == [
            {"filename": "statement.csv", "default_label": "statement"},
            {"filename": "statement.csv", "default_label": "statement (2)"},
        ]

        single = client.post(
            "/api/upload",
            files=[("files", ("sample_bank_a.csv", bytes_a, "text/csv"))],
        )
        assert single.status_code == 200
        s1 = single.json()
        assert s1["loaded"] is True
        assert s1["source_mode"] == "upload"
        assert s1["sources"] == ["sample_bank_a"]
        assert s1["upload_summary"] is None

        multi = client.post(
            "/api/upload",
            files=[
                ("files", ("sample_bank_a.csv", bytes_a, "text/csv")),
                ("files", ("sample_bank_b.csv", bytes_b, "text/csv")),
            ],
            data={"labels": json.dumps(["HDFC", "ICICI"])},
        )
        assert multi.status_code == 200
        sm = multi.json()
        assert sm["sources"] == ["HDFC", "ICICI"]
        assert sm["has_self_transfers"] is True
        assert sm["upload_summary"]["duplicates_removed"] == 1
        assert sm["upload_summary"]["self_transfers"] == 3
        assert sm["upload_summary"]["files"] == [["sample_bank_a.csv", 14], ["sample_bank_b.csv", 10]]

        dash_hdfc = client.get("/api/dashboard", params={"source": "HDFC"}).json()
        dash_all = client.get("/api/dashboard").json()
        assert dash_hdfc["summary"]["spent"] < dash_all["summary"]["spent"]
        assert dash_all["has_self_transfers"] is True

        tx_all = client.get("/api/transactions").json()
        self_rows = [r for r in tx_all["rows"] if r["category"] == an.SELF_TRANSFER]
        credit_rows = [r for r in tx_all["rows"] if r["type"] == "credit"]
        assert len(self_rows) == 6
        assert all(r["editable"] is False for r in self_rows)
        assert all(r["editable"] is False for r in credit_rows)

        weird_csv = b"Date,CustomNote,Amount\n2026-05-01,Swiggy Order,450\n"
        res_422 = client.post(
            "/api/upload",
            files=[("files", ("weird.csv", weird_csv, "text/csv"))],
        )
        assert res_422.status_code == 422
        err_422 = res_422.json()
        assert err_422["code"] == "missing_column"
        assert err_422["file"] == "weird.csv"
        assert err_422["columns"] == ["Date", "CustomNote", "Amount"]

        res_ok = client.post(
            "/api/upload",
            files=[("files", ("weird.csv", weird_csv, "text/csv"))],
            data={"description_columns": json.dumps({"weird.csv": "CustomNote"})},
        )
        assert res_ok.status_code == 200
        assert res_ok.json()["row_count"] == 1

        res_400 = client.post(
            "/api/upload",
            files=[("files", ("notes.txt", b"hello", "text/plain"))],
        )
        assert res_400.status_code == 400
        err_400 = res_400.json()
        assert err_400["code"] == "parse_error"
        assert err_400["file"] == "notes.txt"


def test_corrections_and_retrain_and_confusion_matrix():
    with tempfile.TemporaryDirectory() as tmp:
        client, store = make_client(tmp)
        client.post("/api/sample")

        r_no_corr = client.post("/api/model/retrain")
        assert r_no_corr.status_code == 400

        tx = client.get("/api/transactions").json()["rows"]
        editable_row = next(r for r in tx if r["editable"])
        credit_row = next(r for r in tx if r["type"] == "credit")
        new_cat = "Travel" if editable_row["category"] != "Travel" else "Health"

        res = client.post(
            "/api/corrections",
            json={
                "updates": [
                    {"id": editable_row["id"], "category": new_cat},
                    {"id": credit_row["id"], "category": "Food"},
                    {"id": editable_row["id"], "category": "Income"},
                    {"id": 999999, "category": "Food"},
                ]
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["saved"] == 1
        assert body["ignored"] == 3
        assert body["state"]["model"]["n_corrections"] == 1

        updated_row = next(r for r in client.get("/api/transactions").json()["rows"] if r["id"] == editable_row["id"])
        assert updated_row["category"] == new_cat

        # Retrain with isolated confusion matrix paths so repo models/ files are never touched
        orig_matrix = cz.MATRIX_PATH
        orig_clean_matrix = cz.CLEAN_MATRIX_PATH
        cz.MATRIX_PATH = os.path.join(tmp, "confusion_matrix.png")
        cz.CLEAN_MATRIX_PATH = os.path.join(tmp, "confusion_matrix_clean.png")
        try:
            rt = client.post("/api/model/retrain")
        finally:
            cz.MATRIX_PATH = orig_matrix
            cz.CLEAN_MATRIX_PATH = orig_clean_matrix

        assert rt.status_code == 200
        model = rt.json()
        assert model["n_corrections"] == 1
        assert model["retrain_result"] is not None
        assert "before" in model["retrain_result"] and "after" in model["retrain_result"]
        assert 0.0 <= model["retrain_result"]["clean_accuracy"] <= 1.0
        assert model["retrain_result"]["n_corrections"] == 1

        cm = client.get("/api/model/confusion-matrix")
        assert cm.status_code == 200
        assert cm.headers["content-type"].startswith("image/png")
        assert cm.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_insights_budgets_ai_report_audio_and_export():
    with tempfile.TemporaryDirectory() as tmp:
        client, store = make_client(tmp)
        state = client.post("/api/sample").json()
        month = state["months"][0]["key"]

        pb = client.put("/api/budgets", json={"budgets": {"Food": 5000, "Travel": 0, "Shopping": 3000}})
        assert pb.status_code == 200
        assert pb.json()["budgets"] == {"Food": 5000.0, "Shopping": 3000.0}

        assert client.put("/api/budgets", json={"budgets": {"Food": -10}}).status_code == 400

        ins_res = client.get("/api/insights", params={"month": month})
        assert ins_res.status_code == 200
        data = ins_res.json()
        assert data["month"] == month
        assert data["budgets"] == {"Food": 5000.0, "Shopping": 3000.0}
        assert len(data["budget_status"]) == 2
        assert "Transfers" not in data["spendable_categories"]
        assert "monthly_total" in data["subscriptions"] and "items" in data["subscriptions"]
        assert data["forecast"]["available"] is True
        assert data["forecast"]["next_month_label"] is not None
        assert any(s["is_predicted"] for s in data["forecast"]["series"])
        assert data["forecast"]["total_predicted"] >= 0

        assert client.post("/api/insights/audio", json={"month": month, "language": "en"}).status_code == 400
        assert client.get(f"/api/insights/audio/{month}/en").status_code == 404

        orig_gen_report = rp.generate_report
        orig_gen_audio = tts.generate_audio
        wav_bytes = fake_wav_bytes()
        audio_calls = {"n": 0}

        def fake_report(stats, language="en", ask=None):
            return {
                "summary": f"Summary for {stats['month']} in {language}.",
                "tips": ["Cook more at home.", "Review subscriptions."],
                "language": language,
            }

        def fake_audio(report_obj, language, ask=None):
            audio_calls["n"] += 1
            return {"wav": wav_bytes, "seconds": 0.1}

        rp.generate_report = fake_report
        tts.generate_audio = fake_audio
        try:
            rep = client.post(
                "/api/insights/report",
                json={"month": month, "language": "en", "include_goals": True},
            )
            assert rep.status_code == 200
            rep_data = rep.json()
            assert rep_data["language"] == "en"
            assert len(rep_data["tips"]) == 2

            aud1 = client.post("/api/insights/audio", json={"month": month, "language": "en"})
            assert aud1.status_code == 200
            aud1_data = aud1.json()
            assert aud1_data["audio_url"] == f"/api/insights/audio/{month}/en"
            assert aud1_data["filename"] == f"expense-report-{month}-en.wav"
            assert audio_calls["n"] == 1

            aud2 = client.post("/api/insights/audio", json={"month": month, "language": "en"})
            assert aud2.status_code == 200
            assert audio_calls["n"] == 1
            assert store.call_counts["calls_speech"] == 1

            wav_res = client.get(aud1_data["audio_url"])
            assert wav_res.status_code == 200
            assert wav_res.headers["content-type"].startswith("audio/wav")
            assert wav_res.content == wav_bytes

            ins_cached = client.get("/api/insights", params={"month": month}).json()
            assert "en" in ins_cached["cached_reports"]
            assert "en" in ins_cached["cached_audio"]

            exp = client.get(f"/api/export/{month}", params={"language": "en"})
            assert exp.status_code == 200
            assert "text/html" in exp.headers["content-type"]
            assert f'filename="expense-report-{month}.html"' in exp.headers["content-disposition"]
            assert "Cook more at home." in exp.text

            for _ in range(rp.REPORT_LIMIT - 1):
                r = client.post("/api/insights/report", json={"month": month, "language": "hi"})
                assert r.status_code == 200
            r_limit = client.post("/api/insights/report", json={"month": month, "language": "hinglish"})
            assert r_limit.status_code == 429
            assert r_limit.json()["error"] == rp.REPORT_LIMIT_MESSAGE

            client.post("/api/sample")
            assert store.reports == {}
            assert store.audio == {}
            assert store.call_counts["calls_report"] == rp.REPORT_LIMIT
        finally:
            rp.generate_report = orig_gen_report
            tts.generate_audio = orig_gen_audio

        def failing_report(stats, language="en", ask=None):
            raise rp.ReportError("No API key")

        store.call_counts.clear()
        rp.generate_report = failing_report
        try:
            r_err = client.post("/api/insights/report", json={"month": month, "language": "en"})
            assert r_err.status_code == 400
            assert r_err.json()["error"] == "No API key"
        finally:
            rp.generate_report = orig_gen_report


def test_goals_crud_and_evaluation():
    with tempfile.TemporaryDirectory() as tmp:
        client, _ = make_client(tmp)
        client.post("/api/sample")

        empty = client.get("/api/goals")
        assert empty.status_code == 200
        eg = empty.json()
        assert eg["goals"] == []
        assert eg["combined_warning"] is None
        assert len(eg["recent_savings"]["months"]) >= 1
        assert eg["recent_savings"]["period_label"] != ""

        future = (dt.date.today() + dt.timedelta(days=180)).isoformat()
        g1_res = client.post(
            "/api/goals",
            json={"name": "Emergency Fund", "target": 5000000, "target_date": future, "saved": 10000},
        )
        assert g1_res.status_code == 200
        g1_data = g1_res.json()
        assert len(g1_data["goals"]) == 1
        g1 = g1_data["goals"][0]
        assert g1["name"] == "Emergency Fund"
        assert g1["evaluation"]["status"] == gl.OFF_TRACK
        assert len(g1["cuts"]) > 0
        assert set(g1["cuts"][0].keys()) == {"category", "current", "cut", "new_amount", "text"}

        g2_res = client.post(
            "/api/goals",
            json={"name": "Laptop", "target": 120000, "target_date": future, "saved": 0},
        )
        assert g2_res.status_code == 200
        assert g2_res.json()["combined_warning"] is not None

        assert client.post("/api/goals", json={"name": "", "target": 1000, "target_date": future}).status_code == 400
        assert client.post("/api/goals", json={"name": "X", "target": -5, "target_date": future}).status_code == 400
        assert client.post("/api/goals", json={"name": "X", "target": 1000, "target_date": "bad"}).status_code == 400

        patch_res = client.patch(f"/api/goals/{g1['id']}", json={"saved": 5000000})
        assert patch_res.status_code == 200
        patched = next(g for g in patch_res.json()["goals"] if g["id"] == g1["id"])
        assert patched["saved"] == 5000000.0
        assert patched["evaluation"]["reached"] is True
        assert patched["evaluation"]["reach_date_label"] == "Reached"

        assert client.patch(f"/api/goals/{g1['id']}", json={"saved": -1}).status_code == 400
        assert client.patch("/api/goals/nonexistent", json={"saved": 100}).status_code == 404

        del_res = client.delete(f"/api/goals/{g1['id']}")
        assert del_res.status_code == 200
        assert all(g["id"] != g1["id"] for g in del_res.json()["goals"])
        assert client.delete("/api/goals/nonexistent").status_code == 404


def test_cors_and_static_spa_fallback():
    with tempfile.TemporaryDirectory() as tmp:
        dist = os.path.join(tmp, "dist")
        os.makedirs(os.path.join(dist, "assets"), exist_ok=True)
        with open(os.path.join(dist, "index.html"), "w", encoding="utf-8") as f:
            f.write("<!doctype html><html><body>SPA SHELL</body></html>")
        with open(os.path.join(dist, "assets", "app.js"), "w", encoding="utf-8") as f:
            f.write("console.log('ok');")

        client, _ = make_client(tmp, static_dir=dist)

        preflight = client.options(
            "/api/state",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"

        root = client.get("/")
        assert root.status_code == 200 and "SPA SHELL" in root.text
        spa = client.get("/transactions")
        assert spa.status_code == 200 and "SPA SHELL" in spa.text

        asset = client.get("/assets/app.js")
        assert asset.status_code == 200 and "console.log('ok')" in asset.text

        missing_api = client.get("/api/does-not-exist")
        assert missing_api.status_code == 404
        assert missing_api.json()["error"] == "Not found."


if __name__ == "__main__":
    tests = [
        test_sanitize_handles_special_types,
        test_initial_state_and_unloaded_guards,
        test_sample_dashboard_and_transactions,
        test_upload_preview_single_multi_and_errors,
        test_corrections_and_retrain_and_confusion_matrix,
        test_insights_budgets_ai_report_audio_and_export,
        test_goals_crud_and_evaluation,
        test_cors_and_static_spa_fallback,
    ]
    for fn in tests:
        fn()
        print(f"PASS: {fn.__name__}")
    print(f"\nAll {len(tests)} API test groups passed.")
