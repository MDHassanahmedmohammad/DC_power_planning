# data/sample_generator.py
from models.electrical import *


def create_sample_topology() -> ElectricalTopology:
    utility = ElectricalNode(
        id="util_01",
        name="Utility Main",
        element_type=ElementType.UTILITY,
        voltage_ll=480,
        breaker_rating_a=3000,
        constraint_threshold=0.8
    )
    
    ups_a = UPS(
        id="ups_a",
        name="UPS-A (2N Side A)",
        parent_id="util_01",
        voltage_ll=480,
        breaker_rating_a=1600,
        ups_config=UPSConfig.TWO_N,
        module_count=4,
        module_rating_kw=500,
        bus_assignment=BusAssignment.BUS_A
    )
    
    ups_b = UPS(
        id="ups_b",
        name="UPS-B (2N Side B)",
        parent_id="util_01",
        voltage_ll=480,
        breaker_rating_a=1600,
        ups_config=UPSConfig.TWO_N,
        module_count=4,
        module_rating_kw=500,
        bus_assignment=BusAssignment.BUS_B
    )
    
    utility.children_ids = ["ups_a", "ups_b"]
    
    sw_a = ElectricalNode(
        id="sw_a",
        name="Switchgear A",
        parent_id="ups_a",
        element_type=ElementType.SWITCHGEAR,
        voltage_ll=480,
        breaker_rating_a=1200,
        bus_assignment=BusAssignment.BUS_A
    )
    
    sw_b = ElectricalNode(
        id="sw_b",
        name="Switchgear B",
        parent_id="ups_b",
        element_type=ElementType.SWITCHGEAR,
        voltage_ll=480,
        breaker_rating_a=1200,
        bus_assignment=BusAssignment.BUS_B
    )
    
    ups_a.children_ids = ["sw_a"]
    ups_b.children_ids = ["sw_b"]
    
    pdu_a1 = ElectricalNode(
        id="pdu_a1",
        name="PDU-A1",
        parent_id="sw_a",
        element_type=ElementType.PDU,
        voltage_ll=480,
        breaker_rating_a=400,
        bus_assignment=BusAssignment.BUS_A
    )
    
    pdu_a2 = ElectricalNode(
        id="pdu_a2",
        name="PDU-A2",
        parent_id="sw_a",
        element_type=ElementType.PDU,
        voltage_ll=480,
        breaker_rating_a=400,
        bus_assignment=BusAssignment.BUS_A
    )
    
    pdu_b1 = ElectricalNode(
        id="pdu_b1",
        name="PDU-B1",
        parent_id="sw_b",
        element_type=ElementType.PDU,
        voltage_ll=480,
        breaker_rating_a=400,
        bus_assignment=BusAssignment.BUS_B
    )
    
    sw_a.children_ids = ["pdu_a1", "pdu_a2"]
    sw_b.children_ids = ["pdu_b1"]
    
    rpp_a1 = ElectricalNode(
        id="rpp_a1",
        name="RPP-A1",
        parent_id="pdu_a1",
        element_type=ElementType.RPP,
        voltage_ll=208,
        breaker_rating_a=225,
        bus_assignment=BusAssignment.BUS_A
    )
    
    rpp_a2 = ElectricalNode(
        id="rpp_a2",
        name="RPP-A2",
        parent_id="pdu_a2",
        element_type=ElementType.RPP,
        voltage_ll=208,
        breaker_rating_a=225,
        bus_assignment=BusAssignment.BUS_A
    )
    
    rpp_b1 = ElectricalNode(
        id="rpp_b1",
        name="RPP-B1",
        parent_id="pdu_b1",
        element_type=ElementType.RPP,
        voltage_ll=208,
        breaker_rating_a=225,
        bus_assignment=BusAssignment.BUS_B
    )
    
    pdu_a1.children_ids = ["rpp_a1"]
    pdu_a2.children_ids = ["rpp_a2"]
    pdu_b1.children_ids = ["rpp_b1"]
    
    rack_ai1 = Rack(
        id="rack_ai_01",
        name="AI-Training-Rack-01",
        parent_id="rpp_a1",
        voltage_ll=208,
        breaker_rating_a=200,
        it_loads=[
            ITLoad(name="GPU-Server-01", kw=8.0, phase='A'),
            ITLoad(name="GPU-Server-02", kw=8.0, phase='B'),
            ITLoad(name="GPU-Server-03", kw=8.0, phase='C'),
            ITLoad(name="Storage-01", kw=3.0, phase='A'),
            ITLoad(name="Network-01", kw=2.0, phase='B'),
        ]
    )
    
    rack_imbalanced = Rack(
        id="rack_web_01",
        name="Web-Server-Rack-01",
        parent_id="rpp_a2",
        voltage_ll=208,
        breaker_rating_a=100,
        it_loads=[
            ITLoad(name="Web-01", kw=5.0, phase='A'),
            ITLoad(name="Web-02", kw=5.0, phase='A'),
            ITLoad(name="Web-03", kw=2.0, phase='B'),
            ITLoad(name="Web-04", kw=1.0, phase='C'),
        ]
    )
    
    rack_full = Rack(
        id="rack_hpc_01",
        name="HPC-Rack-01",
        parent_id="rpp_b1",
        voltage_ll=208,
        breaker_rating_a=100,
        it_loads=[
            ITLoad(name="Compute-01", kw=12.0, phase='3PH'),
            ITLoad(name="Compute-02", kw=12.0, phase='3PH'),
            ITLoad(name="Storage-HPC", kw=8.0, phase='A'),
        ]
    )
    
    rpp_a1.children_ids = ["rack_ai_01"]
    rpp_a2.children_ids = ["rack_web_01"]
    rpp_b1.children_ids = ["rack_hpc_01"]
    
    elements = {
        "util_01": utility,
        "ups_a": ups_a,
        "ups_b": ups_b,
        "sw_a": sw_a,
        "sw_b": sw_b,
        "pdu_a1": pdu_a1,
        "pdu_a2": pdu_a2,
        "pdu_b1": pdu_b1,
        "rpp_a1": rpp_a1,
        "rpp_a2": rpp_a2,
        "rpp_b1": rpp_b1,
        "rack_ai_01": rack_ai1,
        "rack_web_01": rack_imbalanced,
        "rack_hpc_01": rack_full
    }
    
    ups_systems = {"ups_a": ups_a, "ups_b": ups_b}
    
    return ElectricalTopology(
        id="sample_dc_001",
        name="Sample AI Data Center (2N)",
        root_id="util_01",
        elements=elements,
        ups_systems=ups_systems
    )


def create_test_scenarios() -> List[Scenario]:
    baseline = Scenario(
        id="baseline",
        name="Current State",
        description="Existing load conditions",
        growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=0)
    )
    
    growth_uniform = Scenario(
        id="growth_50pct",
        name="50% Uniform Growth",
        description="All racks grow by 50%",
        growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=50)
    )
    
    growth_ai = Scenario(
        id="growth_ai_expansion",
        name="AI Cluster Expansion",
        description="AI racks to 50kW, others unchanged",
        growth_profile=LoadGrowthProfile(
            mode='per_rack',
            per_rack_target_kw={
                "rack_ai_01": 50.0,
                "rack_hpc_01": 40.0
            }
        )
    )
    
    ups_failure = Scenario(
        id="ups_a_failure",
        name="UPS-A Module Failure",
        description="Loss of one module in UPS-A",
        failed_ups_modules={"ups_a": 1}
    )
    
    return [baseline, growth_uniform, growth_ai, ups_failure]