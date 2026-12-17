"""ReQurv One's inference route: Hive, and never a Nous credential an imported profile carried in.

A product that ships one provider cannot fall back to anything else: Hive when the organization's
key is present, a typed error naming the Hive setup otherwise. The provider facts come from
``requrv/product.json`` so this module and the renderer cannot drift.
"""

from hermes_cli.auth_constants import AuthError
from agent.distribution_identity import product_manifest

_PROVIDER = product_manifest()["provider"]
HIVE_KEY_ENV = str(_PROVIDER["apiKeyEnv"])
HIVE_PROVIDER = str(_PROVIDER["slug"])
HIVE_ALIASES = tuple(str(alias) for alias in _PROVIDER.get("aliases", ()))
APPROVED_PROVIDERS = (HIVE_PROVIDER,)


def is_approved_provider(slug: str | None) -> bool:
    """True for Hive and its product aliases; false for every other provider slug."""
    return str(slug or "").strip().lower() in {HIVE_PROVIDER, *HIVE_ALIASES}


def resolve_requrv_provider(requested: str, scoped_key_env) -> str:
    """``requrv-hive``, or an ``AuthError`` whose sentence tells the user where to connect it.

    *scoped_key_env* is ``auth._scoped_key_env_reader()``: the caller owns the scope, so this
    module reads no ambient environment of its own.
    """
    if requested == "nous":
        raise AuthError("Nous inference is not available in ReQurv One. Connect Hive instead.",
                        provider=requested, code="invalid_provider")
    if requested not in ("auto", *APPROVED_PROVIDERS):
        raise AuthError(
            f"Provider '{requested}' is not available in ReQurv One: it runs only on ReQurv Hive. "
            "Connect Hive instead.",
            provider=requested,
            code="invalid_provider",
        )
    if scoped_key_env(HIVE_KEY_ENV):
        return HIVE_PROVIDER
    raise AuthError("ReQurv One is not connected. Open Hive and add your organization’s key.",
                    provider=HIVE_PROVIDER, code="no_provider_configured")
