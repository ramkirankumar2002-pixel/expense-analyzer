import datetime as dt
import io
import json
import math
import os
import re
from typing import Any

import numpy as np
import pandas as pd
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, Response
from starlette.routing import Route

import analytics as an
import categorizer as cz
import export as ex
import goals as gl
import insights as ins
import merger as mg
import report as rp
import tts
from parser import MissingColumnError, parse_statement

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SAMPLE_PATH = os.path.join(BASE_DIR, "data", "transactions.csv")
DEFAULT_STATIC_DIR = os.path.join(BASE_DIR, "web", "dist")
CREDIT_LABELS = ["Income", "Refund"]
CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _sanitize(value: Any) -> Any:
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, np.bool_):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        f = float(value)
        return None if (math.isnan(f) or math.isinf(f)) else f
    if isinstance(value, (pd.Timestamp, dt.datetime)):
        return None if pd.isna(value) else value.date().isoformat()
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, pd.Period):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _sanitize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize(item) for item in value]
    if isinstance(value, np.ndarray):
        return [_sanitize(item) for item in value.tolist()]
    if pd.isna(value):
        return None
    return value


class SafeJSONResponse(Response):
    media_type = "application/json"

    def render(self, content: Any) -> bytes:
        return json.dumps(
            _sanitize(content),
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        ).encode("utf-8")


class _ApiError(Exception):
    def __init__(self, status_code: int, payload: dict[str, Any]):
        super().__init__(str(payload))
        self.status_code = status_code
        self.payload = payload


def _parse_period(raw: str) -> pd.Period:
    if not isinstance(raw, str) or not MONTH_RE.match(raw.strip()):
        raise _ApiError(400, {"error": f"Invalid month '{raw}'. Expected YYYY-MM."})
    return pd.Period(raw.strip(), freq="M")


def _parse_optional_date(raw: str | None) -> dt.date | None:
    if not raw or not raw.strip():
        return None
    try:
        return dt.date.fromisoformat(raw.strip())
    except ValueError:
        raise _ApiError(400, {"error": f"Invalid date '{raw}'. Expected YYYY-MM-DD."})


def _parse_finite_float(value: Any, field: str) -> float:
    if isinstance(value, bool):
        raise _ApiError(400, {"error": f"Invalid numeric value for '{field}'."})
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise _ApiError(400, {"error": f"Invalid numeric value for '{field}'."})
    if math.isnan(num) or math.isinf(num):
        raise _ApiError(400, {"error": f"Value for '{field}' must be finite."})
    return num


def _parse_optional_float(raw: str | None, field: str) -> float | None:
    if raw is None or not raw.strip():
        return None
    return _parse_finite_float(raw.strip(), field)


async def _read_json(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except Exception:
        raise _ApiError(400, {"error": "Invalid JSON body."})
    if not isinstance(data, dict):
        raise _ApiError(400, {"error": "Expected a JSON object."})
    return data


def _named_buffer(filename: str, content: bytes) -> io.BytesIO:
    buf = io.BytesIO(content)
    buf.name = filename
    return buf


class WorkspaceStore:
    def __init__(
        self,
        *,
        sample_path: str = SAMPLE_PATH,
        corrections_path: str = cz.CORRECTIONS_PATH,
        budgets_path: str = ins.BUDGETS_PATH,
        goals_path: str = gl.GOALS_PATH,
        model_path: str = cz.MODEL_PATH,
        matrix_path: str = cz.MATRIX_PATH,
        bundle: dict[str, Any] | None = None,
        scores: dict[str, float] | None = None,
    ):
        self.sample_path = sample_path
        self.corrections_path = corrections_path
        self.budgets_path = budgets_path
        self.goals_path = goals_path
        self.model_path = model_path
        self.matrix_path = matrix_path

        self._bundle = bundle
        self._scores = scores
        self.retrain_result: dict[str, Any] | None = None

        self.parsed: pd.DataFrame | None = None
        self.table: pd.DataFrame | None = None
        self.source_mode: str = "none"
        self.upload_summary: dict[str, Any] | None = None

        self.reports: dict[tuple[str, str], dict[str, Any]] = {}
        self.audio: dict[tuple[str, str], dict[str, Any]] = {}
        self.call_counts: dict[str, int] = {}

    def _ensure_model(self) -> tuple[dict[str, Any], dict[str, float]]:
        if self._bundle is None:
            self._bundle = cz.load_model(self.model_path)
        if self._scores is None:
            self._scores = cz.messy_scores(self._bundle)
        return self._bundle, self._scores

    def load_corrections(self) -> dict[str, str]:
        return cz.load_corrections(self.corrections_path)

    def load_budgets(self) -> dict[str, float]:
        return ins.load_budgets(self.budgets_path)

    def load_goals(self) -> list[dict[str, Any]]:
        return gl.load_goals(self.goals_path)

    def _categorize(self, parsed: pd.DataFrame) -> pd.DataFrame:
        bundle, _ = self._ensure_model()
        table = cz.categorize_dataframe(parsed, bundle=bundle, corrections=self.load_corrections())
        if "self_transfer" in table.columns:
            table.loc[table["self_transfer"], "category"] = an.SELF_TRANSFER
        return table

    def _require_table(self) -> pd.DataFrame:
        if self.table is None:
            raise _ApiError(400, {"error": "No statement loaded."})
        return self.table

    def _clear_ai_cache(self) -> None:
        # Keep call_counts across uploads so reloading does not reset session limits.
        self.reports.clear()
        self.audio.clear()

    @staticmethod
    def _months_list(table: pd.DataFrame) -> list[dict[str, str]]:
        periods = sorted(table["date"].dt.to_period("M").unique(), reverse=True)
        return [{"key": p.strftime("%Y-%m"), "label": p.strftime("%B %Y")} for p in periods]

    def model_dict(self) -> dict[str, Any]:
        bundle, scores = self._ensure_model()
        return {
            "name": str(bundle["name"]),
            "n_corrections": len(self.load_corrections()),
            "scores": {"hybrid": float(scores["hybrid"]), "ml_only": float(scores["ml_only"])},
            "retrain_result": self.retrain_result,
        }

    def state_dict(self) -> dict[str, Any]:
        loaded = self.table is not None
        if loaded:
            table = self.table
            sources = sorted(str(s) for s in table["source"].unique()) if "source" in table.columns else []
            months = self._months_list(table)
            has_self_transfers = bool((table["category"] == an.SELF_TRANSFER).any())
            date_bounds = (
                {"min": table["date"].min().date().isoformat(), "max": table["date"].max().date().isoformat()}
                if not table.empty
                else None
            )
            amount_max = float(table["amount"].max()) if not table.empty else 0.0
            row_count = int(len(table))
        else:
            sources = []
            months = []
            has_self_transfers = False
            date_bounds = None
            amount_max = 0.0
            row_count = 0

        return {
            "loaded": loaded,
            "source_mode": self.source_mode,
            "sources": sources,
            "upload_summary": self.upload_summary,
            "months": months,
            "categories": list(cz.CATEGORIES),
            "credit_labels": list(CREDIT_LABELS),
            "self_transfer_label": an.SELF_TRANSFER,
            "has_self_transfers": has_self_transfers,
            "date_bounds": date_bounds,
            "amount_max": amount_max,
            "row_count": row_count,
            "model": self.model_dict(),
            "languages": dict(rp.LANGUAGES),
            "has_gemini_key": bool(rp.get_api_key()),
        }

    def load_sample(self) -> dict[str, Any]:
        parsed = mg.tag_source(parse_statement(self.sample_path), "sample data")
        self.parsed = parsed
        self.source_mode = "sample"
        self.upload_summary = None
        self._clear_ai_cache()
        self.table = self._categorize(parsed)
        return self.state_dict()

    def upload_statements(
        self,
        raw_files: list[tuple[str, bytes]],
        labels: list[str] | None = None,
        description_columns: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        if not raw_files:
            raise _ApiError(400, {"code": "parse_error", "file": None, "message": "No files uploaded."})

        defaults = mg.default_labels(raw_files)
        if labels is not None:
            if len(labels) != len(raw_files):
                raise _ApiError(
                    400,
                    {"code": "parse_error", "file": None, "message": "Labels count must match uploaded files."},
                )
            resolved_labels = [str(lbl).strip() or default for lbl, default in zip(labels, defaults)]
        else:
            resolved_labels = defaults

        desc_map = description_columns or {}
        frames: list[pd.DataFrame] = []
        for filename, content in raw_files:
            desc_col = desc_map.get(filename)
            try:
                frame = parse_statement(_named_buffer(filename, content), description_column=desc_col)
            except MissingColumnError as exc:
                raise _ApiError(
                    422,
                    {
                        "code": "missing_column",
                        "file": filename,
                        "message": str(exc),
                        "columns": list(exc.columns),
                    },
                )
            except ValueError as exc:
                raise _ApiError(
                    400,
                    {"code": "parse_error", "file": filename, "message": str(exc)},
                )
            frames.append(frame)

        if len(frames) == 1:
            parsed = mg.tag_source(frames[0], resolved_labels[0])
            upload_summary = None
        else:
            parsed, summary = mg.merge_statements(list(zip(resolved_labels, frames)))
            upload_summary = {
                "files": [[name, int(len(df))] for (name, _), df in zip(raw_files, frames)],
                "duplicates_removed": int(summary["duplicates_removed"]),
                "self_transfers": int(summary["self_transfers"]),
            }

        self.parsed = parsed
        self.source_mode = "upload"
        self.upload_summary = upload_summary
        self._clear_ai_cache()
        self.table = self._categorize(parsed)
        return self.state_dict()

    def dashboard(self, source: str | None = None) -> dict[str, Any]:
        table = self._require_table()
        filtered = an.filter_transactions(table, source=source or None)

        s = an.summary(filtered)
        mom = an.month_over_month(filtered)
        cats = an.category_totals(filtered)
        cat_total = float(cats["amount"].sum()) if not cats.empty else 0.0
        months = an.monthly_spending(filtered)
        top = an.top_merchants(filtered, n=5)
        big = an.biggest_transactions(filtered, n=5)

        return {
            "summary": s,
            "mom": mom,
            "categories": [
                {
                    "category": str(r.category),
                    "amount": float(r.amount),
                    "pct": (float(r.amount) / cat_total * 100.0) if cat_total > 0 else 0.0,
                }
                for r in cats.itertuples()
            ],
            "monthly": [
                {
                    "month_key": r.month.strftime("%Y-%m"),
                    "label": r.month.strftime("%b %Y"),
                    "amount": float(r.amount),
                }
                for r in months.itertuples()
            ],
            "top_merchants": [
                {"merchant": str(r.merchant), "amount": float(r.amount), "count": int(r.count)}
                for r in top.itertuples()
            ],
            "biggest_transactions": [
                {
                    "date": r.date.date().isoformat(),
                    "merchant": str(r.merchant),
                    "amount": float(r.amount),
                    "category": str(r.category),
                }
                for r in big.itertuples()
            ],
            "has_self_transfers": bool((filtered["category"] == an.SELF_TRANSFER).any()),
        }

    def transactions(
        self,
        *,
        source: str | None = None,
        search: str = "",
        start: dt.date | None = None,
        end: dt.date | None = None,
        categories: list[str] | None = None,
        min_amount: float | None = None,
        max_amount: float | None = None,
    ) -> dict[str, Any]:
        table = self._require_table()
        shown = an.filter_transactions(
            table,
            start=start,
            end=end,
            categories=categories,
            min_amount=min_amount,
            max_amount=max_amount,
            search=search,
            source=source or None,
        )
        has_source = "source" in shown.columns
        rows = [
            {
                "id": int(idx),
                "date": r.date.date().isoformat(),
                "merchant": str(r.merchant),
                "description": str(r.description),
                "type": str(r.type),
                "amount": float(r.amount),
                "category": str(r.category),
                "source": str(r.source) if has_source else "",
                "editable": bool((r.type == "debit") and (r.category != an.SELF_TRANSFER)),
            }
            for idx, r in zip(shown.index, shown.itertuples(index=False))
        ]
        return {
            "total_count": int(len(table)),
            "filtered_count": int(len(shown)),
            "totals": {
                "spent": float(an.spending(shown)["amount"].sum()),
                "transfers": float(an.transfers_out(shown)["amount"].sum()),
                "income": float(an.credits(shown)["amount"].sum()),
            },
            "rows": rows,
        }

    def save_corrections(self, updates: list[Any]) -> dict[str, Any]:
        table = self._require_table()
        if self.parsed is None:
            raise _ApiError(400, {"error": "No statement loaded."})

        valid_categories = set(cz.CATEGORIES)
        rows: list[tuple[str, str]] = []
        for item in updates:
            if not isinstance(item, dict):
                continue
            raw_id = item.get("id")
            category = item.get("category")
            if isinstance(raw_id, bool) or not isinstance(raw_id, int):
                continue
            if raw_id not in table.index or category not in valid_categories:
                continue
            row_type = table.at[raw_id, "type"]
            row_cat = table.at[raw_id, "category"]
            if row_type != "debit" or row_cat == an.SELF_TRANSFER:
                continue
            rows.append((str(self.parsed.at[raw_id, "description"]), str(category)))

        if rows:
            cz.save_corrections(rows, path=self.corrections_path)
            self.table = self._categorize(self.parsed)

        return {
            "saved": len(rows),
            "ignored": len(updates) - len(rows),
            "state": self.state_dict(),
        }

    def insights(self, month: str | None = None) -> dict[str, Any]:
        table = self._require_table()
        months = self._months_list(table)
        if not months:
            raise _ApiError(400, {"error": "No transactions available."})

        period = _parse_period(month) if month else pd.Period(months[0]["key"], freq="M")
        month_key = period.strftime("%Y-%m")

        odd = ins.unusual_spends(table)
        subs = ins.find_subscriptions(table)
        budgets = self.load_budgets()
        bs = ins.budget_status(table, period.to_timestamp(), budgets)

        history, forecast_df, dropped_partial = ins.forecast_next_month(table)
        if forecast_df.empty:
            forecast_payload: dict[str, Any] = {
                "available": False,
                "dropped_partial": bool(dropped_partial),
                "next_month_label": None,
                "categories": [],
                "series": [],
                "breakdown": [],
                "total_predicted": 0.0,
            }
        else:
            next_month = history.index[-1] + pd.DateOffset(months=1)
            ordered_cats = [str(r.category) for r in forecast_df.itertuples()]
            pred_by_cat = {str(r.category): float(r.predicted) for r in forecast_df.itertuples()}
            series = [
                {
                    "month": ts.strftime("%b %Y"),
                    "is_predicted": False,
                    "totals": {cat: float(history.at[ts, cat]) for cat in ordered_cats},
                    "total": float(history.loc[ts].sum()),
                }
                for ts in history.index
            ]
            total_predicted = float(forecast_df["predicted"].sum())
            series.append(
                {
                    "month": next_month.strftime("%b %Y"),
                    "is_predicted": True,
                    "totals": {cat: pred_by_cat.get(cat, 0.0) for cat in ordered_cats},
                    "total": total_predicted,
                }
            )
            forecast_payload = {
                "available": True,
                "dropped_partial": bool(dropped_partial),
                "next_month_label": next_month.strftime("%B %Y"),
                "categories": ordered_cats,
                "series": series,
                "breakdown": [
                    {"category": str(r.category), "predicted": float(r.predicted)}
                    for r in forecast_df.itertuples()
                ],
                "total_predicted": total_predicted,
            }

        cached_reports = {
            lang: rep for (m, lang), rep in self.reports.items() if m == month_key
        }
        cached_audio = {
            lang: {
                "seconds": float(a["seconds"]),
                "filename": a["filename"],
                "audio_url": f"/api/insights/audio/{month_key}/{lang}",
            }
            for (m, lang), a in self.audio.items()
            if m == month_key
        }

        return {
            "month": month_key,
            "months": months,
            "unusual": [
                {
                    "date": r.date.date().isoformat(),
                    "merchant": str(r.merchant),
                    "category": str(r.category),
                    "amount": float(r.amount),
                    "reason": str(r.reason),
                }
                for r in odd.itertuples()
            ],
            "subscriptions": {
                "monthly_total": float(ins.subscription_total(subs)),
                "items": [
                    {
                        "merchant": str(r.merchant),
                        "category": str(r.category),
                        "monthly_amount": float(r.monthly_amount),
                        "payments": int(r.payments),
                        "last_paid": r.last_paid.date().isoformat(),
                        "next_due": r.next_due.date().isoformat(),
                    }
                    for r in subs.itertuples()
                ],
            },
            "budgets": budgets,
            "budget_status": [
                {
                    "category": str(r.category),
                    "budget": float(r.budget),
                    "spent": float(r.spent),
                    "pct": float(r.pct),
                    "status": str(r.status),
                }
                for r in bs.itertuples()
            ],
            "spendable_categories": [c for c in cz.CATEGORIES if c != "Transfers"],
            "forecast": forecast_payload,
            "cached_reports": cached_reports,
            "cached_audio": cached_audio,
        }

    def save_budgets(self, raw_budgets: dict[str, Any]) -> dict[str, Any]:
        cleaned: dict[str, float] = {}
        for key, value in raw_budgets.items():
            num = _parse_finite_float(value, f"budgets.{key}")
            if num < 0:
                raise _ApiError(400, {"error": f"Budget for '{key}' cannot be negative."})
            cleaned[str(key)] = num
        ins.save_budgets(cleaned, path=self.budgets_path)
        return {"budgets": self.load_budgets()}

    def generate_report(self, month: str, language: str = rp.DEFAULT_LANGUAGE, include_goals: bool = True) -> dict[str, Any]:
        table = self._require_table()
        period = _parse_period(month)
        month_key = period.strftime("%Y-%m")
        if language not in rp.LANGUAGES:
            raise _ApiError(400, {"error": f"Unsupported language '{language}'."})

        if not rp.take_call(self.call_counts, "calls_report", rp.REPORT_LIMIT):
            raise _ApiError(429, {"error": rp.REPORT_LIMIT_MESSAGE})

        self.audio.pop((month_key, language), None)
        budgets = self.load_budgets()
        goals_list = self.load_goals() if include_goals else None
        stats = rp.build_report_stats(table, period.to_timestamp(), budgets, goals_list or None)
        try:
            result = rp.generate_report(stats, language)
        except rp.ReportError as exc:
            self.reports.pop((month_key, language), None)
            raise _ApiError(400, {"error": str(exc)})

        payload = {
            "summary": str(result["summary"]),
            "tips": list(result["tips"]),
            "language": str(result["language"]),
        }
        self.reports[(month_key, language)] = payload
        return payload

    def generate_audio(self, month: str, language: str = rp.DEFAULT_LANGUAGE) -> dict[str, Any]:
        self._require_table()
        period = _parse_period(month)
        month_key = period.strftime("%Y-%m")
        if language not in rp.LANGUAGES:
            raise _ApiError(400, {"error": f"Unsupported language '{language}'."})

        report_data = self.reports.get((month_key, language))
        if report_data is None:
            raise _ApiError(400, {"error": "Generate the AI report for this month and language first."})

        cached = self.audio.get((month_key, language))
        if cached is not None:
            return {
                "seconds": float(cached["seconds"]),
                "filename": cached["filename"],
                "audio_url": f"/api/insights/audio/{month_key}/{language}",
            }

        if not rp.take_call(self.call_counts, "calls_speech", tts.SPEECH_LIMIT):
            raise _ApiError(429, {"error": tts.SPEECH_LIMIT_MESSAGE})

        try:
            audio_data = tts.generate_audio(report_data, language)
        except tts.TTSError as exc:
            raise _ApiError(400, {"error": str(exc)})

        filename = tts.audio_filename(period.to_timestamp(), language)
        self.audio[(month_key, language)] = {
            "wav": audio_data["wav"],
            "seconds": float(audio_data["seconds"]),
            "filename": filename,
        }
        return {
            "seconds": float(audio_data["seconds"]),
            "filename": filename,
            "audio_url": f"/api/insights/audio/{month_key}/{language}",
        }

    def get_audio(self, month: str, language: str) -> dict[str, Any]:
        cached = self.audio.get((month, language))
        if cached is None:
            raise _ApiError(404, {"error": "Audio not found."})
        return cached

    def export_html(self, month: str, language: str = rp.DEFAULT_LANGUAGE) -> tuple[str, str]:
        table = self._require_table()
        period = _parse_period(month)
        month_key = period.strftime("%Y-%m")
        budgets = self.load_budgets()
        goals_list = self.load_goals()
        ai_report = self.reports.get((month_key, language))
        try:
            html_content = ex.build_report_html(table, period.to_timestamp(), budgets, goals_list, ai_report)
        except ValueError as exc:
            raise _ApiError(400, {"error": str(exc)})
        return html_content, ex.report_filename(period.to_timestamp())

    def goals_view(self) -> dict[str, Any]:
        goals_list = self.load_goals()
        savings = gl.recent_savings(self.table if self.table is not None else pd.DataFrame())
        months = savings["months"]
        if len(months) > 1:
            period_label = f"{months[0].strftime('%b %Y')} to {months[-1].strftime('%b %Y')}"
        elif len(months) == 1:
            period_label = months[0].strftime("%b %Y")
        else:
            period_label = ""

        evaluations = [gl.evaluate(goal, savings["savings"]) for goal in goals_list]
        total_needed = float(sum(ev["needed"] for ev in evaluations if not ev["date_passed"]))
        combined_warning = None
        if len(goals_list) > 1 and total_needed > max(savings["savings"], 0):
            combined_warning = (
                f"Together your goals need {an.inr(total_needed)}/month, more than your average "
                f"savings of {an.inr(savings['savings'])}."
            )

        out_goals = []
        for goal, ev in zip(goals_list, evaluations):
            if ev["reached"]:
                reach_date_label = "Reached"
            elif ev["reach_date"] is None:
                reach_date_label = "Never at your current rate"
            else:
                reach_date_label = ev["reach_date"].strftime("%b %Y")

            if not ev["date_passed"] and ev["status"] == gl.OFF_TRACK:
                raw_cuts, uncovered = gl.suggest_cuts(ev["gap"], savings["spend_by_category"])
                cuts = [
                    {
                        "category": c["category"],
                        "current": float(c["current"]),
                        "cut": float(c["cut"]),
                        "new_amount": float(c["new"]),
                        "text": gl.cut_text(c),
                    }
                    for c in raw_cuts
                ]
            else:
                cuts, uncovered = [], 0.0

            out_goals.append(
                {
                    "id": str(goal["id"]),
                    "name": str(goal["name"]),
                    "target": float(goal["target"]),
                    "target_date": str(goal["target_date"]),
                    "saved": float(goal["saved"]),
                    "evaluation": {
                        "status": str(ev["status"]),
                        "progress": float(ev["progress"]),
                        "months_left": int(ev["months_left"]),
                        "needed": float(ev["needed"]),
                        "savings": float(ev["savings"]),
                        "remaining": float(ev["remaining"]),
                        "gap": float(ev["gap"]),
                        "reached": bool(ev["reached"]),
                        "date_passed": bool(ev["date_passed"]),
                        "reach_date_label": reach_date_label,
                    },
                    "cuts": cuts,
                    "uncovered": float(uncovered),
                }
            )

        return {
            "recent_savings": {
                "savings": float(savings["savings"]),
                "months": [m.strftime("%Y-%m") for m in months],
                "period_label": period_label,
                "spend_by_category": {str(k): float(v) for k, v in savings["spend_by_category"].items()},
            },
            "total_needed": total_needed,
            "combined_warning": combined_warning,
            "goals": out_goals,
        }

    def create_goal(self, name: Any, target: Any, target_date: Any, saved: Any = 0.0) -> dict[str, Any]:
        if not isinstance(target_date, str):
            raise _ApiError(400, {"error": "Target date must be an ISO date string (YYYY-MM-DD)."})
        try:
            due = dt.date.fromisoformat(target_date.strip())
        except ValueError:
            raise _ApiError(400, {"error": f"Invalid target date '{target_date}'. Expected YYYY-MM-DD."})

        target_num = _parse_finite_float(target, "target")
        saved_num = _parse_finite_float(saved, "saved")
        try:
            new_goal = gl.make_goal(name, target_num, due, saved_num)
        except ValueError as exc:
            raise _ApiError(400, {"error": str(exc)})

        goals_list = self.load_goals()
        gl.save_goals(goals_list + [new_goal], path=self.goals_path)
        return self.goals_view()

    def update_goal_saved(self, goal_id: str, saved: Any) -> dict[str, Any]:
        saved_num = _parse_finite_float(saved, "saved")
        if saved_num < 0:
            raise _ApiError(400, {"error": "The amount already saved cannot be negative."})

        goals_list = self.load_goals()
        if not any(g["id"] == goal_id for g in goals_list):
            raise _ApiError(404, {"error": f"Goal '{goal_id}' not found."})

        updated = [{**g, "saved": saved_num} if g["id"] == goal_id else g for g in goals_list]
        gl.save_goals(updated, path=self.goals_path)
        return self.goals_view()

    def delete_goal(self, goal_id: str) -> dict[str, Any]:
        goals_list = self.load_goals()
        remaining = [g for g in goals_list if g["id"] != goal_id]
        if len(remaining) == len(goals_list):
            raise _ApiError(404, {"error": f"Goal '{goal_id}' not found."})
        gl.save_goals(remaining, path=self.goals_path)
        return self.goals_view()

    def retrain_model(self) -> dict[str, Any]:
        if len(self.load_corrections()) == 0:
            raise _ApiError(400, {"error": "Save at least one correction before retraining."})

        _, before = self._ensure_model()
        new_bundle = cz.train_and_save(
            corrections_path=self.corrections_path,
            model_path=self.model_path,
        )
        after = cz.messy_scores(new_bundle)
        self._bundle = new_bundle
        self._scores = after
        self.retrain_result = {
            "before": {"hybrid": float(before["hybrid"]), "ml_only": float(before["ml_only"])},
            "after": {"hybrid": float(after["hybrid"]), "ml_only": float(after["ml_only"])},
            "clean_accuracy": float(new_bundle["clean_accuracy"]),
            "n_corrections": int(new_bundle["n_corrections"]),
        }
        if self.parsed is not None:
            self.table = self._categorize(self.parsed)
        return self.model_dict()


def create_app(store: WorkspaceStore | None = None, static_dir: str | None = None) -> Starlette:
    ws = store if store is not None else WorkspaceStore()
    dist_dir = static_dir if static_dir is not None else DEFAULT_STATIC_DIR

    async def api_error_handler(_request: Request, exc: _ApiError) -> SafeJSONResponse:
        return SafeJSONResponse(exc.payload, status_code=exc.status_code)

    async def get_state(_request: Request) -> SafeJSONResponse:
        return SafeJSONResponse(await run_in_threadpool(ws.state_dict))

    async def post_sample(_request: Request) -> SafeJSONResponse:
        return SafeJSONResponse(await run_in_threadpool(ws.load_sample))

    async def post_preview_labels(request: Request) -> SafeJSONResponse:
        form = await request.form()
        uploads = [item for item in form.getlist("files") if isinstance(item, UploadFile)]
        if not uploads:
            raise _ApiError(400, {"error": "No files uploaded."})
        items = [(u.filename or "statement.csv", await u.read()) for u in uploads]
        defaults = mg.default_labels(items)
        return SafeJSONResponse(
            {
                "labels": [
                    {"filename": name, "default_label": label}
                    for (name, _), label in zip(items, defaults)
                ]
            }
        )

    async def post_upload(request: Request) -> SafeJSONResponse:
        form = await request.form()
        uploads = [item for item in form.getlist("files") if isinstance(item, UploadFile)]
        raw_files = [(u.filename or "statement.csv", await u.read()) for u in uploads]

        labels = None
        labels_raw = form.get("labels")
        if labels_raw is not None and str(labels_raw).strip():
            try:
                parsed_labels = json.loads(str(labels_raw))
            except ValueError:
                raise _ApiError(400, {"code": "parse_error", "file": None, "message": "Invalid JSON in labels."})
            if not isinstance(parsed_labels, list):
                raise _ApiError(400, {"code": "parse_error", "file": None, "message": "labels must be a JSON array."})
            labels = [str(x) for x in parsed_labels]

        description_columns = None
        desc_raw = form.get("description_columns")
        if desc_raw is not None and str(desc_raw).strip():
            try:
                parsed_desc = json.loads(str(desc_raw))
            except ValueError:
                raise _ApiError(
                    400,
                    {"code": "parse_error", "file": None, "message": "Invalid JSON in description_columns."},
                )
            if not isinstance(parsed_desc, dict):
                raise _ApiError(
                    400,
                    {"code": "parse_error", "file": None, "message": "description_columns must be a JSON object."},
                )
            description_columns = {str(k): str(v) for k, v in parsed_desc.items()}

        state = await run_in_threadpool(ws.upload_statements, raw_files, labels, description_columns)
        return SafeJSONResponse(state)

    async def get_dashboard(request: Request) -> SafeJSONResponse:
        source = request.query_params.get("source") or None
        return SafeJSONResponse(await run_in_threadpool(ws.dashboard, source))

    async def get_transactions(request: Request) -> SafeJSONResponse:
        qp = request.query_params
        cats_raw = qp.get("categories")
        categories = [c.strip() for c in cats_raw.split(",") if c.strip()] if cats_raw else None
        result = await run_in_threadpool(
            ws.transactions,
            source=qp.get("source") or None,
            search=qp.get("search") or "",
            start=_parse_optional_date(qp.get("start")),
            end=_parse_optional_date(qp.get("end")),
            categories=categories,
            min_amount=_parse_optional_float(qp.get("min_amount"), "min_amount"),
            max_amount=_parse_optional_float(qp.get("max_amount"), "max_amount"),
        )
        return SafeJSONResponse(result)

    async def post_corrections(request: Request) -> SafeJSONResponse:
        body = await _read_json(request)
        updates = body.get("updates")
        if not isinstance(updates, list):
            raise _ApiError(400, {"error": "'updates' must be a list."})
        return SafeJSONResponse(await run_in_threadpool(ws.save_corrections, updates))

    async def get_insights(request: Request) -> SafeJSONResponse:
        month = request.query_params.get("month") or None
        return SafeJSONResponse(await run_in_threadpool(ws.insights, month))

    async def put_budgets(request: Request) -> SafeJSONResponse:
        body = await _read_json(request)
        budgets = body.get("budgets")
        if not isinstance(budgets, dict):
            raise _ApiError(400, {"error": "'budgets' must be an object."})
        return SafeJSONResponse(await run_in_threadpool(ws.save_budgets, budgets))

    async def post_report(request: Request) -> SafeJSONResponse:
        body = await _read_json(request)
        month = body.get("month")
        language = str(body.get("language") or rp.DEFAULT_LANGUAGE)
        include_goals = bool(body.get("include_goals", True))
        return SafeJSONResponse(await run_in_threadpool(ws.generate_report, month, language, include_goals))

    async def post_audio(request: Request) -> SafeJSONResponse:
        body = await _read_json(request)
        month = body.get("month")
        language = str(body.get("language") or rp.DEFAULT_LANGUAGE)
        return SafeJSONResponse(await run_in_threadpool(ws.generate_audio, month, language))

    async def get_audio(request: Request) -> Response:
        month = request.path_params["month"]
        language = request.path_params["language"]
        cached = ws.get_audio(month, language)
        return Response(
            content=cached["wav"],
            media_type="audio/wav",
            headers={"Content-Disposition": f'inline; filename="{cached["filename"]}"'},
        )

    async def get_export(request: Request) -> Response:
        month = request.path_params["month"]
        language = request.query_params.get("language") or rp.DEFAULT_LANGUAGE
        html_content, filename = await run_in_threadpool(ws.export_html, month, language)
        return Response(
            content=html_content,
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    async def get_goals(_request: Request) -> SafeJSONResponse:
        return SafeJSONResponse(await run_in_threadpool(ws.goals_view))

    async def post_goal(request: Request) -> SafeJSONResponse:
        body = await _read_json(request)
        result = await run_in_threadpool(
            ws.create_goal,
            body.get("name", ""),
            body.get("target"),
            body.get("target_date"),
            body.get("saved", 0.0),
        )
        return SafeJSONResponse(result)

    async def patch_goal(request: Request) -> SafeJSONResponse:
        goal_id = request.path_params["goal_id"]
        body = await _read_json(request)
        if "saved" not in body:
            raise _ApiError(400, {"error": "'saved' is required."})
        return SafeJSONResponse(await run_in_threadpool(ws.update_goal_saved, goal_id, body["saved"]))

    async def delete_goal(request: Request) -> SafeJSONResponse:
        goal_id = request.path_params["goal_id"]
        return SafeJSONResponse(await run_in_threadpool(ws.delete_goal, goal_id))

    async def post_retrain(_request: Request) -> SafeJSONResponse:
        return SafeJSONResponse(await run_in_threadpool(ws.retrain_model))

    async def get_confusion_matrix(_request: Request) -> Response:
        path = ws.matrix_path
        if not os.path.isabs(path) and not os.path.exists(path):
            candidate = os.path.join(BASE_DIR, path)
            if os.path.exists(candidate):
                path = candidate
        if not os.path.isfile(path):
            raise _ApiError(404, {"error": "Confusion matrix image not found."})
        return FileResponse(path, media_type="image/png")

    async def spa_or_static(request: Request) -> Response:
        rel_path = request.path_params.get("path", "")
        if rel_path == "api" or rel_path.startswith("api/"):
            return SafeJSONResponse({"error": "Not found."}, status_code=404)
        if os.path.isdir(dist_dir):
            root_real = os.path.realpath(dist_dir)
            if rel_path:
                candidate = os.path.realpath(os.path.join(root_real, rel_path))
                if candidate.startswith(root_real + os.sep) and os.path.isfile(candidate):
                    return FileResponse(candidate)
            index_file = os.path.join(root_real, "index.html")
            if os.path.isfile(index_file):
                return FileResponse(index_file)
        return SafeJSONResponse({"error": "Not found."}, status_code=404)

    routes = [
        Route("/api/state", get_state, methods=["GET"]),
        Route("/api/sample", post_sample, methods=["POST"]),
        Route("/api/upload/preview-labels", post_preview_labels, methods=["POST"]),
        Route("/api/upload", post_upload, methods=["POST"]),
        Route("/api/dashboard", get_dashboard, methods=["GET"]),
        Route("/api/transactions", get_transactions, methods=["GET"]),
        Route("/api/corrections", post_corrections, methods=["POST"]),
        Route("/api/insights", get_insights, methods=["GET"]),
        Route("/api/budgets", put_budgets, methods=["PUT"]),
        Route("/api/insights/report", post_report, methods=["POST"]),
        Route("/api/insights/audio", post_audio, methods=["POST"]),
        Route("/api/insights/audio/{month}/{language}", get_audio, methods=["GET"]),
        Route("/api/export/{month}", get_export, methods=["GET"]),
        Route("/api/goals", get_goals, methods=["GET"]),
        Route("/api/goals", post_goal, methods=["POST"]),
        Route("/api/goals/{goal_id}", patch_goal, methods=["PATCH"]),
        Route("/api/goals/{goal_id}", delete_goal, methods=["DELETE"]),
        Route("/api/model/retrain", post_retrain, methods=["POST"]),
        Route("/api/model/confusion-matrix", get_confusion_matrix, methods=["GET"]),
        Route("/{path:path}", spa_or_static, methods=["GET"]),
    ]

    middleware = [
        Middleware(
            CORSMiddleware,
            allow_origins=CORS_ORIGINS,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    ]

    app = Starlette(
        routes=routes,
        middleware=middleware,
        exception_handlers={_ApiError: api_error_handler},
    )
    app.state.store = ws
    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api:app", host="127.0.0.1", port=8000, reload=True)
