# test_step1.py
print("=" * 60)
print("STEP 1 TEST: Importing models")
print("=" * 60)

try:
    from models.electrical import (
        ElectricalNode, Rack, UPS, ElectricalTopology,
        PhaseCurrents, ITLoad, Scenario, LoadGrowthProfile,
        ElementType, BusAssignment, UPSConfig
    )
    print("✅ All imports successful!")
    
    # Test PhaseCurrents
    pc = PhaseCurrents(a=10, b=20, c=30)
    print(f"✅ PhaseCurrents created: max={pc.max}, avg={pc.avg}")
    
    # Test addition
    pc2 = PhaseCurrents(a=5, b=5, c=5)
    pc3 = pc + pc2
    print(f"✅ PhaseCurrents addition: {pc3.a}, {pc3.b}, {pc3.c}")
    
    # Test Rack
    rack = Rack(
        id="test_rack_01",
        name="Test Rack",
        breaker_rating_a=100,
        it_loads=[
            ITLoad(name="Server1", kw=5, phase='A'),
            ITLoad(name="Server2", kw=5, phase='B'),
            ITLoad(name="Server3", kw=5, phase='C'),
        ]
    )
    rack.distribute_load_to_phases()
    print(f"✅ Rack created with currents: A={rack.currents.a:.2f}A, B={rack.currents.b:.2f}A, C={rack.currents.c:.2f}A")
    print(f"   Utilization: {rack.utilization_percent:.1f}%")
    print(f"   Imbalance: {rack.phase_imbalance_percent:.1f}%")
    
    # Test UPS
    ups = UPS(
        id="ups_a",
        name="UPS-A",
        breaker_rating_a=1600,
        ups_config=UPSConfig.N_PLUS_1,
        module_count=4,
        module_rating_kw=500
    )
    print(f"✅ UPS created: rated={ups.rated_kw}kW, effective={ups.effective_capacity_kw}kW")
    print(f"   Degraded (1 module failed): {ups.get_degraded_capacity_kw(1)}kW")
    
    # Test Scenario
    scenario = Scenario(
        id="test_scenario",
        name="50% Growth",
        growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=50)
    )
    growth_mult = scenario.apply_growth_to_rack(rack)
    print(f"✅ Scenario created: growth multiplier = {growth_mult}")
    
    print("\n" + "=" * 60)
    print("STEP 1 COMPLETE: All tests passed!")
    print("=" * 60)
    
except Exception as e:
    print(f"❌ ERROR: {e}")
    import traceback
    traceback.print_exc()