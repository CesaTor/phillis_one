"""ReQurv Hive inference and the models approved for ReQurv One."""

from typing import Any

from agent.reasoning_effort import clamp_effort
from providers import register_provider
from providers.base import ProviderProfile

_MODEL_EFFORTS = {
    "requrv-small-3.8": ("low", "medium", "xhigh"),
    "requrv-giano": ("low", "high", "xhigh"),
}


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
    name="requrv-hive",
    aliases=("requrv", "hive"),
    display_name="ReQurv Hive",
    description="ReQurv Hive — OpenAI-compatible inference for your organization",
    signup_url="https://hive.requrv.ai/",
    env_vars=("REQURV_HIVE_API_KEY", "REQURV_HIVE_BASE_URL"),
    base_url="https://hive.requrv.ai/api/v1",
    auth_type="api_key",
    fallback_models=("requrv-small-3.8",),
    model_capabilities={
        model: {"context_window": 262_144, "reasoning_efforts": list(efforts)}
        for model, efforts in _MODEL_EFFORTS.items()
    },
))
