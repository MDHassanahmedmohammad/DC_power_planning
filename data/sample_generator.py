# data/sample_generator.py
"""
Adapter module — wraps RealisticDCGenerator so all existing test files
continue to work without any import changes.

    from data.sample_generator import create_sample_topology, create_test_scenarios
"""
from typing import List, Dict
from models.electrical import *
from data.realistic_dc_generator import (
    RealisticDCGenerator, TopologyPreset,
)


def _convert_topology(gen_dict: Dict, preset: TopologyPreset) -> ElectricalTopology:
    """
    Convert RealisticDCGenerator.build() output dict into the existing
    ElectricalTopology / Rack / UPS / ElectricalNode model objects.
    """
    elements: Dict[str, ElectricalNode] = {}
    ups_systems: Dict[str, UPS] = {}

    # ── Derive a root utility node ────────────────────────────────
    total_kw = gen_dict["summary"]["total_load_kw"]
    total_ups_kw = gen_dict["summary"]["total_ups_capacity_kw"]

    utility = ElectricalNode(
        id="util_01",
        name="Utility Main",
        element_type=ElementType.UTILITY,
        voltage_ll=480,
        breaker_rating_a=3000,
        constraint_threshold=0.8,
        children_ids=[],
    )
    elements["util_01"] = utility

    # ── UPS units ─────────────────────────────────────────────────
    for ups_dict in gen_dict.get("ups", []):
        uid = ups_dict["id"]
        path = ups_dict["path"]
        cfg_str = ups_dict["ups_config"]
        ups_config = (
            UPSConfig.TWO_N if cfg_str == "2N"
            else UPSConfig.N_PLUS_1 if cfg_str == "N+1"
            else UPSConfig.N
        )
        bus = BusAssignment.BUS_A if path == "A" else BusAssignment.BUS_B

        ups_node = UPS(
            id=uid,
            name=ups_dict["name"],
            parent_id="util_01",
            voltage_ll=480,
            breaker_rating_a=1600,
            ups_config=ups_config,
            module_count=ups_dict["module_count"],
            module_rating_kw=ups_dict["rated_kw"] / ups_dict["module_count"],
            bus_assignment=bus,
        )
        elements[uid] = ups_node
        ups_systems[uid] = ups_node
        utility.children_ids.append(uid)

        # Switchgear for this path
        sw_id = f"sw_{path.lower()}"
        sw = ElectricalNode(
            id=sw_id,
            name=f"Switchgear {path}",
            parent_id=uid,
            element_type=ElementType.SWITCHGEAR,
            voltage_ll=480,
            breaker_rating_a=1200,
            bus_assignment=bus,
            children_ids=[],
        )
        elements[sw_id] = sw
        ups_node.children_ids = [sw_id]

    # ── PDUs ──────────────────────────────────────────────────────
    for pdu_dict in gen_dict.get("pdus", []):
        pdu_id = pdu_dict["id"]
        parent_ups_id = pdu_dict["parent"]
        # Link PDU to switchgear (which is child of UPS)
        ups_elem = elements.get(parent_ups_id)
        sw_id = ups_elem.children_ids[0] if ups_elem and ups_elem.children_ids else parent_ups_id
        bus = ups_elem.bus_assignment if ups_elem else BusAssignment.SINGLE

        pdu = ElectricalNode(
            id=pdu_id,
            name=pdu_dict["name"],
            parent_id=sw_id,
            element_type=ElementType.PDU,
            voltage_ll=480,
            breaker_rating_a=400,
            bus_assignment=bus,
            children_ids=[],
        )
        elements[pdu_id] = pdu
        sw = elements.get(sw_id)
        if sw:
            sw.children_ids.append(pdu_id)

    # ── RPPs ──────────────────────────────────────────────────────
    for rpp_dict in gen_dict.get("rpps", []):
        rpp_id = rpp_dict["id"]
        parent_pdu_id = rpp_dict["parent_pdu"]

        rpp = ElectricalNode(
            id=rpp_id,
            name=rpp_dict["name"],
            parent_id=parent_pdu_id,
            element_type=ElementType.RPP,
            voltage_ll=208,
            breaker_rating_a=rpp_dict.get("breaker_a", 225),
            bus_assignment=elements.get(parent_pdu_id, utility).bus_assignment,
            children_ids=[],
        )
        elements[rpp_id] = rpp
        pdu = elements.get(parent_pdu_id)
        if pdu:
            pdu.children_ids.append(rpp_id)

        # ── Racks in this RPP ─────────────────────────────────
        for rack_dict in rpp_dict.get("racks", []):
            rack_id = rack_dict["id"]
            wl = rack_dict.get("workload", "general_compute")
            kw = rack_dict["kw"]
            pf = rack_dict.get("pf", 0.95)

            # Split kW across phases using the imbalance data
            currents = rack_dict.get("currents", {})
            # Construct IT loads that reproduce the per-phase currents
            it_loads = []
            phases_kw = {}
            total_i = (currents.get("a", 0) + currents.get("b", 0) + currents.get("c", 0))
            if total_i > 0:
                for ph in ['a', 'b', 'c']:
                    frac = currents.get(ph, 0) / total_i
                    phases_kw[ph] = kw * frac
            else:
                for ph in ['a', 'b', 'c']:
                    phases_kw[ph] = kw / 3

            for ph_key, ph_letter in [('a', 'A'), ('b', 'B'), ('c', 'C')]:
                it_loads.append(ITLoad(
                    name=f"{wl}-{ph_letter}",
                    kw=max(0.1, round(phases_kw[ph_key], 2)),
                    phase=ph_letter,
                ))

            rack = Rack(
                id=rack_id,
                name=rack_dict["name"],
                parent_id=rpp_id,
                voltage_ll=208,
                breaker_rating_a=rack_dict.get("breaker_a",
                    rpp_dict.get("breaker_a", 200)),
                it_loads=it_loads,
            )
            elements[rack_id] = rack
            rpp.children_ids.append(rack_id)

    return ElectricalTopology(
        id=f"gen_{preset.value}",
        name=f"Generated DC — {preset.value}",
        root_id="util_01",
        elements=elements,
        ups_systems=ups_systems,
    )


def create_sample_topology() -> ElectricalTopology:
    """
    Drop-in replacement for the original create_sample_topology().
    Uses RealisticDCGenerator with MIXED_MODERN preset for a balanced topology.
    """
    gen = RealisticDCGenerator(seed=42)
    raw = gen.build(preset=TopologyPreset.MIXED_MODERN)
    return _convert_topology(raw, TopologyPreset.MIXED_MODERN)


def create_ai_heavy_topology() -> ElectricalTopology:
    """Generate an AI-heavy topology (60% GPU racks)."""
    gen = RealisticDCGenerator(seed=42)
    raw = gen.build(preset=TopologyPreset.AI_HEAVY)
    return _convert_topology(raw, TopologyPreset.AI_HEAVY)


def create_test_scenarios() -> List[Scenario]:
    """
    Drop-in replacement for original create_test_scenarios().
    Returns canonical scenarios from RealisticDCGenerator.get_scenarios().
    """
    gen = RealisticDCGenerator(seed=42)
    raw_scenarios = gen.get_scenarios()

    scenarios = []
    for s in raw_scenarios:
        growth_pct = s.get("growth_pct", 0)
        mode = s.get("mode", "uniform")

        failed_ups = {}
        disabled = []

        if mode == "path_failure":
            # Disable all UPS on the failed path
            failed_path = s.get("failed_path", "A")
            disabled = [f"ups_{failed_path.lower()}"]

        if mode == "ups_degraded":
            failed_modules = s.get("failed_modules", 1)
            failed_ups = {"ups_a": failed_modules}

        growth_profile = LoadGrowthProfile(
            mode='uniform',
            uniform_growth_percent=float(growth_pct),
        )

        scenarios.append(Scenario(
            id=s["id"],
            name=s["name"],
            growth_profile=growth_profile,
            failed_ups_modules=failed_ups,
            disabled_elements=disabled,
        ))

    return scenarios