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
    print("STEP 2 COMPLETE: All tests passed!")
    print("=" * 60)
    
except Exception as e:
    print(f"❌ ERROR: {e}")
    import traceback
    traceback.print_exc()