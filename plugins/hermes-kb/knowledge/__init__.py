"""ReQurv One KB: release discovery, profile alignment, and operator history."""

import os


def in_requrv_one() -> bool:
    # The Desktop build exports the same identity to its local gateway.
    return (
        os.environ.get("HERMES_DISTRIBUTION") == "reagent"
    )  # health: allow HX002 -- product identity
