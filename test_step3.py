# test_step3.py — Time-Series Load Profiling
print("=" * 60)
print("STEP 3 TEST: Time-Series Load Profiling")
print("=" * 60)

try:
    from data.sample_generator import create_sample_topology
    from engine.time_series_solver import TimeSeriesSolver
    from models.electrical import (
        Scenario, LoadGrowthProfile, ITLoad, Rack, ElementType
    )

    print("✅ Imports successful!")

    topology = create_sample_topology()

    # ----------------------------------------------------------------
    # TEST 1: 24-hour constant baseline — NO overloads expected
    # ----------------------------------------------------------------
    print(f"\n{'='*60}")
    print("TEST 1: 24-step constant baseline (no growth)")
    print(f"{'='*60}")

    baseline_scen = Scenario(
        id="ts_baseline",
        name="24-Hour Constant Baseline",
        duration_steps=24,
    )

    ts_solver = TimeSeriesSolver(topology, continuous_steps_threshold=3)
    result = ts_solver.solve(baseline_scen)

    print(f"Steps simulated: {result['duration_steps']}")
    print(f"Thermal overload events: {result['summary']['total_thermal_overloads']}")
    print(f"Elements ever overloaded: {result['summary']['elements_ever_overloaded']}")

    # The sample topology has HPC-Rack-01 (112%) and Web-Server-Rack-01 (106%)
    # already above their 80% effective limits. At constant baseline, both
    # will trigger THERMAL_OVERLOAD after 3+ consecutive steps.
    assert result["summary"]["total_thermal_overloads"] >= 2, \
        "Expected at least 2 thermal overloads (HPC and Web racks) on constant baseline"
    
    # AI-Training-Rack-01 should NOT be in the thermal overloads (it's at ~58%)
    ai_thermal = [e for e in result["thermal_overload_events"]
                  if e["element_id"] == "rack_ai_01"]
    assert len(ai_thermal) == 0, "AI Rack should not be thermally overloaded at baseline"
    print(f"✅ TEST 1 PASSED: {result['summary']['total_thermal_overloads']} thermal overload(s) "
          f"detected on already-overloaded racks (HPC & Web), AI rack safe")

    # ----------------------------------------------------------------
    # TEST 2: Cyclic LLM training load — transient peak should NOT trigger
    # Only 2 consecutive steps above threshold → below threshold of 3
    # ----------------------------------------------------------------
    print(f"\n{'='*60}")
    print("TEST 2: Cyclic LLM training — transient peak (2 steps, safe)")
    print(f"{'='*60}")

    # Profile: hrs 0-5 idle(60%), hrs 6-7 peak(200%), hrs 8-23 idle(60%)
    # Peak only lasts 2 steps — should NOT trigger THERMAL_OVERLOAD (threshold=3)
    gpu_profile_safe = (
        [0.60] * 6 +   # idle
        [2.00] * 2 +   # brief peak
        [0.60] * 16    # idle
    )

    assert len(gpu_profile_safe) == 24

    cyclic_scen_safe = Scenario(
        id="ts_cyclic_safe",
        name="LLM Training — Brief Peak (safe)",
        duration_steps=24,
        rack_time_series_profile={"rack_ai_01": gpu_profile_safe},
    )

    result2 = ts_solver.solve(cyclic_scen_safe)

    worst = result2["summary"]["worst_element"]
    print(f"Worst element: {worst['element_id']}, peak util: {worst['peak_utilization']:.1f}%, "
          f"steps overloaded: {worst['steps_overloaded']}")

    # The brief peak lasts only 2 steps → AI rack should NOT be thermally flagged
    ai_thermal_safe = [e for e in result2["thermal_overload_events"]
                       if e["element_id"] == "rack_ai_01"]
    assert len(ai_thermal_safe) == 0, \
        "AI Rack should NOT be thermal-overloaded — peak lasted only 2 steps"
    print("✅ TEST 2 PASSED: 2-step transient on AI rack correctly NOT flagged as thermal overload")

    # ----------------------------------------------------------------
    # TEST 3: Sustained LLM training — 5 consecutive hours at 200 %
    # Must trigger THERMAL_OVERLOAD (5 steps > threshold=3)
    # ----------------------------------------------------------------
    print(f"\n{'='*60}")
    print("TEST 3: Sustained LLM training — 5-hour peak (must trigger THERMAL_OVERLOAD)")
    print(f"{'='*60}")

    gpu_profile_hot = (
        [0.60] * 6 +   # idle
        [2.00] * 5 +   # sustained 5-hour peak
        [0.60] * 13    # idle
    )

    assert len(gpu_profile_hot) == 24

    cyclic_scen_hot = Scenario(
        id="ts_cyclic_hot",
        name="LLM Training — Sustained Peak (overload)",
        duration_steps=24,
        rack_time_series_profile={"rack_ai_01": gpu_profile_hot},
    )

    result3 = ts_solver.solve(cyclic_scen_hot)

    print(f"Thermal overload events: {result3['summary']['total_thermal_overloads']}")
    for evt in result3["thermal_overload_events"]:
        print(f"  🔴 {evt['message']}")

    assert result3["summary"]["total_thermal_overloads"] > 0, \
        "Expected THERMAL_OVERLOAD — peak lasted 5 steps (> threshold=3)"
    print("✅ TEST 3 PASSED: 5-step sustained peak correctly flagged as THERMAL_OVERLOAD")

    # ----------------------------------------------------------------
    # TEST 4: Per-load time_series_profile on individual ITLoad objects
    # ----------------------------------------------------------------
    print(f"\n{'='*60}")
    print("TEST 4: Per-load time_series_profile on individual ITLoads")
    print(f"{'='*60}")

    topo2 = create_sample_topology()
    rack = topo2.elements["rack_ai_01"]
    if hasattr(rack, "it_loads"):
        # Assign per-load profiles
        for load in rack.it_loads:
            load.time_series_profile = [0.5 if i < 12 else 1.5 for i in range(24)]

    per_load_scen = Scenario(
        id="ts_per_load",
        name="Per-Load Profile Test",
        duration_steps=24,
    )

    ts_solver2 = TimeSeriesSolver(topo2, continuous_steps_threshold=3)
    result4 = ts_solver2.solve(per_load_scen)

    # Find AI-Training-Rack-01 in summary
    ai_rack_summary = next(
        (e for e in result4["element_summary"] if e["element_id"] == "rack_ai_01"), None
    )
    if ai_rack_summary:
        print(f"AI Rack — avg util: {ai_rack_summary['avg_utilization']:.1f}%, "
              f"peak util: {ai_rack_summary['peak_utilization']:.1f}%")
        assert ai_rack_summary["peak_utilization"] > ai_rack_summary["avg_utilization"], \
            "Peak should be greater than average for a variable profile"
    print("✅ TEST 4 PASSED: Per-load time_series_profile applied correctly")

    # ----------------------------------------------------------------
    # Summary
    # ----------------------------------------------------------------
    print("\n" + "=" * 60)
    print("STEP 3 COMPLETE: All time-series tests passed!")
    print("=" * 60)

except Exception as e:
    print(f"❌ ERROR: {e}")
    import traceback
    traceback.print_exc()
