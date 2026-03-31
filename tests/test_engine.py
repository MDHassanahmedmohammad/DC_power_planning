# tests/test_engine.py
"""Tests for engine/ — PowerFlowSolver, DegradedModeSimulator, VoltageDropAnalyzer,
CapacityExpansionAdvisor, RedundancyClassifier, STS Transfer."""
from engine.power_flow import PowerFlowSolver, DegradedModeSimulator, VoltageDropAnalyzer
from engine.expansion_advisor import CapacityExpansionAdvisor
from engine.redundancy_classifier import RedundancyClassifier
from models.electrical import Scenario, Rack, ITLoad, LoadGrowthProfile


class TestPowerFlowSolver:
    def test_baseline_solve(self, sample_topology):
        solver = PowerFlowSolver(sample_topology)
        result = solver.solve()
        assert 'elements' in result
        assert 'violations' in result
        assert 'warnings' in result
        assert 'voltage_drop' in result, "solve() should include voltage_drop key"
        assert 'redundancy' in result, "solve() should include redundancy key"
        assert result['summary']['total_elements'] > 0

    def test_growth_scenario(self, sample_topology, scenarios):
        solver = PowerFlowSolver(sample_topology)
        # Find a growth scenario
        growth = next((s for s in scenarios if s.growth_profile.uniform_growth_percent > 0), None)
        if growth:
            result = solver.solve(growth)
            assert result['summary']['total_elements'] > 0

    def test_harmonic_data_in_output(self, sample_topology):
        solver = PowerFlowSolver(sample_topology)
        result = solver.solve()
        for elem in result['elements']:
            assert 'thd_percent' in elem, "Each element should have THD data"
            assert 'k_factor' in elem, "Each element should have K-factor"
            assert 'neutral_overload_risk' in elem

    def test_redundancy_in_output(self, sample_topology):
        solver = PowerFlowSolver(sample_topology)
        result = solver.solve()
        for elem in result['elements']:
            assert 'redundancy_status' in elem
            assert 'tier_equivalent' in elem
            assert elem['tier_equivalent'] in (1, 2, 3, 4)
        assert 'facility_tier' in result['redundancy']


class TestVoltageDropAnalyzer:
    def test_voltage_drop_analysis(self, sample_topology):
        # Run solver first to populate currents
        solver = PowerFlowSolver(sample_topology)
        solver.solve()

        vda = VoltageDropAnalyzer(sample_topology)
        result = vda.analyze()
        assert 'paths' in result
        assert 'worst_vd_pct' in result
        assert 'limit_pct' in result
        assert result['limit_pct'] == 5.0, "Limit should be 5% per SEMI F47"

        if result['paths']:
            path = result['paths'][0]
            assert 'rack_id' in path
            assert 'cumulative_vd_pct' in path
            assert 'rack_inlet_voltage' in path
            assert path['cumulative_vd_pct'] >= 0


class TestDegradedModeSimulator:
    def test_ups_failure(self, sample_topology):
        sim = DegradedModeSimulator(sample_topology)
        # Find first UPS
        ups_id = next(iter(sample_topology.ups_systems), None)
        if ups_id:
            result = sim.simulate_ups_failure(ups_id, failed_modules=1)
            assert 'ups_analysis' in result
            assert result['ups_analysis']['degraded_capacity_kw'] < \
                   result['ups_analysis']['original_capacity_kw']

    def test_sts_transfer(self, sample_topology):
        sim = DegradedModeSimulator(sample_topology)
        result = sim.simulate_sts_transfer(failed_path='A', inrush_multiplier=1.20)
        assert 'transient_result' in result
        assert 'steady_state_result' in result
        assert 'can_sustain_steady' in result
        assert 'can_sustain_transient' in result
        assert 'transient_only_violations' in result

    def test_all_degraded(self, sample_topology):
        sim = DegradedModeSimulator(sample_topology)
        results = sim.generate_all_degraded_scenarios()
        assert len(results) > 0, "Should generate at least one degraded scenario"


class TestCapacityExpansionAdvisor:
    def test_headroom_report(self, sample_topology):
        # Must solve first to populate currents
        solver = PowerFlowSolver(sample_topology)
        solver.solve()

        advisor = CapacityExpansionAdvisor(sample_topology)
        report = advisor.expansion_headroom_report()
        assert len(report) > 0, "Should find at least one RPP"
        for rpp in report:
            assert 'rpp_id' in rpp
            assert 'utilization_pct' in rpp
            assert 'max_racks_normal' in rpp
            assert 'max_racks_contingency' in rpp
            assert rpp['max_racks_contingency'] <= rpp['max_racks_normal'], \
                "Contingency max should be ≤ normal max"

    def test_suggest_rebalancing(self, sample_topology):
        solver = PowerFlowSolver(sample_topology)
        solver.solve()

        advisor = CapacityExpansionAdvisor(sample_topology)
        suggestions = advisor.suggest_rebalancing()
        assert isinstance(suggestions, list)


class TestRedundancyClassifier:
    def test_classify_all(self, sample_topology):
        solver = PowerFlowSolver(sample_topology)
        solver.solve()

        rc = RedundancyClassifier(sample_topology)
        result = rc.classify_all()
        assert 'components' in result
        assert 'facility_tier' in result
        assert result['facility_tier'] in (1, 2, 3, 4)
        for comp in result['components']:
            assert comp['status'] in (
                'FULLY_REDUNDANT', 'DEGRADED',
                'SINGLE_POINT_OF_FAILURE', 'OVERLOADED'
            )

    def test_neutral_violation(self, sample_topology):
        """Synthetic extreme imbalance should trigger neutral overload."""
        topo = sample_topology.deep_copy()
        # Find an RPP and set a low neutral limit
        rpps = [e for e in topo.elements.values()
                if e.element_type.value == 'rpp']
        if rpps:
            rpp = rpps[0]
            rpp.neutral_rating_a = 5.0  # very low limit

            # Find a rack child and give it extreme single-phase load
            if rpp.children_ids:
                rack_id = rpp.children_ids[0]
                rack = topo.elements.get(rack_id)
                if isinstance(rack, Rack):
                    rack.it_loads = [ITLoad(name="Heavy", kw=60.0, phase='A')]

            solver = PowerFlowSolver(topo)
            result = solver.solve()
            neutral_violations = [
                v for v in result['violations']
                if v['type'] == 'NEUTRAL_OVERLOAD'
            ]
            assert len(neutral_violations) > 0, \
                "Should detect neutral overload with extreme imbalance + low limit"
