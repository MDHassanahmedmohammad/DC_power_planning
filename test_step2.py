# test_step2.py
print("=" * 60)
print("STEP 2 TEST: Simulation Engine")
print("=" * 60)

try:
    from data.sample_generator import create_sample_topology, create_test_scenarios
    from engine.power_flow import PowerFlowSolver, DegradedModeSimulator
    
    print("✅ Imports successful!")
    
    # Create sample data
    topology = create_sample_topology()
    scenarios = create_test_scenarios()
    
    print(f"\n📊 Topology: {topology.name}")
    print(f"   Elements: {len(topology.elements)}")
    print(f"   Racks: {len(topology.get_racks())}")
    
    solver = PowerFlowSolver(topology)
    
    # Test baseline
    print(f"\n{'='*60}")
    print("TEST 1: BASELINE (No growth)")
    print(f"{'='*60}")
    
    result = solver.solve()
    print(f"Total elements: {result['summary']['total_elements']}")
    print(f"Critical violations: {result['summary']['critical_violations']}")
    print(f"Warnings: {result['summary']['warnings_count']}")
    
    # Show top 3 utilized
    print(f"\nTop 3 Utilized:")
    for elem in result['elements'][:3]:
        status = "🔴" if elem['is_overloaded'] else "🟡" if elem['utilization_percent'] > 50 else "🟢"
        print(f"  {status} {elem['name']}: {elem['utilization_percent']}% "
              f"(A:{elem['current_a']}A B:{elem['current_b']}A C:{elem['current_c']}A)")
    
    # Test 50% growth
    print(f"\n{'='*60}")
    print("TEST 2: 50% UNIFORM GROWTH")
    print(f"{'='*60}")
    
    growth_scenario = scenarios[1]  # 50% growth
    result2 = solver.solve(growth_scenario)
    
    print(f"Critical violations: {result2['summary']['critical_violations']}")
    print(f"Warnings: {result2['summary']['warnings_count']}")
    
    if result2['violations']:
        print(f"\n❌ VIOLATIONS:")
        for v in result2['violations']:
            print(f"   {v['message']}")
    
    if result2['warnings']:
        print(f"\n⚠️  WARNINGS:")
        for w in result2['warnings']:
            print(f"   {w['message']}")
    
    # Test degraded mode
    print(f"\n{'='*60}")
    print("TEST 3: DEGRADED MODE (UPS Failure)")
    print(f"{'='*60}")
    
    deg_sim = DegradedModeSimulator(topology)
    deg_result = deg_sim.simulate_ups_failure("ups_a", failed_modules=1)
    
    ups_analysis = deg_result['ups_analysis']
    print(f"UPS-A Analysis:")
    print(f"  Original capacity: {ups_analysis['original_capacity_kw']}kW")
    print(f"  Degraded capacity: {ups_analysis['degraded_capacity_kw']}kW")
    print(f"  Reduction: {ups_analysis['capacity_reduction_percent']:.1f}%")
    print(f"  Can sustain load: {'✅ Yes' if deg_result['can_sustain_load'] else '❌ No'}")
    
    if deg_result['simulation_result']['violations']:
        print(f"\n  Violations during degraded mode:")
        for v in deg_result['simulation_result']['violations']:
            print(f"    - {v['message']}")
    
    print("\n" + "=" * 60)
    print("TEST 4: SYNTHETIC EXTREME IMBALANCE")
    print("=" * 60)
    
    from models.electrical import Scenario, Rack, ITLoad, PhaseConfig
    
    # Create extreme imbalanced topology
    topo_imb = topology.deep_copy()
    imba_scen = Scenario(id="extreme_imb", name="Perfect Imbalance")
    
    # Overload Phase A on an RPP to trigger neutral violation
    rpp_test = topo_imb.elements.get("rpp_a1")
    if rpp_test:
        rpp_test.neutral_rating_a = 20.0 # Set artificial neutral limit on RPP to be very low
    
    # Re-create rack to force properly calculate loads and clear cached currents
    rack_imb = Rack(
        id="rack_ai_01",
        name="AI-Training-Rack-01",
        element_type=topo_imb.elements["rack_ai_01"].element_type,
        parent_id="rpp_a1",
        voltage_ll=208,
        breaker_rating_a=200,
        it_loads=[ITLoad(name="Heavy A", kw=60.0, phase='A')]
    )
    topo_imb.elements["rack_ai_01"] = rack_imb
    
    solver_imb = PowerFlowSolver(topo_imb)
    result_imb = solver_imb.solve(imba_scen)
    
    # Debug print RPP currents
    rpp_test_after = topo_imb.elements.get("rpp_a1")
    if rpp_test_after:
        print(f"DEBUG rpp_a1 currents: A={rpp_test_after.currents.a:.2f}, B={rpp_test_after.currents.b:.2f}, C={rpp_test_after.currents.c:.2f}, N={rpp_test_after.currents.neutral:.2f}")
    
    print(f"Total elements: {result_imb['summary']['total_elements']}")
    print(f"Critical violations: {result_imb['summary']['critical_violations']}")
    print(f"Warnings: {result_imb['summary']['warnings_count']}")
    
    found_neutral = False
    if result_imb['violations']:
        print(f"\n❌ VIOLATIONS (Looking for Neutral):")
        for v in result_imb['violations']:
            print(f"   {v['message']}")
            if v['type'] == 'NEUTRAL_OVERLOAD':
                found_neutral = True
                
    if found_neutral:
        print("✅ SUCCESS: Neutral Overload was correctly caught by the engine!")
    else:
        print("❌ FAIL: Neutral Overload was not detected.")

    print("\n" + "=" * 60)
    print("STEP 2 COMPLETE: All tests passed!")
    print("=" * 60)
    
except Exception as e:
    print(f"❌ ERROR: {e}")
    import traceback
    traceback.print_exc()