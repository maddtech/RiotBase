from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ModuleDefinition:
    key: str
    name: str
    description: str
    planned_version: str
    available: bool = False


# Ordered catalog of optional band modules (one-way dependency: modules may reference core, never vice versa)
MODULE_CATALOG: tuple[ModuleDefinition, ...] = (
    ModuleDefinition(
        key="ledger",
        name="Band Fund & Reimbursements",
        description="Track shared band income, expenses, member contributions, expense submissions, and reimbursements with integer-cent precision.",
        planned_version="v1.2.0",
        available=True,
    ),
    ModuleDefinition(
        key="rolodex",
        name="DIY Rolodex & Scene Networking",
        description="Private directory of promoters, talent buyers, sound engineers, photographers, press, and sister bands with regional bill-building and booking outreach tracking.",
        planned_version="v1.3.0",
        available=True,
    ),
    ModuleDefinition(
        key="merch",
        name="Merch Inventory & Show Sales",
        description="Manage shirts, vinyl, patches, and variant stock counts with mobile show-night sales tallying.",
        planned_version="v1.4.0",
        available=False,
    ),
    ModuleDefinition(
        key="tour",
        name="Short Tour Planner & Day Sheets",
        description="Group multi-day gig runs with drive-time notes, lodging info, and printable mobile day sheets.",
        planned_version="v1.5.0",
        available=False,
    ),
)

MODULE_BY_KEY: dict[str, ModuleDefinition] = {m.key: m for m in MODULE_CATALOG}
KNOWN_MODULE_KEYS: frozenset[str] = frozenset(MODULE_BY_KEY.keys())


def normalize_enabled_modules(raw: Any) -> dict[str, bool]:
    """
    Normalize persisted Band.enabled_modules JSON into a complete {module_key: bool} map
    containing all known optional module keys (defaulting missing/unknown entries to False).
    """
    normalized: dict[str, bool] = {m.key: False for m in MODULE_CATALOG}
    if isinstance(raw, dict):
        for key, val in raw.items():
            if key in normalized:
                normalized[key] = bool(val)
    elif isinstance(raw, list):
        for key in raw:
            if isinstance(key, str) and key in normalized:
                normalized[key] = True
    return normalized


def is_module_enabled(band: Any, module_key: str) -> bool:
    """Return True only when module_key is known and enabled on the given Band."""
    if module_key not in KNOWN_MODULE_KEYS:
        return False
    enabled_map = normalize_enabled_modules(getattr(band, "enabled_modules", None))
    return bool(enabled_map.get(module_key, False))
