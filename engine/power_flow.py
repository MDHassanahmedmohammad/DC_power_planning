# engine/power_flow.py
"""
PowerFlowSolver       — steady-state 3-phase load-flow with constraint checks
VoltageDropAnalyzer   — cascading UPS→PDU→RPP→Rack voltage drop per NEC Table 9
DegradedModeSimulator — UPS failure + STS transfer transient simulation
"""
from typing import Dict, List, Optional
import math
from models.electrical import (
    ElectricalTopology, ElectricalNode, Rack, UPS,
    PhaseCurrents, Scenario, ElementType, BusAssignment
)

SQRT3 = math.sqrt(3)


# ═══════════════════════════════════════════════════════════════════════
# VOLTAGE DROP ANALYZER
# ═══════════════════════════════════════════════════════════════════════

class VoltageDropAnalyzer:
    """
    Walks the full distribution path: UPS output → PDU → RPP → Rack inlet
    and accumulates voltage drop % at each segment.

    Uses NEC Table 9 cable impedance values (75°C Cu in conduit).
    Flags when cumulative drop exceeds 5% (conservative GPU server limit
    per SEMI F47 / ITIC curve guidelines).

    VD% = (2 × I × R × L × PF) / V_nominal × 100   [single-phase equiv.]
    """

    # NEC Table 9: resistance in mΩ/ft at 75°C, copper, in conduit
    CABLE_TABLE: Dict[str, Dict] = {
        "14 AWG": {"mohm_per_ft": 3.14,  "ampacity": 15,  "mm2": 2.08},
        "12 AWG": {"mohm_per_ft": 1.98,  "ampacity": 20,  "mm2": 3.31},
        "10 AWG": {"mohm_per_ft": 1.24,  "ampacity": 30,  "mm2": 5.26},
        "8 AWG":  {"mohm_per_ft": 0.778, "ampacity": 50,  "mm2": 8.37},
        "6 AWG":  {"mohm_per_ft": 0.491, "ampacity": 65,  "mm2": 13.3},
        "4 AWG":  {"mohm_per_ft": 0.308, "ampacity": 85,  "mm2": 21.1},
        "2 AWG":  {"mohm_per_ft": 0.194, "ampacity": 115, "mm2": 33.6},
        "1/0":    {"mohm_per_ft": 0.122, "ampacity": 150, "mm2": 53.5},
        "2/0":    {"mohm_per_ft": 0.0967, "ampacity": 175, "mm2": 67.4},
        "3/0":    {"mohm_per_ft": 0.0766, "ampacity": 200, "mm2": 85.0},
        "4/0":    {"mohm_per_ft": 0.0608, "ampacity": 230, "mm2": 107.2},
        "350MCM": {"mohm_per_ft": 0.037,  "ampacity": 310, "mm2": 177.3},
        "500MCM": {"mohm_per_ft": 0.0261, "ampacity": 380, "mm2": 253.4},
    }

    # Conservative limit for GPU / AI servers (SEMI F47 / ITIC)
    VD_LIMIT_PCT = 5.0
    # Default cable run lengths in feet (typical data center)
    DEFAULT_FEEDER_FT = 80.0    # UPS → PDU / PDU → RPP
    DEFAULT_BRANCH_FT = 25.0    # RPP → Rack

    def __init__(self, topology: ElectricalTopology):
        self.topology = topology

    def analyze(self) -> Dict:
        """
        Walk every rack's path back to its UPS and accumulate voltage drop.

        Returns:
            {
                'paths': [
                    {
                        'rack_id': str,
                        'rack_name': str,
                        'segments': [{'name': str, 'vd_pct': float}, ...],
                        'cumulative_vd_pct': float,
                        'rack_inlet_voltage': float,
                        'exceeds_limit': bool,
                    }, ...
                ],
                'worst_vd_pct': float,
                'total_exceeding': int,
                'limit_pct': float,
            }
        """
        paths = []
        for elem in self.topology.elements.values():
            if not isinstance(elem, Rack) or not elem.is_active:
                continue
            path = self._trace_path(elem)
            paths.append(path)

        paths.sort(key=lambda p: p['cumulative_vd_pct'], reverse=True)

        return {
            'paths': paths,
            'worst_vd_pct': round(paths[0]['cumulative_vd_pct'], 3) if paths else 0.0,
            'total_exceeding': sum(1 for p in paths if p['exceeds_limit']),
            'limit_pct': self.VD_LIMIT_PCT,
        }

    def _trace_path(self, rack: Rack) -> Dict:
        """Build segment list from rack up to UPS and compute VD%."""
        segments = []
        cumulative = 0.0

        # Segment 1: RPP → Rack (branch circuit)
        rpp = self.topology.elements.get(rack.parent_id or "")
        if rpp:
            vd = self._calc_segment_vd(
                current_a=rack.max_phase_current,
                cable_mm2=self._guess_cable_mm2(rack.max_phase_current),
                run_length_ft=self.DEFAULT_BRANCH_FT,
                pf=0.95,
                voltage_ln=rack.voltage_ll / SQRT3,
            )
            segments.append({'name': f'RPP→{rack.name}', 'vd_pct': round(vd, 3)})
            cumulative += vd

        # Segment 2: PDU → RPP (feeder)
        pdu = self.topology.elements.get(rpp.parent_id or "") if rpp else None
        if pdu and rpp:
            vd = self._calc_segment_vd(
                current_a=rpp.max_phase_current,
                cable_mm2=self._guess_cable_mm2(rpp.max_phase_current),
                run_length_ft=self.DEFAULT_FEEDER_FT,
                pf=0.95,
                voltage_ln=rpp.voltage_ll / SQRT3 if rpp.voltage_ll < 400 else rpp.voltage_ll / SQRT3,
            )
            segments.append({'name': f'PDU→{rpp.name}', 'vd_pct': round(vd, 3)})
            cumulative += vd

        # Segment 3: UPS/SW → PDU (feeder)
        parent_of_pdu = self.topology.elements.get(pdu.parent_id or "") if pdu else None
        if parent_of_pdu and pdu:
            vd = self._calc_segment_vd(
                current_a=pdu.max_phase_current,
                cable_mm2=self._guess_cable_mm2(pdu.max_phase_current),
                run_length_ft=self.DEFAULT_FEEDER_FT,
                pf=0.95,
                voltage_ln=pdu.voltage_ll / SQRT3,
            )
            segments.append({'name': f'{parent_of_pdu.name}→{pdu.name}', 'vd_pct': round(vd, 3)})
            cumulative += vd

        rack_inlet = (rack.voltage_ll / SQRT3) * (1 - cumulative / 100)

        return {
            'rack_id': rack.id,
            'rack_name': rack.name,
            'segments': segments,
            'cumulative_vd_pct': round(cumulative, 3),
            'rack_inlet_voltage': round(rack_inlet, 2),
            'exceeds_limit': cumulative > self.VD_LIMIT_PCT,
        }

    def _calc_segment_vd(
        self,
        current_a: float,
        cable_mm2: float,
        run_length_ft: float,
        pf: float = 0.95,
        voltage_ln: float = 120.0,
        three_phase: bool = False,
    ) -> float:
        """
        VD% = (factor × I × R_per_ft × L × PF) / V_nominal × 100
        factor = 1 for 3-phase (return via other phases), 2 for single-phase (round-trip)
        R_per_ft from NEC Table 9 (mΩ/ft → Ω/ft)
        """
        spec = self._find_cable_by_mm2(cable_mm2)
        r_ohms_per_ft = spec['mohm_per_ft'] / 1000
        factor = 1 if three_phase else 2
        vd_volts = factor * current_a * r_ohms_per_ft * run_length_ft * pf
        return (vd_volts / voltage_ln) * 100 if voltage_ln > 0 else 0

    def _find_cable_by_mm2(self, mm2: float) -> Dict:
        """Find closest cable spec by mm² cross-section."""
        closest = None
        for spec in self.CABLE_TABLE.values():
            if closest is None or abs(spec['mm2'] - mm2) < abs(closest['mm2'] - mm2):
                closest = spec
        return closest or list(self.CABLE_TABLE.values())[-1]

    def _guess_cable_mm2(self, current_a: float) -> float:
        """Select smallest NEC-compliant cable for a given load current."""
        needed = current_a / 0.80  # NEC continuous derate
        for spec in self.CABLE_TABLE.values():
            if spec['ampacity'] >= needed:
                return spec['mm2']
        return 253.4  # 500MCM fallback


# ═══════════════════════════════════════════════════════════════════════
# POWER FLOW SOLVER
# ═══════════════════════════════════════════════════════════════════════

class PowerFlowSolver:
    def __init__(self, topology: ElectricalTopology):
        self.topology = topology
        self.violations: List[Dict] = []
        self.warnings: List[Dict] = []

    def solve(self, scenario: Optional[Scenario] = None) -> Dict:
        self.violations = []
        self.warnings = []

        working_topology = self._apply_scenario(scenario) if scenario else self.topology

        self._calculate_rack_currents(working_topology, scenario)
        self._propagate_upward(working_topology)
        self._check_constraints(working_topology, scenario)

        return self._compile_results(working_topology)

    def _apply_scenario(self, scenario: Scenario) -> ElectricalTopology:
        new_topology = self.topology.deep_copy()

        for ups_id, failed_count in scenario.failed_ups_modules.items():
            ups = new_topology.ups_systems.get(ups_id)
            if ups:
                degraded_kw = ups.get_degraded_capacity_kw(failed_count)
                ups.is_active = degraded_kw > 0

        for elem_id in scenario.disabled_elements:
            elem = new_topology.elements.get(elem_id)
            if elem:
                elem.is_active = False

        return new_topology

    def _calculate_rack_currents(self, topology: ElectricalTopology,
                                  scenario: Optional[Scenario]):
        for elem in topology.elements.values():
            if isinstance(elem, Rack) and elem.is_active:
                if scenario:
                    growth_mult = scenario.apply_growth_to_rack(elem)
                    for load in elem.it_loads:
                        load.kw *= growth_mult

                elem.distribute_load_to_phases()

    def _propagate_upward(self, topology: ElectricalTopology):
        """Propagate currents from leaves to root - BOTTOM UP"""
        parent_to_children: Dict[str, List[str]] = {}
        for elem_id, elem in topology.elements.items():
            if elem.parent_id:
                if elem.parent_id not in parent_to_children:
                    parent_to_children[elem.parent_id] = []
                parent_to_children[elem.parent_id].append(elem_id)

        all_parents = set(parent_to_children.keys())

        changed = True
        iterations = 0
        max_iterations = 10

        while changed and iterations < max_iterations:
            changed = False
            iterations += 1

            for parent_id in all_parents:
                parent = topology.elements.get(parent_id)
                if not parent or not parent.is_active:
                    continue

                new_currents = PhaseCurrents()
                for child_id in parent_to_children.get(parent_id, []):
                    child = topology.elements.get(child_id)
                    if child and child.is_active:
                        # Scale current by voltage ratio for conservation of power
                        # I_parent = I_child × (V_child / V_parent)
                        v_ratio = child.voltage_ll / parent.voltage_ll if parent.voltage_ll > 0 else 1.0
                        scaled = PhaseCurrents(
                            a=child.currents.a * v_ratio,
                            b=child.currents.b * v_ratio,
                            c=child.currents.c * v_ratio,
                            thd_percent=child.currents.thd_percent,
                            power_factor=child.currents.power_factor,
                        )
                        new_currents = new_currents + scaled

                if (new_currents.a != parent.currents.a or
                    new_currents.b != parent.currents.b or
                    new_currents.c != parent.currents.c):
                    parent.currents = new_currents
                    changed = True

    def _check_constraints(self, topology: ElectricalTopology,
                          scenario: Optional[Scenario]):
        threshold = scenario.overload_threshold if scenario else 100.0
        imb_threshold = scenario.imbalance_threshold if scenario else 15.0

        for elem in topology.elements.values():
            if not elem.is_active:
                continue

            effective_rating = elem.effective_breaker_rating

            if elem.utilization_percent > threshold:
                self.violations.append({
                    'element_id': elem.id,
                    'element_name': elem.name,
                    'element_type': elem.element_type.value,
                    'type': 'OVERLOAD',
                    'severity': 'CRITICAL',
                    'value': round(elem.utilization_percent, 2),
                    'threshold': threshold,
                    'current_a': round(elem.currents.a, 2),
                    'current_b': round(elem.currents.b, 2),
                    'current_c': round(elem.currents.c, 2),
                    'current_n': round(elem.currents.neutral, 2),
                    'breaker_rating': elem.breaker_rating_a,
                    'effective_rating': round(effective_rating, 2),
                    'message': f"{elem.name} overloaded: {elem.utilization_percent:.1f}% "
                              f"(limit: {threshold:.0f}%, effective rating: {effective_rating:.1f}A)"
                })

            if elem.neutral_rating_a is not None and elem.currents.neutral > elem.neutral_rating_a:
                self.violations.append({
                    'element_id': elem.id,
                    'element_name': elem.name,
                    'element_type': elem.element_type.value,
                    'type': 'NEUTRAL_OVERLOAD',
                    'severity': 'CRITICAL',
                    'value': round(elem.currents.neutral, 2),
                    'threshold': elem.neutral_rating_a,
                    'current_a': round(elem.currents.a, 2),
                    'current_b': round(elem.currents.b, 2),
                    'current_c': round(elem.currents.c, 2),
                    'current_n': round(elem.currents.neutral, 2),
                    'message': f"{elem.name} neutral overloaded: {elem.currents.neutral:.1f}A "
                              f"(limit: {elem.neutral_rating_a:.1f}A)"
                })

            if (elem.phase_config.value.startswith('3PH') and
                elem.max_phase_current > 10):

                imb = elem.phase_imbalance_percent
                if imb > imb_threshold:
                    self.warnings.append({
                        'element_id': elem.id,
                        'element_name': elem.name,
                        'element_type': elem.element_type.value,
                        'type': 'PHASE_IMBALANCE',
                        'severity': 'WARNING',
                        'value': round(imb, 2),
                        'threshold': imb_threshold,
                        'current_a': round(elem.currents.a, 2),
                        'current_b': round(elem.currents.b, 2),
                        'current_c': round(elem.currents.c, 2),
                        'current_n': round(elem.currents.neutral, 2),
                        'message': f"{elem.name} phase imbalance: {imb:.1f}% "
                                  f"(threshold: {imb_threshold:.0f}%, Neutral: {elem.currents.neutral:.1f}A)"
                    })

            if isinstance(elem, UPS):
                load_kw = self._calculate_ups_load_kw(elem, topology)
                if load_kw > elem.effective_capacity_kw:
                    self.violations.append({
                        'element_id': elem.id,
                        'element_name': elem.name,
                        'type': 'UPS_OVERLOAD',
                        'severity': 'CRITICAL',
                        'value': round(load_kw, 2),
                        'threshold': round(elem.effective_capacity_kw, 2),
                        'message': f"UPS {elem.name} overloaded: {load_kw:.1f}kW "
                                  f"(capacity: {elem.effective_capacity_kw:.1f}kW)"
                    })

    def _calculate_ups_load_kw(self, ups: UPS, topology: ElectricalTopology) -> float:
        downstream_kw = 0.0

        def sum_downstream(elem_id: str):
            nonlocal downstream_kw
            elem = topology.elements.get(elem_id)
            if not elem:
                return

            if isinstance(elem, Rack):
                downstream_kw += sum(load.kw for load in elem.it_loads)

            for child in topology.get_children(elem_id):
                sum_downstream(child.id)

        sum_downstream(ups.id)
        return downstream_kw

    def _compile_results(self, topology: ElectricalTopology) -> Dict:
        elements_data = []

        # Redundancy classification
        from engine.redundancy_classifier import RedundancyClassifier
        rc = RedundancyClassifier(topology)
        redundancy = rc.classify_all()
        redundancy_map = {c['component_id']: c for c in redundancy['components']}

        for elem in topology.elements.values():
            if not elem.is_active:
                continue

            rd = redundancy_map.get(elem.id, {})

            elements_data.append({
                'id': elem.id,
                'name': elem.name,
                'type': elem.element_type.value,
                'bus': elem.bus_assignment.value,
                'voltage_ll': elem.voltage_ll,
                'current_a': round(elem.currents.a, 2),
                'current_b': round(elem.currents.b, 2),
                'current_c': round(elem.currents.c, 2),
                'current_n': round(elem.currents.neutral, 2),
                'max_current': round(elem.max_phase_current, 2),
                'breaker_rating': elem.breaker_rating_a,
                'effective_rating': round(elem.effective_breaker_rating, 2),
                'neutral_rating': elem.neutral_rating_a,
                'utilization_percent': round(elem.utilization_percent, 2),
                'imbalance_percent': round(elem.phase_imbalance_percent, 2),
                'headroom_kw': round(elem.available_headroom_kw, 2),
                'is_overloaded': elem.id in {v['element_id'] for v in self.violations},
                'constraint_threshold': elem.constraint_threshold * 100,
                # Harmonic data (Improvement 3)
                'thd_percent': elem.currents.thd_percent,
                'k_factor': round(elem.currents.k_factor, 2),
                'neutral_overload_risk': elem.currents.neutral_overload_risk,
                # Redundancy data (Improvement 6)
                'redundancy_status': rd.get('status', 'UNKNOWN'),
                'tier_equivalent': rd.get('tier_equivalent', 1),
            })

        elements_data.sort(key=lambda x: x['utilization_percent'], reverse=True)

        # Voltage drop analysis (Improvement 2)
        vda = VoltageDropAnalyzer(topology)
        voltage_drop = vda.analyze()

        return {
            'topology_id': topology.id,
            'topology_name': topology.name,
            'elements': elements_data,
            'violations': self.violations,
            'warnings': self.warnings,
            'voltage_drop': voltage_drop,
            'redundancy': {
                'facility_tier': redundancy['facility_tier'],
                'facility_status': redundancy['facility_status'],
            },
            'summary': {
                'total_elements': len(elements_data),
                'critical_violations': len([v for v in self.violations if v['severity'] == 'CRITICAL']),
                'warnings_count': len(self.warnings),
                'worst_utilization': elements_data[0] if elements_data else None,
                'most_imbalanced': max(elements_data, key=lambda x: x['imbalance_percent'])
                                  if elements_data else None,
                'total_overloaded': len([e for e in elements_data if e['is_overloaded']]),
                'facility_tier': redundancy['facility_tier'],
            }
        }


# ═══════════════════════════════════════════════════════════════════════
# DEGRADED MODE SIMULATOR + STS TRANSFER
# ═══════════════════════════════════════════════════════════════════════

class DegradedModeSimulator:
    def __init__(self, topology: ElectricalTopology):
        self.topology = topology
        self.base_solver = PowerFlowSolver(topology)

    def simulate_ups_failure(self, ups_id: str, failed_modules: int = 1) -> Dict:
        ups = self.topology.ups_systems.get(ups_id)
        if not ups:
            return {'error': f'UPS {ups_id} not found'}

        scenario = Scenario(
            id=f"deg_{ups_id}_{failed_modules}",
            name=f"UPS {ups_id} - {failed_modules} module failure",
            failed_ups_modules={ups_id: failed_modules}
        )

        result = self.base_solver.solve(scenario)

        original_cap = ups.effective_capacity_kw
        degraded_cap = ups.get_degraded_capacity_kw(failed_modules)

        return {
            'scenario': scenario.dict(),
            'ups_analysis': {
                'ups_id': ups_id,
                'original_capacity_kw': original_cap,
                'degraded_capacity_kw': degraded_cap,
                'capacity_reduction_percent': ((original_cap - degraded_cap) / original_cap * 100)
                                           if original_cap > 0 else 0
            },
            'simulation_result': result,
            'can_sustain_load': len(result['violations']) == 0
        }

    def simulate_sts_transfer(
        self,
        failed_path: str = 'A',
        inrush_multiplier: float = 1.20,
        recharge_adder_pct: float = 0.05,
    ) -> Dict:
        """
        Simulate STS (Static Transfer Switch) transfer event.

        When one power path fails, all load transfers to the receiving bus.
        Models:
          1. Peak transient: I_receiving = I_steady × inrush_multiplier
             Ref: IEEE 446, EPRI TR-107335 — typical STS inrush 15–25%
          2. UPS recharge: P_total = P_load + (UPS_rated × recharge_adder_pct)
             Battery recharge after transfer adds ~5% rated kW to total loading

        Parameters
        ----------
        failed_path : str
            'A' or 'B' — which bus path failed
        inrush_multiplier : float
            Multiplier on receiving bus current during transient (default 1.20)
        recharge_adder_pct : float
            Fraction of UPS rated kW added for battery recharge (default 0.05)

        Returns
        -------
        dict with 'transient_result', 'steady_state_result', 'transient_violations'
        """
        # Identify failed and receiving UPS
        failed_ups_ids = [
            uid for uid, ups in self.topology.ups_systems.items()
            if ups.bus_assignment.value == failed_path
        ]
        receiving_ups_ids = [
            uid for uid, ups in self.topology.ups_systems.items()
            if ups.bus_assignment.value != failed_path
        ]

        if not failed_ups_ids:
            return {'error': f'No UPS found on path {failed_path}'}

        # --- Steady-state post-transfer ---
        # Disable failed UPS path entirely
        disabled = []
        for uid in failed_ups_ids:
            disabled.append(uid)

        steady_scenario = Scenario(
            id=f"sts_steady_{failed_path}",
            name=f"STS Transfer — {failed_path} fails — Steady State",
            disabled_elements=disabled,
        )
        steady_result = self.base_solver.solve(steady_scenario)

        # --- Peak transient ---
        # Apply inrush multiplier to all currents on receiving bus
        transient_topo = self.topology.deep_copy()

        # Disable failed path
        for uid in failed_ups_ids:
            ups = transient_topo.ups_systems.get(uid)
            if ups:
                ups.is_active = False
            elem = transient_topo.elements.get(uid)
            if elem:
                elem.is_active = False

        # Run normal solve first to get base currents
        transient_solver = PowerFlowSolver(transient_topo)
        transient_solver.solve()

        # Apply inrush multiplier to all active elements' currents
        for elem in transient_topo.elements.values():
            if elem.is_active:
                elem.currents = PhaseCurrents(
                    a=elem.currents.a * inrush_multiplier,
                    b=elem.currents.b * inrush_multiplier,
                    c=elem.currents.c * inrush_multiplier,
                    thd_percent=elem.currents.thd_percent,
                    power_factor=elem.currents.power_factor,
                )

        # Add recharge loading to receiving UPS
        recharge_notes = []
        for uid in receiving_ups_ids:
            ups = transient_topo.ups_systems.get(uid)
            ups_elem = transient_topo.elements.get(uid)
            if ups:
                recharge_kw = ups.rated_kw * recharge_adder_pct
                recharge_notes.append({
                    'ups_id': uid,
                    'recharge_kw': round(recharge_kw, 1),
                })
                # Actually apply recharge current to UPS element
                if ups_elem and ups_elem.is_active:
                    recharge_current = (recharge_kw * 1000) / (SQRT3 * ups_elem.voltage_ll) if ups_elem.voltage_ll > 0 else 0
                    ups_elem.currents = PhaseCurrents(
                        a=ups_elem.currents.a + recharge_current,
                        b=ups_elem.currents.b + recharge_current,
                        c=ups_elem.currents.c + recharge_current,
                        thd_percent=ups_elem.currents.thd_percent,
                        power_factor=ups_elem.currents.power_factor,
                    )

        # Re-check constraints with transient currents
        transient_solver2 = PowerFlowSolver(transient_topo)
        transient_solver2.violations = []
        transient_solver2.warnings = []
        transient_solver2._check_constraints(transient_topo, None)
        transient_result = transient_solver2._compile_results(transient_topo)

        # Find components that violate ONLY during transient
        steady_violation_ids = {v['element_id'] for v in steady_result.get('violations', [])}
        transient_only_violations = [
            v for v in transient_result.get('violations', [])
            if v['element_id'] not in steady_violation_ids
        ]

        return {
            'failed_path': failed_path,
            'inrush_multiplier': inrush_multiplier,
            'recharge_adder_pct': recharge_adder_pct,
            'transient_result': transient_result,
            'steady_state_result': steady_result,
            'transient_only_violations': transient_only_violations,
            'recharge_loading': recharge_notes,
            'can_sustain_steady': len(steady_result.get('violations', [])) == 0,
            'can_sustain_transient': len(transient_result.get('violations', [])) == 0,
        }

    def generate_all_degraded_scenarios(self) -> List[Dict]:
        results = []
        for ups_id in self.topology.ups_systems:
            result = self.simulate_ups_failure(ups_id, failed_modules=1)
            results.append(result)
        return results