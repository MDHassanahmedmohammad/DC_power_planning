# tests/test_models.py
"""Tests for models/electrical.py — PhaseCurrents, Rack, UPS, Scenario."""
import math
from models.electrical import (
    ElectricalNode, Rack, UPS, ElectricalTopology,
    PhaseCurrents, ITLoad, Scenario, LoadGrowthProfile,
    ElementType, BusAssignment, UPSConfig, PhaseConfig
)


class TestPhaseCurrents:
    def test_create_and_properties(self):
        pc = PhaseCurrents(a=10, b=20, c=30)
        assert pc.max == 30
        assert pc.avg == 20.0

    def test_addition(self):
        pc1 = PhaseCurrents(a=10, b=20, c=30)
        pc2 = PhaseCurrents(a=5, b=5, c=5)
        pc3 = pc1 + pc2
        assert pc3.a == 15
        assert pc3.b == 25
        assert pc3.c == 35

    def test_neutral_balanced(self):
        """Balanced 3-phase load should have low fundamental neutral."""
        pc = PhaseCurrents(a=100, b=100, c=100, thd_percent=0)
        assert pc.fundamental_neutral < 0.01, "Balanced phases → zero fundamental neutral"

    def test_neutral_unbalanced(self):
        """Unbalanced load should produce non-zero fundamental neutral."""
        pc = PhaseCurrents(a=100, b=50, c=0, thd_percent=0)
        assert pc.fundamental_neutral > 0, "Unbalanced phases → non-zero neutral"

    def test_harmonic_neutral_exceeds_fundamental(self):
        """With high THD, harmonic neutral should exceed fundamental neutral."""
        pc = PhaseCurrents(a=100, b=100, c=100, thd_percent=25)
        assert pc.neutral > pc.fundamental_neutral, \
            "Harmonic contribution should increase neutral current"

    def test_k_factor_low_thd(self):
        """Low THD should produce K-factor close to 1."""
        pc = PhaseCurrents(a=10, b=10, c=10, thd_percent=5.0, power_factor=0.95)
        assert 1.0 < pc.k_factor < 1.1, f"K={pc.k_factor} should be ~1.0 at 5% THD"

    def test_k_factor_high_thd(self):
        """High THD should produce elevated K-factor."""
        pc = PhaseCurrents(a=10, b=10, c=10, thd_percent=50.0, power_factor=0.80)
        # K = 1 + (50/100)² × (1/0.80²) = 1 + 0.25 × 1.5625 = 1.3906
        assert pc.k_factor > 1.3, f"K={pc.k_factor} should be elevated at 50% THD"

    def test_neutral_overload_risk(self):
        """High THD on balanced load can make neutral exceed max phase."""
        pc = PhaseCurrents(a=100, b=100, c=100, thd_percent=40, power_factor=0.85)
        # 40% THD × 0.60 × 100A × 3 phases = 72A triplen
        # Fundamental neutral ≈ 0, so total ≈ 72A < 100A → no risk
        # But with higher THD it could exceed
        pc_extreme = PhaseCurrents(a=100, b=100, c=100, thd_percent=100, power_factor=0.80)
        assert pc_extreme.neutral_overload_risk, \
            "At 100% THD, neutral should exceed max phase current"


class TestRack:
    def test_balanced_rack(self):
        rack = Rack(
            id="test_rack", name="Test Rack",
            breaker_rating_a=100,
            it_loads=[
                ITLoad(name="S1", kw=5, phase='A'),
                ITLoad(name="S2", kw=5, phase='B'),
                ITLoad(name="S3", kw=5, phase='C'),
            ]
        )
        rack.distribute_load_to_phases()
        assert rack.currents.a > 0
        assert rack.currents.b > 0
        assert rack.currents.c > 0
        assert rack.phase_imbalance_percent < 1.0, "Balanced load should have ~0% imbalance"

    def test_imbalanced_rack(self):
        rack = Rack(
            id="test_rack_imb", name="Imbalanced Rack",
            breaker_rating_a=100,
            it_loads=[ITLoad(name="Heavy", kw=10, phase='A')]
        )
        rack.distribute_load_to_phases()
        assert rack.currents.a > 0
        assert rack.currents.b == 0
        assert rack.currents.c == 0
        assert rack.currents.neutral > 0, "Single-phase load should produce neutral current"

    def test_pf_curve(self):
        rack = Rack(id="pf_test", name="PF Test", breaker_rating_a=100)
        low_kva = rack.calculate_apparent_power(5.0, 20.0)   # 20% load → PF 0.9
        high_kva = rack.calculate_apparent_power(5.0, 80.0)  # 80% load → PF 0.99
        assert low_kva > high_kva, \
            "Lower PF at light load should produce higher kVA for same kW"


class TestUPS:
    def test_n_plus_1(self):
        ups = UPS(
            id="ups_test", name="UPS Test",
            breaker_rating_a=1600,
            ups_config=UPSConfig.N_PLUS_1,
            module_count=4, module_rating_kw=500
        )
        assert ups.rated_kw == 2000
        assert ups.effective_capacity_kw == 1500  # 3×500 with N+1
        assert ups.get_degraded_capacity_kw(1) == 1000  # 2 effective after 1 failure

    def test_2n(self):
        ups = UPS(
            id="ups_2n", name="UPS 2N",
            breaker_rating_a=1600,
            ups_config=UPSConfig.TWO_N,
            module_count=4, module_rating_kw=500
        )
        assert ups.effective_capacity_kw == 1000  # 2N: rated/2


class TestScenario:
    def test_growth_multiplier(self):
        scenario = Scenario(
            id="growth", name="50% Growth",
            growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=50)
        )
        rack = Rack(
            id="r1", name="R1", breaker_rating_a=100,
            it_loads=[ITLoad(name="S", kw=5, phase='A')]
        )
        mult = scenario.apply_growth_to_rack(rack)
        assert mult == 1.5, "50% growth should give 1.5× multiplier"


class TestNumericalCorrectness:
    """Regression tests validating absolute current values against first-principles formulas."""

    def test_three_phase_current_formula(self):
        """I = S / (√3 × V_LL) should give per-phase current directly (no extra /3)."""
        rack = Rack(
            id="r_3ph", name="3PH Rack",
            voltage_ll=208.0,
            breaker_rating_a=100,
            phase_config=PhaseConfig.THREE_PHASE,
            it_loads=[ITLoad(name="GPU", kw=10.0, phase='3PH')],
        )
        rack.distribute_load_to_phases()
        # Expected: I = S / (√3 × 208)
        # At high load PF ≈ 0.99, kVA ≈ 10/0.99 ≈ 10.101
        kva = rack.calculate_apparent_power(10.0, 80.0)  # use same PF logic
        expected = (kva * 1000) / (math.sqrt(3) * 208.0)
        assert abs(rack.currents.a - expected) < 2.0, (
            f"3PH current should be ~{expected:.1f}A, got {rack.currents.a:.1f}A"
        )

    def test_single_phase_current_formula(self):
        """Single-phase: I = S / V_LN where V_LN = V_LL / √3."""
        rack = Rack(
            id="r_1ph", name="1PH Rack",
            voltage_ll=208.0,
            breaker_rating_a=100,
            it_loads=[ITLoad(name="Server", kw=5.0, phase='A')],
        )
        rack.distribute_load_to_phases()
        v_ln = 208.0 / math.sqrt(3)
        kva = rack.calculate_apparent_power(5.0, 80.0)
        expected = (kva * 1000) / v_ln
        assert abs(rack.currents.a - expected) < 5.0, (
            f"1PH current should be ~{expected:.1f}A, got {rack.currents.a:.1f}A"
        )

    def test_3ph_vs_3x1ph_equivalence(self):
        """A 30 kW 3PH load ≈ 3 × 10 kW single-phase loads (same total power)."""
        rack_3ph = Rack(
            id="eq_3ph", name="3PH",
            voltage_ll=208.0,
            breaker_rating_a=200,
            phase_config=PhaseConfig.THREE_PHASE,
            it_loads=[ITLoad(name="Big", kw=30.0, phase='3PH')],
        )
        rack_1ph = Rack(
            id="eq_1ph", name="3x1PH",
            voltage_ll=208.0,
            breaker_rating_a=200,
            phase_config=PhaseConfig.THREE_PHASE,
            it_loads=[
                ITLoad(name="A", kw=10.0, phase='A'),
                ITLoad(name="B", kw=10.0, phase='B'),
                ITLoad(name="C", kw=10.0, phase='C'),
            ],
        )
        rack_3ph.distribute_load_to_phases()
        rack_1ph.distribute_load_to_phases()
        # Total apparent power drawn from source should be comparable
        total_3ph = rack_3ph.currents.a + rack_3ph.currents.b + rack_3ph.currents.c
        total_1ph = rack_1ph.currents.a + rack_1ph.currents.b + rack_1ph.currents.c
        ratio = total_3ph / total_1ph if total_1ph > 0 else 999
        assert 0.8 < ratio < 1.2, (
            f"3PH vs 3×1PH total current ratio should be ~1.0, got {ratio:.2f}"
        )

    def test_dual_cord_split(self):
        """Dual-corded load should apply split fraction to effective kW."""
        rack = Rack(
            id="r_dual", name="Dual Cord Rack",
            voltage_ll=208.0,
            breaker_rating_a=100,
            it_loads=[
                ITLoad(name="Dual", kw=10.0, phase='A',
                       bus_assignment=BusAssignment.DUAL, dual_cord_split=0.5),
            ],
        )
        rack.distribute_load_to_phases()
        # With split=0.5, effective kW = 5.0
        v_ln = 208.0 / math.sqrt(3)
        kva_full = rack.calculate_apparent_power(10.0, 80.0)
        kva_half = rack.calculate_apparent_power(5.0, 80.0)
        expected_full = (kva_full * 1000) / v_ln
        expected_half = (kva_half * 1000) / v_ln
        # Current should be closer to half than to full
        assert rack.currents.a < expected_full * 0.8, (
            f"Dual-cord current {rack.currents.a:.1f}A should be well below "
            f"full-load {expected_full:.1f}A"
        )

