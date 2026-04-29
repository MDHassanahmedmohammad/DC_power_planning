# engine/expansion_advisor.py
"""
Incremental Rack Expansion Calculator.

CapacityExpansionAdvisor answers the practical engineering question:
  "How many more racks can this data center safely support?"

Methods:
  max_racks_before_violation() — incremental addition until first breach
  expansion_headroom_report()  — per-RPP headroom analysis
  suggest_rebalancing()        — identifies rack moves to reduce worst-phase utilization
"""

from typing import Dict, List, Optional
import math
import copy

from models.electrical import (
    ElectricalTopology, ElectricalNode, Rack, UPS, ITLoad,
    PhaseCurrents, Scenario, ElementType, BusAssignment
)
from engine.power_flow import PowerFlowSolver

# NEC 210.19: continuous loads derated to 80% of breaker rating
NEC_CONT_FACTOR = 0.80
SQRT3 = math.sqrt(3)
VOLTAGE_LL = 208  # typical NA distribution


class CapacityExpansionAdvisor:
    """Analyzes capacity for incremental rack expansion."""

    def __init__(self, topology: ElectricalTopology):
        self.topology = topology

    def max_racks_before_violation(
        self,
        rack_kw: float = 15.0,
        target_rpp_id: Optional[str] = None,
        scenario: Optional[Scenario] = None,
    ) -> Dict:
        """
        Add racks one at a time to the most-loaded RPP (or a specific RPP)
        and run PowerFlowSolver after each addition until the first violation.

        Parameters
        ----------
        rack_kw : float
            Power per new rack in kW (default 15 kW — moderate density)
        target_rpp_id : str, optional
            RPP to add racks to. If None, uses the most-loaded RPP.
        scenario : Scenario, optional
            Scenario context (e.g. growth, failed UPS) for each solve.

        Returns
        -------
        dict with: max_racks, first_violation_message, rpp_id, utilization_at_limit
        """
        # Find target RPP — most loaded by utilization
        if target_rpp_id is None:
            target_rpp_id = self._find_most_loaded_rpp()
        if target_rpp_id is None:
            return {'max_racks': 0, 'error': 'No RPP found in topology'}

        max_racks = 0
        first_violation = None

        for i in range(1, 200):  # safety cap
            topo_copy = self.topology.deep_copy()
            rpp = topo_copy.elements.get(target_rpp_id)
            if not rpp:
                break

            # Add i new racks
            for rk in range(i):
                rack_id = f"expansion_rack_{target_rpp_id}_{rk+1:03d}"
                new_rack = Rack(
                    id=rack_id,
                    name=f"Expansion Rack {rk+1:03d}",
                    parent_id=target_rpp_id,
                    voltage_ll=VOLTAGE_LL,
                    breaker_rating_a=60,
                    it_loads=[
                        ITLoad(name=f"IT-Load-{rk+1}-A", kw=rack_kw / 3, phase='A'),
                        ITLoad(name=f"IT-Load-{rk+1}-B", kw=rack_kw / 3, phase='B'),
                        ITLoad(name=f"IT-Load-{rk+1}-C", kw=rack_kw / 3, phase='C'),
                    ]
                )
                topo_copy.elements[rack_id] = new_rack
                rpp.children_ids.append(rack_id)

            solver = PowerFlowSolver(topo_copy)
            result = solver.solve(scenario)

            if result['violations']:
                first_violation = result['violations'][0]['message']
                break
            max_racks = i

        return {
            'max_racks': max_racks,
            'rpp_id': target_rpp_id,
            'rack_kw': rack_kw,
            'first_violation_message': first_violation,
        }

    def expansion_headroom_report(self) -> List[Dict]:
        """
        Per-RPP headroom analysis: current utilization, effective rating,
        headroom in amps, max additional racks under normal and contingency.

        Contingency uses STS transfer multiplier of 1.25×.
        """
        # First solve to populate currents on a working copy
        working_topo = self.topology.deep_copy()
        solver = PowerFlowSolver(working_topo)
        solver.solve()

        report = []
        for elem in working_topo.elements.values():
            if elem.element_type != ElementType.RPP:
                continue

            effective_a = elem.effective_breaker_rating
            max_phase_a = elem.max_phase_current
            headroom_a = max(0.0, effective_a - max_phase_a)

            # Average current per existing rack child
            rack_children = [
                working_topo.elements[cid]
                for cid in elem.children_ids
                if cid in working_topo.elements
                and isinstance(working_topo.elements[cid], Rack)
            ]
            avg_rack_current = (
                max_phase_a / len(rack_children)
                if rack_children else 30.0  # fallback 30A ~= 10kW rack
            )

            max_racks_normal = int(headroom_a / avg_rack_current) if avg_rack_current > 0 else 0
            # Contingency: STS transfer multiplier per IEEE 446 / EPRI TR-107335
            contingency_factor = 1.25
            headroom_contingency = max(0.0, (effective_a / contingency_factor) - max_phase_a)
            max_racks_contingency = int(headroom_contingency / avg_rack_current) if avg_rack_current > 0 else 0

            report.append({
                'rpp_id': elem.id,
                'rpp_name': elem.name,
                'utilization_pct': round(elem.utilization_percent, 1),
                'effective_rating_a': round(effective_a, 1),
                'max_phase_current_a': round(max_phase_a, 1),
                'headroom_a': round(headroom_a, 1),
                'max_racks_normal': max_racks_normal,
                'max_racks_contingency': max_racks_contingency,
                'existing_rack_count': len(rack_children),
            })

        report.sort(key=lambda x: x['utilization_pct'], reverse=True)
        return report

    def suggest_rebalancing(self) -> List[Dict]:
        """
        Identify racks that could be moved between RPPs to reduce the
        worst-phase utilization.

        Strategy: move racks from the most-loaded RPP to the least-loaded RPP.
        """
        report = self.expansion_headroom_report()
        if len(report) < 2:
            return []

        suggestions = []
        most_loaded = report[0]
        least_loaded = report[-1]

        if most_loaded['utilization_pct'] - least_loaded['utilization_pct'] < 10:
            return [{'message': 'Load is reasonably balanced across RPPs. No rebalancing needed.'}]

        # Find rack children of the most-loaded RPP
        most_rpp = self.topology.elements.get(most_loaded['rpp_id'])
        if not most_rpp:
            return []

        for cid in most_rpp.children_ids:
            child = self.topology.elements.get(cid)
            if isinstance(child, Rack):
                rack_kw = sum(load.kw for load in child.it_loads)
                suggestions.append({
                    'action': 'MOVE_RACK',
                    'rack_id': child.id,
                    'rack_name': child.name,
                    'rack_kw': round(rack_kw, 1),
                    'from_rpp': most_loaded['rpp_id'],
                    'from_rpp_utilization': most_loaded['utilization_pct'],
                    'to_rpp': least_loaded['rpp_id'],
                    'to_rpp_utilization': least_loaded['utilization_pct'],
                    'expected_improvement': f"Move {child.name} ({rack_kw:.0f}kW) "
                                          f"from {most_loaded['rpp_id']} ({most_loaded['utilization_pct']:.0f}%) "
                                          f"to {least_loaded['rpp_id']} ({least_loaded['utilization_pct']:.0f}%)",
                })
                if len(suggestions) >= 3:  # top 3 candidates
                    break

        return suggestions

    def _find_most_loaded_rpp(self) -> Optional[str]:
        """Find RPP with highest utilization."""
        best_id = None
        best_util = -1.0
        for elem in self.topology.elements.values():
            if elem.element_type == ElementType.RPP and elem.utilization_percent > best_util:
                best_util = elem.utilization_percent
                best_id = elem.id
        return best_id
