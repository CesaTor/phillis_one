"""ReQurv One's inference route: Hive, and never a Nous credential an imported profile carried in.

A product that ships one provider cannot fall back to anything else, so this answers ``nous`` and
``auto`` for it: Hive when the organization's key is present, a typed error naming the Hive setup
otherwise. Kept out of ``auth.py`` so upstream's resolver gains one call site, not another function.
"""

from hermes_cli.auth_constants import AuthError

HIVE_KEY_ENV = "REQURV_HIVE_API_KEY"

# ReQurv One runs on Hive only: no other provider is a valid target in this distribution.
APPROVED_PROVIDERS = ("requrv-hive",)


def is_approved_provider(slug: str | None) -> bool:
    """True for Hive and its product aliases; false for every other provider slug."""
    return str(slug or "").strip().lower() in ("requrv-hive", "requrv", "hive")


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
        return "requrv-hive"
    raise AuthError("ReQurv One is not connected. Open Hive and add your organization’s key.",
                    provider="requrv-hive", code="no_provider_configured")
