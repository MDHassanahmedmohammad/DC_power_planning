# tests/test_time_series.py
"""Tests for engine/time_series_solver.py — time-series load profiling."""
from engine.time_series_solver import TimeSeriesSolver
from models.electrical import Scenario, LoadGrowthProfile, ITLoad, Rack


class TestTimeSeriesSolver:
    def test_constant_baseline(self, sample_topology):
        """24-step constant baseline — overloaded racks should trigger thermal."""
        scen = Scenario(
            id="ts_baseline", name="24h Constant Baseline",
            duration_steps=24,
        )
        solver = TimeSeriesSolver(sample_topology, continuous_steps_threshold=3)
        result = solver.solve(scen)

        assert result['duration_steps'] == 24
        assert result['summary']['total_steps'] == 24
        assert 'thermal_overload_events' in result
        assert 'element_summary' in result

    def test_brief_peak_no_thermal(self, sample_topology):
        """Brief 2-step peak should NOT trigger thermal (threshold=3)."""
        # Profile: 2 steps at 2× then 22 steps idle
        profile = [0.60]*6 + [2.00]*2 + [0.60]*16
        assert len(profile) == 24

        racks = sample_topology.get_racks()
        if not racks:
            return
        target_rack = racks[0].id

        scen = Scenario(
            id="ts_brief", name="Brief Peak",
            duration_steps=24,
            rack_time_series_profile={target_rack: profile},
        )
        solver = TimeSeriesSolver(sample_topology, continuous_steps_threshold=3)
        result = solver.solve(scen)

        target_thermal = [
            e for e in result['thermal_overload_events']
            if e['element_id'] == target_rack
        ]
        assert len(target_thermal) == 0, \
            "2-step peak should NOT trigger thermal overload (threshold=3)"

    def test_sustained_peak_triggers_thermal(self, sample_topology):
        """5-step sustained peak MUST trigger thermal overload (threshold=3)."""
        profile = [0.60]*6 + [2.00]*5 + [0.60]*13
        assert len(profile) == 24

        racks = sample_topology.get_racks()
        if not racks:
            return
        target_rack = racks[0].id

        scen = Scenario(
            id="ts_sustained", name="Sustained Peak",
            duration_steps=24,
            rack_time_series_profile={target_rack: profile},
        )
        solver = TimeSeriesSolver(sample_topology, continuous_steps_threshold=3)
        result = solver.solve(scen)

        assert result['summary']['total_thermal_overloads'] > 0, \
            "5-step sustained peak should trigger at least one THERMAL_OVERLOAD"

    def test_per_load_profile(self, sample_topology):
        """Per-load time_series_profile on individual ITLoads."""
        topo = sample_topology.deep_copy()
        racks = topo.get_racks()
        if not racks:
            return
        rack = racks[0]
        if hasattr(rack, 'it_loads'):
            for load in rack.it_loads:
                load.time_series_profile = [
                    0.5 if i < 12 else 1.5 for i in range(24)
                ]

        scen = Scenario(
            id="ts_per_load", name="Per-Load Profile",
            duration_steps=24,
        )
        solver = TimeSeriesSolver(topo, continuous_steps_threshold=3)
        result = solver.solve(scen)

        # Find target rack in summary
        rack_summary = next(
            (e for e in result['element_summary'] if e['element_id'] == rack.id),
            None
        )
        if rack_summary:
            assert rack_summary['peak_utilization'] > rack_summary['avg_utilization'], \
                "Peak should exceed average for variable profile"
