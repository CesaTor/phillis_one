"""``second-brain`` subcommand parser (``reagent second-brain`` in the product CLI)."""

from __future__ import annotations


def build_second_brain_parser(subparsers) -> None:
    """Attach the ``second-brain`` subcommand to ``subparsers``."""
    parser = subparsers.add_parser(
        "second-brain",
        help="Configure the organization folder on this PC",
        description="Inspect, set and validate the machine-scope Second Brain root — the "
        "synced Drive/Nextcloud folder that holds Biblioteca-Agenti/, the areas and the "
        "operators. The path differs per PC, so it is stored in <install root>/second-brain.yaml "
        "and projected as SECOND_BRAIN_ROOT.",
    )
    from hermes_cli.second_brain import register_cli

    register_cli(parser)
