"""
realistic_dc_generator.py
==========================
Drop-in replacement / upgrade for data/sample_generator.py

Improvements over original:
  1. Statistically accurate workload profiles per server class
  2. Realistic multi-zone topology (colocation, hyperscale, edge)
  3. Load-dependent PF curve grounded in real GPU/server specs
  4. Harmonic / THD-aware neutral current estimation
  5. Phase assignment strategies (sequential, round-robin, balanced)
  6. Time-of-day and weekly seasonality for each workload class
  7. Incremental rack expansion helper
  8. STS transfer transient multiplier model
  9. Feeder impedance → cascading voltage drop
 10. Redundancy tier labelling (Uptime Institute I–IV)

Usage
-----
    from realistic_dc_generator import RealisticDCGenerator, TopologyPreset

    gen  = RealisticDCGenerator(seed=42)
    topo = gen.build(preset=TopologyPreset.AI_HEAVY)
    scenarios = gen.get_scenarios()

All classes are designed to be compatible with the existing
models/electrical.py data-model (Rack, ITLoad, UPS, etc.).
"""

from __future__ import annotations

import math
import random
import enum
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Tuple


# ---------------------------------------------------------------------------
# ── 1. CONSTANTS — grounded in real-world measurements & ASHRAE TC9.9 ──
# ---------------------------------------------------------------------------

VOLTAGE_LL   = 208          # V  line-to-line (typical NA PDU output)
VOLTAGE_LN   = 120          # V  line-to-neutral
FREQ         = 60           # Hz
SQRT3        = math.sqrt(3)

# NEC 210.19 / 215.2: continuous loads derated to 80 % of breaker rating
NEC_CONT_FACTOR = 0.80

# Uptime Institute tier definitions (minimum redundancy at each level)
TIER_REDUNDANCY = {1: "N",   2: "N",   3: "N+1", 4: "2N"}

# ---------------------------------------------------------------------------
# ── 2. WORKLOAD CLASS PROFILES ──
# ---------------------------------------------------------------------------

class WorkloadClass(enum.Enum):
    """
    Workload archetypes observed in modern data centres.
    Each drives different: density, PF, THD, diurnal profile.
    """
    GPU_TRAINING   = "gpu_training"     # Large-batch AI/ML training jobs
    GPU_INFERENCE  = "gpu_inference"    # Real-time inference endpoints
    HPC_BURST      = "hpc_burst"        # MPI-parallel scientific compute
    GENERAL_COMPUTE= "general_compute"  # Mixed enterprise / cloud VMs
    STORAGE        = "storage"          # All-flash / NVMe storage arrays
    NETWORK        = "network"          # Top-of-rack / spine switching
    LEGACY_IT      = "legacy_it"        # Traditional 1U/2U servers, low density


@dataclass
class WorkloadProfile:
    """
    Statistical parameters for one workload class.

    All power values in kW per rack.
    PF and THD values from manufacturer specs and EPRI field studies.
    """
    workload:           WorkloadClass

    # Rack power — (mean, std_dev) in kW
    rack_kw_mean:       float
    rack_kw_std:        float
    rack_kw_min:        float
    rack_kw_max:        float

    # Power Factor at rated load (lagging, displacement PF)
    pf_rated:           float
    # PF at 20 % load (server PSUs degrade at light load)
    pf_light_load:      float

    # Total Harmonic Distortion of current (%)
    # Used to estimate neutral loading beyond fundamental
    thd_percent:        float

    # Diurnal utilisation multipliers (24 values, index = hour 0–23)
    # Normalised so peak = 1.0
    diurnal_profile:    List[float]

    # Phase imbalance tendency: fraction of load that lands
    # on the worst-loaded phase vs ideal balanced
    typical_imbalance_pct: float  # e.g. 0.08 = up to 8 % imbalance


# ── Diurnal profiles (empirically inspired) ──────────────────────────────

def _flat(scale=1.0):
    """24-hour flat profile — typical for training jobs."""
    return [scale] * 24

def _office_hours():
    """Peaks 09:00–18:00, troughs overnight — enterprise / general compute."""
    profile = [
        0.45, 0.40, 0.38, 0.36, 0.38, 0.45,   # 00–05
        0.55, 0.70, 0.85, 0.95, 1.00, 0.98,    # 06–11
        0.92, 0.97, 1.00, 0.98, 0.90, 0.80,    # 12–17
        0.70, 0.62, 0.58, 0.55, 0.50, 0.47,    # 18–23
    ]
    return profile

def _inference_profile():
    """Follows web traffic — peak mid-day and evening."""
    profile = [
        0.35, 0.30, 0.28, 0.27, 0.28, 0.32,   # 00–05
        0.45, 0.60, 0.75, 0.88, 0.95, 1.00,    # 06–11
        0.98, 0.97, 0.95, 0.93, 0.92, 0.96,    # 12–17
        1.00, 0.98, 0.90, 0.75, 0.55, 0.42,    # 18–23
    ]
    return profile

def _storage_profile():
    """Nearly flat — backup windows cause slight overnight spike."""
    profile = [
        0.90, 0.95, 1.00, 0.98, 0.92, 0.85,   # 00–05  ← nightly backup
        0.75, 0.72, 0.74, 0.78, 0.80, 0.82,    # 06–11
        0.83, 0.84, 0.83, 0.82, 0.80, 0.79,    # 12–17
        0.80, 0.82, 0.84, 0.87, 0.89, 0.90,    # 18–23
    ]
    return profile


# ── Workload profile registry ────────────────────────────────────────────

WORKLOAD_PROFILES: Dict[WorkloadClass, WorkloadProfile] = {

    WorkloadClass.GPU_TRAINING: WorkloadProfile(
        workload           = WorkloadClass.GPU_TRAINING,
        rack_kw_mean       = 40.0,   # NVIDIA DGX H100: ~10 kW/GPU × 4–8 GPUs
        rack_kw_std        = 8.0,
        rack_kw_min        = 25.0,
        rack_kw_max        = 60.0,
        pf_rated           = 0.97,   # Modern server PSUs with active PFC
        pf_light_load      = 0.88,
        thd_percent        = 8.0,    # Low THD — active PFC suppresses harmonics
        diurnal_profile    = _flat(1.0),   # Training jobs run 24/7
        typical_imbalance_pct = 0.05,
    ),

    WorkloadClass.GPU_INFERENCE: WorkloadProfile(
        workload           = WorkloadClass.GPU_INFERENCE,
        rack_kw_mean       = 22.0,
        rack_kw_std        = 5.0,
        rack_kw_min        = 10.0,
        rack_kw_max        = 35.0,
        pf_rated           = 0.96,
        pf_light_load      = 0.87,
        thd_percent        = 9.0,
        diurnal_profile    = _inference_profile(),
        typical_imbalance_pct = 0.06,
    ),

    WorkloadClass.HPC_BURST: WorkloadProfile(
        workload           = WorkloadClass.HPC_BURST,
        rack_kw_mean       = 18.0,   # Dense compute nodes, but jobs are bursty
        rack_kw_std        = 6.0,
        rack_kw_min        = 8.0,
        rack_kw_max        = 30.0,
        pf_rated           = 0.96,
        pf_light_load      = 0.85,
        thd_percent        = 10.0,
        diurnal_profile    = _flat(0.85),
        typical_imbalance_pct = 0.07,
    ),

    WorkloadClass.GENERAL_COMPUTE: WorkloadProfile(
        workload           = WorkloadClass.GENERAL_COMPUTE,
        rack_kw_mean       = 8.0,
        rack_kw_std        = 2.5,
        rack_kw_min        = 3.0,
        rack_kw_max        = 15.0,
        pf_rated           = 0.95,
        pf_light_load      = 0.82,
        thd_percent        = 12.0,   # Older PSUs, mixed load = more distortion
        diurnal_profile    = _office_hours(),
        typical_imbalance_pct = 0.10,
    ),

    WorkloadClass.STORAGE: WorkloadProfile(
        workload           = WorkloadClass.STORAGE,
        rack_kw_mean       = 6.0,
        rack_kw_std        = 1.5,
        rack_kw_min        = 3.0,
        rack_kw_max        = 12.0,
        pf_rated           = 0.90,   # Storage arrays: capacitive + inductive mix
        pf_light_load      = 0.82,
        thd_percent        = 18.0,   # Switch-mode PSUs, spinning disk motors
        diurnal_profile    = _storage_profile(),
        typical_imbalance_pct = 0.08,
    ),

    WorkloadClass.NETWORK: WorkloadProfile(
        workload           = WorkloadClass.NETWORK,
        rack_kw_mean       = 4.0,
        rack_kw_std        = 0.8,
        rack_kw_min        = 2.0,
        rack_kw_max        = 7.0,
        pf_rated           = 0.92,
        pf_light_load      = 0.80,
        thd_percent        = 20.0,   # Switching loads high in harmonics
        diurnal_profile    = _flat(0.90),
        typical_imbalance_pct = 0.06,
    ),

    WorkloadClass.LEGACY_IT: WorkloadProfile(
        workload           = WorkloadClass.LEGACY_IT,
        rack_kw_mean       = 4.5,
        rack_kw_std        = 1.5,
        rack_kw_min        = 1.0,
        rack_kw_max        = 8.0,
        pf_rated           = 0.88,   # Older servers without active PFC
        pf_light_load      = 0.75,
        thd_percent        = 25.0,   # Significant 3rd/5th harmonic content
        diurnal_profile    = _office_hours(),
        typical_imbalance_pct = 0.15,
    ),
}


# ---------------------------------------------------------------------------
# ── 3. FEEDER / CABLE IMPEDANCE MODEL ──
# ---------------------------------------------------------------------------

@dataclass
class CableSpec:
    """
    AWG-to-impedance lookup.
    Values: resistance (mΩ/ft) at 75°C per NEC Table 9.
    """
    awg:            str
    resistance_mohm_per_ft: float   # per conductor
    ampacity_a:     int             # NEC 310.15 ampacity in conduit, 75°C


CABLE_TABLE: Dict[str, CableSpec] = {
    "14 AWG": CableSpec("14 AWG", 3.14, 15),
    "12 AWG": CableSpec("12 AWG", 1.98, 20),
    "10 AWG": CableSpec("10 AWG", 1.24, 30),
    "8 AWG" : CableSpec("8 AWG",  0.778, 50),
    "6 AWG" : CableSpec("6 AWG",  0.491, 65),
    "4 AWG" : CableSpec("4 AWG",  0.308, 85),
    "2 AWG" : CableSpec("2 AWG",  0.194, 115),
    "1/0"   : CableSpec("1/0",    0.122, 150),
    "2/0"   : CableSpec("2/0",    0.0967, 175),
    "3/0"   : CableSpec("3/0",    0.0766, 200),
    "4/0"   : CableSpec("4/0",    0.0608, 230),
    "350MCM": CableSpec("350MCM", 0.037,  310),
    "500MCM": CableSpec("500MCM", 0.0261, 380),
}


def calculate_voltage_drop_pct(
    current_a:      float,
    cable_awg:      str,
    run_length_ft:  float,
    voltage_ln:     float = VOLTAGE_LN,
    power_factor:   float = 0.95,
) -> float:
    """
    Single-phase equivalent voltage drop percentage.
    Formula: VD% = (2 × I × R × L × PF) / V_nominal × 100
    Where R is in ohms (converted from mΩ/ft).
    """
    spec = CABLE_TABLE.get(cable_awg)
    if spec is None:
        raise ValueError(f"Unknown cable AWG: {cable_awg}")
    r_ohms = spec.resistance_mohm_per_ft / 1000 * run_length_ft
    vd_v   = 2 * current_a * r_ohms * power_factor
    return (vd_v / voltage_ln) * 100


def cascading_voltage_drop(path_segments: List[Dict]) -> Dict:
    """
    Walk a list of distribution segments from UPS → Rack and accumulate VD.

    Each segment dict: { 'name': str, 'current_a': float,
                         'cable_awg': str, 'run_length_ft': float,
                         'pf': float }

    Returns:
        {
          'segments': [{name, vd_pct}, ...],
          'cumulative_vd_pct': float,
          'rack_inlet_voltage': float,
          'exceeds_limit': bool,
          'limit_pct': float   # ITIC / SEMI F47: ±10 % of nominal (5 % typical limit)
        }
    """
    LIMIT_PCT = 5.0   # conservative engineering limit for GPU servers
    cumulative = 0.0
    segment_results = []
    for seg in path_segments:
        vd = calculate_voltage_drop_pct(
            seg["current_a"],
            seg["cable_awg"],
            seg["run_length_ft"],
            power_factor=seg.get("pf", 0.95),
        )
        cumulative += vd
        segment_results.append({"name": seg["name"], "vd_pct": round(vd, 3)})

    rack_inlet = VOLTAGE_LN * (1 - cumulative / 100)
    return {
        "segments":          segment_results,
        "cumulative_vd_pct": round(cumulative, 3),
        "rack_inlet_voltage": round(rack_inlet, 2),
        "exceeds_limit":     cumulative > LIMIT_PCT,
        "limit_pct":         LIMIT_PCT,
    }


# ---------------------------------------------------------------------------
# ── 4. HARMONIC / THD-AWARE CURRENT MODEL ──
# ---------------------------------------------------------------------------

def harmonic_adjusted_neutral_current(
    phase_a_fund_a: float,
    phase_b_fund_a: float,
    phase_c_fund_a: float,
    thd_percent:    float,
) -> float:
    """
    Estimate neutral current with 3rd-harmonic contribution.

    In a 4-wire wye system the 3rd harmonic (triplen) currents
    are in-phase and ADD in the neutral (do NOT cancel).

    I_neutral_harmonic ≈ 3 × I_3rd
    I_3rd ≈ (THD_dominant_3rd / 100) × I_fundamental

    Conservative estimate: assume 60 % of total THD is 3rd harmonic
    (consistent with EPRI measurements on switch-mode PSU loads).

    Returns estimated neutral RMS current in amps.
    """
    # Fundamental neutral (unbalance only)
    # For perfectly balanced loads, fundamental neutral = 0
    ia, ib, ic = phase_a_fund_a, phase_b_fund_a, phase_c_fund_a
    avg = (ia + ib + ic) / 3
    fund_neutral = math.sqrt(
        (ia - avg) ** 2 + (ib - avg) ** 2 + (ic - avg) ** 2
    ) / math.sqrt(2)  # approximate RMS of unbalance component

    # 3rd harmonic contribution
    h3_fraction = 0.60   # 60 % of THD is 3rd harmonic (conservative)
    i_3rd_a = ia * (thd_percent / 100) * h3_fraction
    i_3rd_b = ib * (thd_percent / 100) * h3_fraction
    i_3rd_c = ic * (thd_percent / 100) * h3_fraction
    triplen_neutral = i_3rd_a + i_3rd_b + i_3rd_c  # additive, not cancelling

    total_neutral = math.sqrt(fund_neutral ** 2 + triplen_neutral ** 2)
    return round(total_neutral, 2)


def k_factor(thd_percent: float, pf: float = 0.95) -> float:
    """
    Estimate transformer K-factor from THD.
    K-factor determines transformer harmonic derating.
    K=1 → standard transformer, K=4/9/13 → specialty harmonic-rated.

    Simplified: K ≈ 1 + (THD/100)² × (1/pf²)
    A K > 4 should trigger a transformer derating flag.
    """
    return round(1 + (thd_percent / 100) ** 2 * (1 / pf ** 2), 2)


# ---------------------------------------------------------------------------
# ── 5. PHASE ASSIGNMENT STRATEGIES ──
# ---------------------------------------------------------------------------

class PhaseStrategy(enum.Enum):
    SEQUENTIAL    = "sequential"     # A, A, A… B, B, B… C, C, C…
    ROUND_ROBIN   = "round_robin"    # A, B, C, A, B, C…
    BALANCED_KW   = "balanced_kw"    # Assign to phase with lowest kW running total
    RANDOM        = "random"         # Random — simulates poor real-world planning


def assign_phases(
    rack_kws:   List[float],
    strategy:   PhaseStrategy = PhaseStrategy.BALANCED_KW,
    rng:        Optional[random.Random] = None,
) -> List[str]:
    """
    Given a list of rack kW values and a strategy,
    return a list of phase assignments ('A', 'B', or 'C').
    """
    if rng is None:
        rng = random.Random()

    phases  = ['A', 'B', 'C']
    totals  = {'A': 0.0, 'B': 0.0, 'C': 0.0}
    result  = []

    for i, kw in enumerate(rack_kws):
        if strategy == PhaseStrategy.SEQUENTIAL:
            ph = phases[i // max(1, (len(rack_kws) // 3))]
        elif strategy == PhaseStrategy.ROUND_ROBIN:
            ph = phases[i % 3]
        elif strategy == PhaseStrategy.BALANCED_KW:
            ph = min(totals, key=totals.get)
        else:  # RANDOM
            ph = rng.choice(phases)

        result.append(ph)
        totals[ph] += kw

    return result


# ---------------------------------------------------------------------------
# ── 6. TOPOLOGY PRESETS ──
# ---------------------------------------------------------------------------

class TopologyPreset(enum.Enum):
    AI_HEAVY      = "ai_heavy"       # 60 % GPU training + inference
    MIXED_MODERN  = "mixed_modern"   # Mixed AI + HPC + general
    LEGACY_COLO   = "legacy_colo"    # Traditional colocation facility
    HYPERSCALE    = "hyperscale"     # Large-scale uniform compute
    EDGE_DC       = "edge_dc"        # Small edge / micro DC


@dataclass
class TopologyConfig:
    """
    Configuration parameters for topology generation.
    """
    preset:             TopologyPreset
    n_ups:              int = 2         # number of UPS units (A+B paths)
    n_pdus_per_ups:     int = 2         # PDUs fed from each UPS
    n_rpps_per_pdu:     int = 3         # RPPs per PDU
    n_racks_per_rpp:    int = 8         # racks per RPP
    ups_kw_per_unit:    int = 500       # kW rating per UPS unit
    ups_module_count:   int = 4
    ups_config:         str = "N+1"
    voltage_ll:         float = 208.0
    feeder_run_ft:      float = 60.0    # typical feeder length UPS→PDU
    branch_run_ft:      float = 20.0    # branch circuit length RPP→Rack
    phase_strategy:     PhaseStrategy = PhaseStrategy.BALANCED_KW

    # Workload mix: {WorkloadClass: fraction of racks}
    workload_mix:       Dict[WorkloadClass, float] = field(default_factory=dict)


PRESET_CONFIGS: Dict[TopologyPreset, TopologyConfig] = {

    TopologyPreset.AI_HEAVY: TopologyConfig(
        preset        = TopologyPreset.AI_HEAVY,
        n_ups         = 2,
        n_pdus_per_ups= 2,
        n_rpps_per_pdu= 3,
        n_racks_per_rpp= 6,
        ups_kw_per_unit= 750,
        ups_module_count= 4,
        ups_config    = "N+1",
        feeder_run_ft = 80.0,
        branch_run_ft = 25.0,
        workload_mix  = {
            WorkloadClass.GPU_TRAINING:    0.40,
            WorkloadClass.GPU_INFERENCE:   0.25,
            WorkloadClass.HPC_BURST:       0.15,
            WorkloadClass.GENERAL_COMPUTE: 0.10,
            WorkloadClass.NETWORK:         0.05,
            WorkloadClass.STORAGE:         0.05,
        },
    ),

    TopologyPreset.MIXED_MODERN: TopologyConfig(
        preset        = TopologyPreset.MIXED_MODERN,
        n_ups         = 2,
        n_pdus_per_ups= 2,
        n_rpps_per_pdu= 3,
        n_racks_per_rpp= 8,
        ups_kw_per_unit= 500,
        ups_module_count= 4,
        ups_config    = "N+1",
        feeder_run_ft = 60.0,
        branch_run_ft = 20.0,
        workload_mix  = {
            WorkloadClass.GPU_TRAINING:    0.20,
            WorkloadClass.GPU_INFERENCE:   0.15,
            WorkloadClass.HPC_BURST:       0.15,
            WorkloadClass.GENERAL_COMPUTE: 0.30,
            WorkloadClass.STORAGE:         0.10,
            WorkloadClass.NETWORK:         0.05,
            WorkloadClass.LEGACY_IT:       0.05,
        },
    ),

    TopologyPreset.LEGACY_COLO: TopologyConfig(
        preset        = TopologyPreset.LEGACY_COLO,
        n_ups         = 2,
        n_pdus_per_ups= 3,
        n_rpps_per_pdu= 4,
        n_racks_per_rpp= 10,
        ups_kw_per_unit= 250,
        ups_module_count= 2,
        ups_config    = "N",
        feeder_run_ft = 50.0,
        branch_run_ft = 15.0,
        workload_mix  = {
            WorkloadClass.LEGACY_IT:       0.50,
            WorkloadClass.GENERAL_COMPUTE: 0.30,
            WorkloadClass.STORAGE:         0.15,
            WorkloadClass.NETWORK:         0.05,
        },
    ),

    TopologyPreset.HYPERSCALE: TopologyConfig(
        preset        = TopologyPreset.HYPERSCALE,
        n_ups         = 4,
        n_pdus_per_ups= 3,
        n_rpps_per_pdu= 4,
        n_racks_per_rpp= 12,
        ups_kw_per_unit= 1000,
        ups_module_count= 6,
        ups_config    = "2N",
        feeder_run_ft = 100.0,
        branch_run_ft = 30.0,
        workload_mix  = {
            WorkloadClass.GENERAL_COMPUTE: 0.60,
            WorkloadClass.STORAGE:         0.20,
            WorkloadClass.NETWORK:         0.10,
            WorkloadClass.GPU_INFERENCE:   0.10,
        },
    ),

    TopologyPreset.EDGE_DC: TopologyConfig(
        preset        = TopologyPreset.EDGE_DC,
        n_ups         = 1,
        n_pdus_per_ups= 1,
        n_rpps_per_pdu= 2,
        n_racks_per_rpp= 5,
        ups_kw_per_unit= 100,
        ups_module_count= 2,
        ups_config    = "N+1",
        feeder_run_ft = 30.0,
        branch_run_ft = 10.0,
        workload_mix  = {
            WorkloadClass.GPU_INFERENCE:   0.30,
            WorkloadClass.GENERAL_COMPUTE: 0.40,
            WorkloadClass.NETWORK:         0.20,
            WorkloadClass.STORAGE:         0.10,
        },
    ),
}


# ---------------------------------------------------------------------------
# ── 7. STS TRANSFER TRANSIENT MODEL ──
# ---------------------------------------------------------------------------

@dataclass
class STSTransferEvent:
    """
    Models the transient loading impact of a Static Transfer Switch
    transferring from one bus to another.

    Based on:
      - IEEE 446 (emergency & standby power)
      - EPRI TR-107335 (UPS performance under load transfer)
      - Typical server PSU holdup time: 16–20 ms
    """
    transfer_time_ms:      float = 4.0    # STS typical < 4 ms transfer
    inrush_multiplier:     float = 1.20   # 20 % inrush on receiving bus
    inrush_duration_s:     float = 30.0   # duration of elevated current
    ups_recharge_kw_adder: float = 0.05   # 5 % of rated kW for battery recharge
    voltage_sag_pct:       float = 3.0    # brief sag on receiving bus during transfer

    def receiving_bus_peak_current(self, steady_state_a: float) -> float:
        """Peak current on the receiving bus immediately post-transfer."""
        return steady_state_a * self.inrush_multiplier

    def post_transfer_loading_kw(self, base_kw: float, ups_rated_kw: float) -> float:
        """Total kW on receiving bus during recharge period."""
        return base_kw + (ups_rated_kw * self.ups_recharge_kw_adder)


# ---------------------------------------------------------------------------
# ── 8. INCREMENTAL EXPANSION CALCULATOR ──
# ---------------------------------------------------------------------------

@dataclass
class ExpansionResult:
    """Result from incremental rack addition analysis."""
    max_racks_normal:       int
    max_racks_a_path_only:  int
    max_racks_b_path_only:  int
    first_bottleneck_normal: str
    first_bottleneck_a_path: str
    first_bottleneck_b_path: str
    utilization_at_limit:   float   # utilisation % of bottleneck component
    expansion_headroom_kw:  float   # remaining kW capacity before first breach


def calculate_max_expansion(
    component_rating_a:   float,   # e.g. RPP breaker rating
    current_load_a:       float,   # current total current on that component
    rack_avg_current_a:   float,   # average current per new rack
    nec_derate:           float = NEC_CONT_FACTOR,
    contingency_factor:   float = 1.25,  # STS transfer multiplier
) -> Dict:
    """
    Calculate maximum additional racks before a component is overloaded,
    under normal and contingency conditions.

    Returns:
        {
          'effective_rating_a': float,
          'available_headroom_a': float,
          'max_racks_normal': int,
          'max_racks_contingency': int,
          'utilization_now_pct': float,
        }
    """
    effective = component_rating_a * nec_derate
    headroom  = max(0.0, effective - current_load_a)
    headroom_contingency = max(0.0, (effective / contingency_factor) - current_load_a)

    return {
        "effective_rating_a":      round(effective, 1),
        "available_headroom_a":    round(headroom, 1),
        "max_racks_normal":        int(headroom / rack_avg_current_a) if rack_avg_current_a > 0 else 0,
        "max_racks_contingency":   int(headroom_contingency / rack_avg_current_a) if rack_avg_current_a > 0 else 0,
        "utilization_now_pct":     round((current_load_a / effective) * 100, 1),
    }


# ---------------------------------------------------------------------------
# ── 9. REDUNDANCY TIER CLASSIFIER ──
# ---------------------------------------------------------------------------

def classify_redundancy(
    component_id:   str,
    current_load_a: float,
    rating_a:       float,
    has_redundant_path: bool,
    n_redundant_modules: int = 0,
) -> Dict:
    """
    Classify a component's redundancy state per Uptime Institute tiers.

    Returns:
        {
          'component_id': str,
          'status': 'FULLY_REDUNDANT' | 'DEGRADED' | 'SINGLE_POINT_OF_FAILURE',
          'tier_equivalent': int (1–4),
          'utilization_pct': float,
          'note': str
        }
    """
    util = (current_load_a / (rating_a * NEC_CONT_FACTOR)) * 100 if rating_a else 0

    if not has_redundant_path:
        status = "SINGLE_POINT_OF_FAILURE"
        tier   = 1
        note   = "No redundant path exists. Single failure = loss of load."
    elif util > 100:
        status = "OVERLOADED"
        tier   = 1
        note   = f"Component overloaded at {util:.1f}%. Immediate action required."
    elif n_redundant_modules < 1:
        status = "SINGLE_POINT_OF_FAILURE"
        tier   = 2
        note   = "Redundant path exists but no redundant modules (N configuration)."
    elif util > 80:
        status = "DEGRADED"
        tier   = 2
        note   = f"Loaded at {util:.1f}% — exceeds NEC 80% continuous limit. No headroom for failover."
    elif n_redundant_modules == 1:
        status = "FULLY_REDUNDANT"
        tier   = 3
        note   = f"N+1 redundancy confirmed. Utilization {util:.1f}% within limits."
    else:
        status = "FULLY_REDUNDANT"
        tier   = 4
        note   = f"2N or better redundancy. Utilization {util:.1f}%."

    return {
        "component_id":   component_id,
        "status":         status,
        "tier_equivalent": tier,
        "utilization_pct": round(util, 1),
        "note":           note,
    }


# ---------------------------------------------------------------------------
# ── 10. MAIN GENERATOR CLASS ──
# ---------------------------------------------------------------------------

class RealisticDCGenerator:
    """
    Generates statistically realistic data center electrical topologies.

    Combines all models above into a coherent synthetic dataset that
    accurately replicates real-world distribution constraints.
    """

    def __init__(self, seed: int = 42):
        self.rng    = random.Random(seed)
        self.config: Optional[TopologyConfig] = None

    # ── Internal helpers ────────────────────────────────────────────────

    def _sample_rack_kw(self, workload: WorkloadClass) -> float:
        profile = WORKLOAD_PROFILES[workload]
        kw = self.rng.gauss(profile.rack_kw_mean, profile.rack_kw_std)
        return round(max(profile.rack_kw_min, min(profile.rack_kw_max, kw)), 2)

    def _pick_workload(self) -> WorkloadClass:
        items  = list(self.config.workload_mix.items())
        total  = sum(w for _, w in items)
        r      = self.rng.uniform(0, total)
        cumul  = 0.0
        for wl, weight in items:
            cumul += weight
            if r <= cumul:
                return wl
        return items[-1][0]

    def _pick_cable_for_current(self, current_a: float) -> str:
        """Select smallest NEC-compliant cable for a given load current."""
        for awg, spec in CABLE_TABLE.items():
            if spec.ampacity_a >= current_a * (1 / NEC_CONT_FACTOR):
                return awg
        return "500MCM"

    # ── Public API ──────────────────────────────────────────────────────

    def build(self, preset: TopologyPreset = TopologyPreset.MIXED_MODERN) -> Dict:
        """
        Build a full synthetic topology dictionary.

        Returns a nested dict that maps directly to your existing
        ElectricalTopology model structure.
        """
        self.config = PRESET_CONFIGS[preset]
        cfg = self.config

        topology = {
            "name":    f"Synthetic DC — {preset.value}",
            "preset":  preset.value,
            "config":  cfg,
            "ups":     [],
            "pdus":    [],
            "rpps":    [],
            "racks":   [],
            "feeders": [],  # voltage drop path data
            "summary": {},
        }

        total_rack_kw  = 0.0
        all_rack_kws   = []
        rack_counter   = 0

        for u_idx in range(cfg.n_ups):
            path = 'A' if u_idx == 0 else ('B' if u_idx == 1 else f'P{u_idx}')
            ups_id = f"ups_{path.lower()}"

            ups_node = {
                "id":             ups_id,
                "name":           f"UPS-{path}",
                "path":           path,
                "rated_kw":       cfg.ups_kw_per_unit,
                "module_count":   cfg.ups_module_count,
                "ups_config":     cfg.ups_config,
                "effective_kw":   cfg.ups_kw_per_unit * (1 - 1/cfg.ups_module_count)
                                  if cfg.ups_config == "N+1" else cfg.ups_kw_per_unit,
                "pdus":           [],
            }

            for p_idx in range(cfg.n_pdus_per_ups):
                pdu_id   = f"pdu_{path.lower()}{p_idx+1}"
                pdu_node = {
                    "id":       pdu_id,
                    "name":     f"PDU-{path}{p_idx+1}",
                    "parent":   ups_id,
                    "rpps":     [],
                }

                for r_idx in range(cfg.n_rpps_per_pdu):
                    rpp_id   = f"rpp_{path.lower()}{p_idx+1}_{r_idx+1}"
                    rpp_racks = []

                    for rk_idx in range(cfg.n_racks_per_rpp):
                        rack_counter += 1
                        workload = self._pick_workload()
                        kw       = self._sample_rack_kw(workload)
                        profile  = WORKLOAD_PROFILES[workload]

                        # Phase current calculation (kW → A per phase)
                        pf       = profile.pf_rated
                        kva      = kw / pf
                        i_phase  = (kva * 1000) / (SQRT3 * cfg.voltage_ll)

                        # Imbalance model
                        imb_frac = self.rng.uniform(0, profile.typical_imbalance_pct)
                        hot_phase = self.rng.choice(['A', 'B', 'C'])
                        i_hot    = i_phase * (1 + imb_frac * 2)
                        i_other  = i_phase * (1 - imb_frac)

                        rack_kw_id = f"rack_{path.lower()}{p_idx+1}_{r_idx+1}_{rk_idx+1:02d}"

                        # Determine cable size for branch circuit
                        branch_cable = self._pick_cable_for_current(i_hot * 1.25)

                        # Voltage drop for this branch
                        vd = calculate_voltage_drop_pct(
                            i_phase,
                            branch_cable,
                            cfg.branch_run_ft,
                            power_factor=pf,
                        )

                        # Neutral current with harmonics
                        i_a = i_hot if hot_phase == 'A' else i_other
                        i_b = i_hot if hot_phase == 'B' else i_other
                        i_c = i_hot if hot_phase == 'C' else i_other
                        neutral_a = harmonic_adjusted_neutral_current(
                            i_a, i_b, i_c, profile.thd_percent
                        )

                        rack_node = {
                            "id":            rack_kw_id,
                            "name":          f"{workload.value.replace('_',' ').title()} Rack {rack_counter:03d}",
                            "workload":      workload.value,
                            "parent_rpp":    rpp_id,
                            "kw":            kw,
                            "kva":           round(kva, 2),
                            "pf":            pf,
                            "thd_pct":       profile.thd_percent,
                            "k_factor":      k_factor(profile.thd_percent, pf),
                            "phase_assigned": hot_phase,
                            "currents": {
                                "a": round(i_a, 2),
                                "b": round(i_b, 2),
                                "c": round(i_c, 2),
                                "neutral": neutral_a,
                            },
                            "imbalance_pct": round(imb_frac * 100, 1),
                            "branch_cable":  branch_cable,
                            "branch_vd_pct": round(vd, 3),
                            "diurnal_profile": profile.diurnal_profile,
                        }

                        rpp_racks.append(rack_node)
                        all_rack_kws.append(kw)
                        total_rack_kw += kw

                    # Aggregate RPP loading
                    rpp_total_kw = sum(r["kw"] for r in rpp_racks)
                    rpp_i_a = sum(r["currents"]["a"] for r in rpp_racks)
                    rpp_i_b = sum(r["currents"]["b"] for r in rpp_racks)
                    rpp_i_c = sum(r["currents"]["c"] for r in rpp_racks)
                    rpp_neutral = harmonic_adjusted_neutral_current(
                        rpp_i_a, rpp_i_b, rpp_i_c,
                        thd_percent=sum(r["thd_pct"] for r in rpp_racks) / len(rpp_racks)
                    )

                    # Auto-size RPP breaker (round up to standard sizes)
                    max_phase_i = max(rpp_i_a, rpp_i_b, rpp_i_c)
                    rpp_breaker = self._next_standard_breaker(max_phase_i / NEC_CONT_FACTOR)

                    # Feeder for this RPP
                    feeder_cable = self._pick_cable_for_current(max_phase_i * 1.25)
                    feeder_vd    = calculate_voltage_drop_pct(
                        max_phase_i, feeder_cable, cfg.feeder_run_ft, power_factor=0.95
                    )

                    rpp_node = {
                        "id":           rpp_id,
                        "name":         f"RPP-{path}{p_idx+1}-{r_idx+1}",
                        "parent_pdu":   pdu_id,
                        "breaker_a":    rpp_breaker,
                        "effective_a":  rpp_breaker * NEC_CONT_FACTOR,
                        "total_kw":     round(rpp_total_kw, 2),
                        "currents": {
                            "a": round(rpp_i_a, 2),
                            "b": round(rpp_i_b, 2),
                            "c": round(rpp_i_c, 2),
                            "neutral": rpp_neutral,
                        },
                        "max_phase_i":  round(max_phase_i, 2),
                        "utilization_pct": round((max_phase_i / (rpp_breaker * NEC_CONT_FACTOR)) * 100, 1),
                        "imbalance_pct": round(
                            (max(rpp_i_a, rpp_i_b, rpp_i_c) - min(rpp_i_a, rpp_i_b, rpp_i_c))
                            / max(max_phase_i, 0.001) * 100, 1),
                        "feeder_cable": feeder_cable,
                        "feeder_vd_pct": round(feeder_vd, 3),
                        "racks":        rpp_racks,
                        "redundancy":   classify_redundancy(
                            rpp_id, max_phase_i, rpp_breaker,
                            has_redundant_path=(cfg.n_ups >= 2),
                            n_redundant_modules=cfg.ups_module_count - 1,
                        ),
                        "expansion": calculate_max_expansion(
                            rpp_breaker, max_phase_i,
                            rack_avg_current_a=max_phase_i / max(cfg.n_racks_per_rpp, 1),
                        ),
                    }

                    pdu_node["rpps"].append(rpp_node)
                    topology["rpps"].append(rpp_node)

                ups_node["pdus"].append(pdu_node)
                topology["pdus"].append(pdu_node)

            topology["ups"].append(ups_node)

        # Summary
        n_racks = len(topology["racks"]) + sum(
            len(rpp["racks"]) for rpp in topology["rpps"]
        )
        topology["summary"] = {
            "total_racks":       rack_counter,
            "total_load_kw":     round(total_rack_kw, 1),
            "avg_rack_kw":       round(total_rack_kw / max(rack_counter, 1), 2),
            "max_rack_kw":       round(max(all_rack_kws), 2) if all_rack_kws else 0,
            "min_rack_kw":       round(min(all_rack_kws), 2) if all_rack_kws else 0,
            "total_ups_capacity_kw": cfg.n_ups * cfg.ups_kw_per_unit,
            "facility_utilization_pct": round(
                total_rack_kw / (cfg.n_ups * cfg.ups_kw_per_unit) * 100, 1
            ),
            "preset":            preset.value,
        }

        return topology

    def _next_standard_breaker(self, min_amps: float) -> int:
        """Return the next standard breaker size above min_amps."""
        standard = [20, 30, 40, 50, 60, 70, 80, 100, 125, 150,
                    175, 200, 225, 250, 300, 350, 400, 500, 600, 800, 1000,
                    1200, 1600, 2000, 2500, 3000]
        for s in standard:
            if s >= min_amps:
                return s
        return 3000

    def get_scenarios(self) -> List[Dict]:
        """
        Return a canonical set of planning scenarios
        compatible with your Scenario / LoadGrowthProfile model.
        """
        return [
            {
                "id": "baseline",
                "name": "Baseline — Current State",
                "growth_pct": 0,
                "mode": "uniform",
            },
            {
                "id": "growth_25",
                "name": "25% Uniform Growth",
                "growth_pct": 25,
                "mode": "uniform",
            },
            {
                "id": "growth_50",
                "name": "50% Uniform Growth",
                "growth_pct": 50,
                "mode": "uniform",
            },
            {
                "id": "growth_ai_only",
                "name": "AI Rack Density Upgrade (GPU racks only)",
                "growth_pct": 75,
                "mode": "selective",
                "target_workloads": ["gpu_training", "gpu_inference"],
            },
            {
                "id": "sts_transfer_a_fails",
                "name": "A-Path Failure — STS Transfer to B",
                "growth_pct": 0,
                "mode": "path_failure",
                "failed_path": "A",
                "sts_inrush_multiplier": 1.20,
            },
            {
                "id": "sts_transfer_b_fails",
                "name": "B-Path Failure — STS Transfer to A",
                "growth_pct": 0,
                "mode": "path_failure",
                "failed_path": "B",
                "sts_inrush_multiplier": 1.20,
            },
            {
                "id": "degraded_ups_1module",
                "name": "Degraded UPS — 1 Module Failed",
                "growth_pct": 0,
                "mode": "ups_degraded",
                "failed_modules": 1,
            },
            {
                "id": "degraded_ups_2modules",
                "name": "Degraded UPS — 2 Modules Failed",
                "growth_pct": 0,
                "mode": "ups_degraded",
                "failed_modules": 2,
            },
            {
                "id": "worst_case",
                "name": "Worst Case — 50% Growth + B-Path Failure",
                "growth_pct": 50,
                "mode": "combined",
                "failed_path": "B",
                "sts_inrush_multiplier": 1.20,
            },
        ]

    def get_time_series_profiles(
        self,
        topology: Dict,
        hours: int = 168,   # default: 1 week
    ) -> Dict[str, List[float]]:
        """
        Generate hourly load multiplier profiles for every rack.
        Includes weekly seasonality (weekday vs weekend).

        Returns: { rack_id: [multiplier × hours] }
        """
        profiles = {}
        for rpp in topology.get("rpps", []):
            for rack in rpp.get("racks", []):
                workload  = WorkloadClass(rack["workload"])
                base_24h  = WORKLOAD_PROFILES[workload].diurnal_profile
                series    = []
                for h in range(hours):
                    day_of_week = (h // 24) % 7  # 0=Mon, 6=Sun
                    hour_of_day = h % 24
                    base_mult   = base_24h[hour_of_day]

                    # Weekend reduction for office-hours workloads
                    if day_of_week >= 5 and workload in (
                        WorkloadClass.GENERAL_COMPUTE, WorkloadClass.LEGACY_IT
                    ):
                        base_mult *= 0.60

                    # Small random noise ±3 % (meter noise + load variation)
                    noise = self.rng.gauss(0, 0.03)
                    series.append(round(max(0.05, base_mult + noise), 4))

                profiles[rack["id"]] = series
        return profiles


# ---------------------------------------------------------------------------
# ── 11. QUICK DEMO ──
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    gen  = RealisticDCGenerator(seed=42)

    print("\n" + "="*65)
    print("  REALISTIC DC GENERATOR — DEMO")
    print("="*65)

    for preset in TopologyPreset:
        topo = gen.build(preset=preset)
        s    = topo["summary"]
        print(f"\n[{preset.value.upper()}]")
        print(f"  Racks:          {s['total_racks']}")
        print(f"  Total Load:     {s['total_load_kw']} kW")
        print(f"  Avg Rack kW:    {s['avg_rack_kw']} kW")
        print(f"  UPS Capacity:   {s['total_ups_capacity_kw']} kW")
        print(f"  Facility Util:  {s['facility_utilization_pct']} %")

        # Show RPP utilisation stats
        utils = [rpp["utilization_pct"] for rpp in topo["rpps"]]
        if utils:
            print(f"  RPP Util Range: {min(utils):.1f}% – {max(utils):.1f}%  "
                  f"(avg {sum(utils)/len(utils):.1f}%)")

        # Show any RPPs that exceed 80 %
        hot = [rpp["name"] for rpp in topo["rpps"] if rpp["utilization_pct"] > 80]
        if hot:
            print(f"  ⚠  RPPs > 80%: {', '.join(hot)}")

    # Show expansion headroom for AI_HEAVY
    print("\n" + "="*65)
    print("  EXPANSION HEADROOM — AI_HEAVY PRESET (first 3 RPPs)")
    print("="*65)
    topo_ai = gen.build(TopologyPreset.AI_HEAVY)
    for rpp in topo_ai["rpps"][:3]:
        exp = rpp["expansion"]
        print(f"  {rpp['name']}: {exp['max_racks_normal']} more racks (normal) | "
              f"{exp['max_racks_contingency']} more racks (contingency) | "
              f"now at {exp['utilization_now_pct']}%")

    # Show voltage drop for first 3 racks
    print("\n" + "="*65)
    print("  VOLTAGE DROP SAMPLE (first 3 racks in AI_HEAVY)")
    print("="*65)
    count = 0
    for rpp in topo_ai["rpps"]:
        for rack in rpp["racks"]:
            path = [
                {"name": "PDU→RPP feeder",  "current_a": rpp["max_phase_i"],
                 "cable_awg": rpp["feeder_cable"], "run_length_ft": 80, "pf": 0.95},
                {"name": "RPP→Rack branch", "current_a": max(rack["currents"].values()),
                 "cable_awg": rack["branch_cable"], "run_length_ft": 25, "pf": rack["pf"]},
            ]
            vd = cascading_voltage_drop(path)
            exceeds = "⚠  EXCEEDS LIMIT" if vd["exceeds_limit"] else "✅ OK"
            print(f"  {rack['name'][:35]:<35} "
                  f"Cumul VD: {vd['cumulative_vd_pct']:.2f}%  "
                  f"Inlet: {vd['rack_inlet_voltage']:.1f}V  {exceeds}")
            count += 1
            if count >= 3:
                break
        if count >= 3:
            break

    # Show harmonic / K-factor sample
    print("\n" + "="*65)
    print("  HARMONIC MODEL SAMPLE (first 5 racks in AI_HEAVY)")
    print("="*65)
    count = 0
    for rpp in topo_ai["rpps"]:
        for rack in rpp["racks"]:
            print(f"  {rack['name'][:30]:<30} "
                  f"THD: {rack['thd_pct']:4.1f}%  "
                  f"K-factor: {rack['k_factor']:5.2f}  "
                  f"Neutral: {rack['currents']['neutral']:6.2f}A")
            count += 1
            if count >= 5:
                break
        if count >= 5:
            break

    print("\n✅  Generator demo complete.\n")
