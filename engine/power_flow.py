# engine/power_flow.py
from typing import Dict, List, Optional
from models.electrical import (
    ElectricalTopology, ElectricalNode, Rack, UPS, 
    PhaseCurrents, Scenario
)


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
        # Build parent -> children mapping
        parent_to_children: Dict[str, List[str]] = {}
        for elem_id, elem in topology.elements.items():
            if elem.parent_id:
                if elem.parent_id not in parent_to_children:
                    parent_to_children[elem.parent_id] = []
                parent_to_children[elem.parent_id].append(elem_id)
        
        # Get all elements that are parents (have children)
        all_parents = set(parent_to_children.keys())
        
        # Start from elements with no children (leaves) and go up
        # Use a simple iterative approach: repeatedly update parents until no changes
        changed = True
        iterations = 0
        max_iterations = 10  # Safety limit
        
        while changed and iterations < max_iterations:
            changed = False
            iterations += 1
            
            for parent_id in all_parents:
                parent = topology.elements.get(parent_id)
                if not parent or not parent.is_active:
                    continue
                
                # Calculate sum of children's currents
                new_currents = PhaseCurrents()
                for child_id in parent_to_children.get(parent_id, []):
                    child = topology.elements.get(child_id)
                    if child and child.is_active:
                        new_currents = new_currents + child.currents
                
                # Check if changed
                if (new_currents.a != parent.currents.a or 
                    new_currents.b != parent.currents.b or 
                    new_currents.c != parent.currents.c):
                    parent.currents = new_currents
                    changed = True
        
        # Debug: print iteration count
        print(f"      [DEBUG] Propagation completed in {iterations} iterations")
    
    def _check_constraints(self, topology: ElectricalTopology, 
                          scenario: Optional[Scenario]):
        threshold = scenario.overload_threshold if scenario else 100.0  # since constraint_threshold defaults to 1.0 now
        imb_threshold = scenario.imbalance_threshold if scenario else 15.0
        
        for elem in topology.elements.values():
            if not elem.is_active:
                continue
            
            # Use effective breaker rating which factors in the 80% rule and temp derating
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
        
        for elem in topology.elements.values():
            if not elem.is_active:
                continue
                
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
                'is_overloaded': elem.is_overloaded,
                'constraint_threshold': elem.constraint_threshold * 100
            })
        
        elements_data.sort(key=lambda x: x['utilization_percent'], reverse=True)
        
        return {
            'topology_id': topology.id,
            'topology_name': topology.name,
            'elements': elements_data,
            'violations': self.violations,
            'warnings': self.warnings,
            'summary': {
                'total_elements': len(elements_data),
                'critical_violations': len([v for v in self.violations if v['severity'] == 'CRITICAL']),
                'warnings_count': len(self.warnings),
                'worst_utilization': elements_data[0] if elements_data else None,
                'most_imbalanced': max(elements_data, key=lambda x: x['imbalance_percent']) 
                                  if elements_data else None,
                'total_overloaded': len([e for e in elements_data if e['is_overloaded']])
            }
        }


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
    
    def generate_all_degraded_scenarios(self) -> List[Dict]:
        results = []
        for ups_id in self.topology.ups_systems:
            result = self.simulate_ups_failure(ups_id, failed_modules=1)
            results.append(result)
        return results