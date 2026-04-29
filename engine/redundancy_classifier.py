# engine/redundancy_classifier.py
"""
Redundancy Tier Classification per Uptime Institute Tiers I–IV.

Tier mapping (Uptime Institute):
  Tier 1 = No redundancy (basic infrastructure)
  Tier 2 = Redundant path exists but no spare modules (N config)
  Tier 3 = Concurrently maintainable (N+1)
  Tier 4 = Fault tolerant (2N / 2(N+1))

Classification labels:
  FULLY_REDUNDANT  — meets or exceeds N+1 with headroom
  DEGRADED         — redundant path exists but >80% utilization (no failover margin)
  SINGLE_POINT_OF_FAILURE — no redundant path or N-only configuration
  OVERLOADED       — exceeds effective breaker rating
"""

from typing import Dict, List
from models.electrical import (
    ElectricalTopology, ElectricalNode, UPS, UPSConfig, ElementType
)

# NEC 210.19: continuous loads derated to 80% of breaker rating
NEC_CONT_FACTOR = 0.80


class RedundancyClassifier:
    """Evaluates every component in a topology for redundancy status."""

    def __init__(self, topology: ElectricalTopology):
        self.topology = topology

    def classify_all(self) -> Dict:
        """
        Classify every component and return per-component results + facility summary.

        Returns:
            {
                'components': [
                    {
                        'component_id': str,
                        'component_name': str,
                        'status': str,
                        'tier_equivalent': int,
                        'utilization_pct': float,
                        'note': str,
                    }, ...
                ],
                'facility_tier': int,
                'facility_status': str,
            }
        """
        results: List[Dict] = []
        n_ups = len(self.topology.ups_systems)

        for elem in self.topology.elements.values():
            if not elem.is_active:
                continue
            result = self._classify_component(elem, n_ups)
            results.append(result)

        min_tier = min((r['tier_equivalent'] for r in results), default=1)
        status_map = {
            1: "SINGLE_POINT_OF_FAILURE",
            2: "DEGRADED",
            3: "FULLY_REDUNDANT",
            4: "FULLY_REDUNDANT",
        }

        return {
            'components': results,
            'facility_tier': min_tier,
            'facility_status': status_map.get(min_tier, "UNKNOWN"),
        }

    def _classify_component(self, elem: ElectricalNode, n_ups: int) -> Dict:
        """Classify a single component."""
        effective_rating = elem.effective_breaker_rating
        util = elem.utilization_percent

        # Determine redundancy properties
        has_redundant_path = n_ups >= 2
        n_redundant_modules = 0

        if isinstance(elem, UPS):
            if elem.ups_config == UPSConfig.TWO_N:
                n_redundant_modules = elem.module_count  # full mirror
            elif elem.ups_config == UPSConfig.N_PLUS_1:
                n_redundant_modules = 1
            # N config = 0 spare modules

        # Classification logic
        if util > 100:
            status = "OVERLOADED"
            tier = 1
            note = f"Component overloaded at {util:.1f}%. Immediate action required."
        elif not has_redundant_path:
            status = "SINGLE_POINT_OF_FAILURE"
            tier = 1
            note = "No redundant power path. Single failure = loss of load."
        elif isinstance(elem, UPS) and elem.ups_config == UPSConfig.N:
            status = "SINGLE_POINT_OF_FAILURE"
            tier = 2
            note = "Redundant path exists but UPS in N config (no spare modules)."
        elif util > 80:
            # NEC 80% continuous rule — no headroom for failover
            status = "DEGRADED"
            tier = 2
            note = (
                f"Loaded at {util:.1f}% — exceeds NEC 80% continuous limit. "
                f"No headroom for failover."
            )
        elif isinstance(elem, UPS) and elem.ups_config == UPSConfig.TWO_N:
            status = "FULLY_REDUNDANT"
            tier = 4
            note = f"2N redundancy. Utilization {util:.1f}%."
        elif isinstance(elem, UPS) and elem.ups_config == UPSConfig.N_PLUS_1:
            status = "FULLY_REDUNDANT"
            tier = 3
            note = f"N+1 redundancy. Utilization {util:.1f}%."
        elif has_redundant_path:
            # Non-UPS component — only truly redundant if on DUAL bus
            from models.electrical import BusAssignment
            if elem.bus_assignment == BusAssignment.DUAL:
                status = "FULLY_REDUNDANT"
                tier = 3
                note = f"Dual power path available. Utilization {util:.1f}%."
            else:
                status = "SINGLE_POINT_OF_FAILURE"
                tier = 1
                note = f"Single bus assignment ({elem.bus_assignment.value}). No redundant path for this component."
        else:
            status = "DEGRADED"
            tier = 2
            note = f"Utilization {util:.1f}%."

        return {
            'component_id': elem.id,
            'component_name': elem.name,
            'component_type': elem.element_type.value,
            'status': status,
            'tier_equivalent': tier,
            'utilization_pct': round(util, 1),
            'note': note,
        }
