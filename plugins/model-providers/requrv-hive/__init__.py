"""ReQurv Hive inference and the models approved for ReQurv One.

The provider facts (slug, base URL, env vars, approved models, efforts) live in
``requrv/product.json`` so the backend, renderer and seed never drift.
"""

import json
from pathlib import Path
from typing import Any

from agent.reasoning_effort import clamp_effort
from providers import register_provider
from providers.base import ProviderProfile


def _product_provider() -> dict[str, Any]:
    manifest = Path(__file__).resolve().parents[3] / "requrv" / "product.json"
    return json.loads(manifest.read_text(encoding="utf-8-sig"))["provider"]


_PROVIDER = _product_provider()
_MODEL_EFFORTS = {
    str(model): tuple(str(level) for level in efforts)
    for model, efforts in _PROVIDER["models"].items()
}
_CONTEXT_WINDOW = int(_PROVIDER.get("contextWindow", 262_144))


class _ReQurvHiveProfile(ProviderProfile):
    def fetch_models(
        self, *, api_key: str | None = None, base_url: str | None = None, timeout: float = 8.0
    ) -> list[str] | None:
        models = super().fetch_models(api_key=api_key, base_url=base_url, timeout=timeout)
        # The organization must have enabled the model, and ReQurv must have approved it for chat.
        return None if models is None else [model for model in models if model in _MODEL_EFFORTS]

    def build_api_kwargs_extras(
        self, *, reasoning_config: dict | None = None, model: str | None = None, **context: Any
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        if not isinstance(reasoning_config, dict) or reasoning_config.get("enabled") is False:
            return {}, {}
        effort = str(reasoning_config.get("effort") or "").strip().lower()
        supported = _MODEL_EFFORTS.get((model or "").strip(), ())
        if not supported or effort in {"", "none", "off"}:
            return {}, {}
        clamped = clamp_effort(effort, supported)
        return {}, {"reasoning_effort": clamped} if clamped in supported else {}


register_provider(_ReQurvHiveProfile(
    name=str(_PROVIDER["slug"]),
    aliases=tuple(str(alias) for alias in _PROVIDER.get("aliases", ())),
    display_name=str(_PROVIDER["displayName"]),
    description=str(_PROVIDER["description"]),
    signup_url=str(_PROVIDER["signupUrl"]),
    env_vars=(str(_PROVIDER["apiKeyEnv"]), str(_PROVIDER["baseUrlEnv"])),
    base_url=str(_PROVIDER["baseUrl"]),
    auth_type="api_key",
    fallback_models=(str(_PROVIDER["defaultModel"]),),
    model_capabilities={
        model: {"context_window": _CONTEXT_WINDOW, "reasoning_efforts": list(efforts)}
        for model, efforts in _MODEL_EFFORTS.items()
    },
))
