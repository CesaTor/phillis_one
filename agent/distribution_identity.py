"""Product identity copy for a Hermes distribution (ReQurv One).

A desktop distribution exports ``HERMES_DISTRIBUTION=<id>`` into every child it spawns, the same
variable it is built with. Unset means upstream Hermes, and every function here returns its
upstream argument untouched, so the prompt is byte-identical to upstream's.

The product facts live in ``requrv/product.json``; this module is the only Python reader of them
for prompts/auth, so name and copy never drift from the renderer or the provider plugin.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

_MANIFEST_PATH = Path(__file__).resolve().parents[1] / "requrv" / "product.json"
_UPSTREAM_IDENTITY_OPENING = "You are Hermes Agent, built by Nous Research."


@lru_cache(maxsize=1)
def product_manifest() -> dict[str, Any]:
    """The single product manifest (``requrv/product.json``)."""
    return json.loads(_MANIFEST_PATH.read_text(encoding="utf-8-sig"))


def _distributions() -> dict[str, dict[str, str]]:
    product = product_manifest()
    distribution = str(product.get("distribution") or "").strip().lower()
    if not distribution:
        return {}
    opening = str(product["product"]["identityOpening"])
    blurb = str(product["product"]["helpBlurb"])
    return {
        distribution: {
            "identity_opening": opening,
            "help_skills": blurb
            + "load the `hermes-agent` skill with skill_view(name='hermes-agent') for the actual commands "
            "and proven workflows before configuring or troubleshooting, so you don't guess or invent "
            "workarounds.",
            "help_no_skills": blurb
            + "say what you know about it and say plainly when you don't; don't invent commands, "
            "settings, or workarounds.",
        }
    }


def active_distribution() -> Optional[str]:
    """The distribution id from ``HERMES_DISTRIBUTION`` or the home's ``distribution`` marker.

    The desktop writes the marker into its own home; gateway services pin ``HERMES_HOME`` in their
    unit, so a service restarted outside the desktop still knows which product it belongs to
    without patching launchd/systemd/Windows service templates.
    """
    # health: allow HX002 -- the build-time distribution id, re-exported by the desktop; not a new setting
    value = os.environ.get("HERMES_DISTRIBUTION", "").strip().lower()
    if value in _distributions():
        return value
    home = os.environ.get("HERMES_HOME", "").strip()
    if not home:
        return None
    try:
        marker = (Path(home) / "distribution").read_text(encoding="utf-8").strip().lower()
    except OSError:
        return None
    return marker if marker in _distributions() else None


def agent_identity(upstream: str) -> str:
    """``upstream`` with its opening sentence naming this distribution's product."""
    dist = active_distribution()
    if dist is None:
        return upstream
    return upstream.replace(_UPSTREAM_IDENTITY_OPENING, _distributions()[dist]["identity_opening"], 1)


def help_guidance(upstream: str, *, skills: bool) -> str:
    """The self-help guidance block: ``upstream`` unless a distribution supplies its own copy."""
    dist = active_distribution()
    if dist is None:
        return upstream
    return _distributions()[dist]["help_skills" if skills else "help_no_skills"]
