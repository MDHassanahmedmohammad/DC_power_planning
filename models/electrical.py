# models/electrical.py
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Literal
from enum import Enum
import math


class PhaseConfig(str, Enum):
    THREE_PHASE = "3PH"
    SINGLE_PHASE_A = "1PH-A"
    SINGLE_PHASE_B = "1PH-B"
    SINGLE_PHASE_C = "1PH-C"


class BusAssignment(str, Enum):
    SINGLE = "single"
    BUS_A = "A"
    BUS_B = "B"
    DUAL = "dual"


class UPSConfig(str, Enum):
    N = "N"
    N_PLUS_1 = "N+1"
    TWO_N = "2N"


class ElementType(str, Enum):
    UTILITY = "utility"
    GENERATOR = "generator"
    UPS = "ups"
    SWITCHGEAR = "switchgear"
    PDU = "pdu"
    RPP = "rpp"
    RACK = "rack"
    IT_LOAD = "it_load"


class PhaseCurrents(BaseModel):
    a: float = 0.0
    b: float = 0.0
    c: float = 0.0
    # Total Harmonic Distortion of current (%), default per IEEE 519 typical
    thd_percent: float = 10.0
    # Displacement power factor (0.0–1.0)
    power_factor: float = 0.95
    
    @property
    def max(self) -> float:
        return max(self.a, self.b, self.c)
    
    @property
    def avg(self) -> float:
        return (self.a + self.b + self.c) / 3 if any([self.a, self.b, self.c]) else 0.0

    @property
    def fundamental_neutral(self) -> float:
        """Fundamental-frequency neutral current from phase unbalance.
        In a balanced 3-phase wye system, I_N = 0.
        Ref: IEEE Std 141 (Red Book), Section 3.8 — unbalanced loads."""
        val = (
            self.a**2 + self.b**2 + self.c**2
            - self.a * self.b - self.b * self.c - self.c * self.a
        )
        return math.sqrt(max(0.0, val))

    @property
    def neutral(self) -> float:
        """Harmonic-aware neutral current (RMS).
        
        3rd harmonic (triplen) currents are zero-sequence and ADD in the
        neutral instead of cancelling.  Conservative estimate: 60% of total
        THD is 3rd harmonic, based on EPRI measurements of switch-mode PSU
        loads (EPRI TR-107335).
        
        I_triplen = (THD% / 100) × 0.60 × I_phase  (per phase, additive)
        I_neutral = sqrt( I_fundamental_N² + I_triplen_total² )
        """
        i_fund = self.fundamental_neutral
        # 3rd-harmonic fraction — 60% of THD is 3rd per EPRI field data
        h3_frac = 0.60
        i_3rd_a = self.a * (self.thd_percent / 100) * h3_frac
        i_3rd_b = self.b * (self.thd_percent / 100) * h3_frac
        i_3rd_c = self.c * (self.thd_percent / 100) * h3_frac
        # Triplen currents are in-phase → algebraic sum, not RMS sum
        i_triplen = i_3rd_a + i_3rd_b + i_3rd_c
        return math.sqrt(i_fund**2 + i_triplen**2)

    @property
    def k_factor(self) -> float:
        """Transformer K-factor for harmonic derating.
        K = 1 + (THD/100)² × (1/PF²)
        K=1 standard, K≥4 requires harmonic-rated transformer.
        Ref: IEEE C57.110 — Transformer derating for harmonic loads."""
        pf = max(self.power_factor, 0.01)  # guard against div-by-zero
        return 1.0 + (self.thd_percent / 100)**2 * (1.0 / pf**2)

    @property
    def neutral_overload_risk(self) -> bool:
        """True when neutral current exceeds max phase current.
        Under heavy triplen harmonics the neutral can exceed any single
        phase — a common failure mode in 4-wire wye systems."""
        return self.neutral > 1.0 * self.max if self.max > 0 else False
    
    def __add__(self, other: 'PhaseCurrents') -> 'PhaseCurrents':
        return PhaseCurrents(
            a=self.a + other.a,
            b=self.b + other.b,
            c=self.c + other.c,
            thd_percent=max(self.thd_percent, other.thd_percent),
            power_factor=min(self.power_factor, other.power_factor),
        )


class ElectricalNode(BaseModel):
    id: str
    name: str
    element_type: ElementType
    parent_id: Optional[str] = None
    children_ids: List[str] = []
    
    voltage_ll: float = Field(default=480.0)
    phase_config: PhaseConfig = PhaseConfig.THREE_PHASE
    bus_assignment: BusAssignment = BusAssignment.SINGLE
    
    currents: PhaseCurrents = Field(default_factory=PhaseCurrents)
    
    breaker_rating_a: float = Field(..., gt=0)
    continuous_rating_factor: float = Field(default=0.8, ge=0.0, le=1.0)
    temperature_derating_factor: float = Field(default=1.0, ge=0.0, le=1.0)
    neutral_rating_a: Optional[float] = None
    constraint_threshold: float = Field(default=1.0, ge=0.0, le=1.0) # Changed default to 1.0 since continuous is handled now
    
    is_active: bool = True
    redundancy_group: Optional[str] = None
    
    class Config:
        validate_assignment = True
    
    @property
    def max_phase_current(self) -> float:
        return self.currents.max
    
    @property
    def avg_phase_current(self) -> float:
        return self.currents.avg
    
    @property
    def phase_imbalance_percent(self) -> float:
        avg = self.avg_phase_current
        if avg == 0:
            return 0.0
        max_dev = max(abs(self.currents.a - avg), 
                      abs(self.currents.b - avg), 
                      abs(self.currents.c - avg))
        return (max_dev / avg) * 100 if avg > 0 else 0.0
    
    @property
    def effective_breaker_rating(self) -> float:
        return self.breaker_rating_a * self.continuous_rating_factor * self.temperature_derating_factor

    @property
    def utilization_percent(self) -> float:
        if self.effective_breaker_rating == 0:
            return 100.0
        return (self.max_phase_current / self.effective_breaker_rating) * 100
    
    @property
    def is_overloaded(self) -> bool:
        return self.utilization_percent > (self.constraint_threshold * 100)
    
    @property
    def available_headroom_kw(self) -> float:
        threshold_current = self.effective_breaker_rating * self.constraint_threshold
        available_current = threshold_current - self.max_phase_current
        
        if available_current <= 0:
            return 0.0
            
        if self.phase_config == PhaseConfig.THREE_PHASE:
            return (math.sqrt(3) * self.voltage_ll * available_current) / 1000
        else:
            v_ln = self.voltage_ll / math.sqrt(3)
            return (v_ln * available_current) / 1000
    
    def calculate_current_from_kw(self, kw: float) -> float:
        if self.phase_config == PhaseConfig.THREE_PHASE:
            return (kw * 1000) / (math.sqrt(3) * self.voltage_ll)
        else:
            v_ln = self.voltage_ll / math.sqrt(3)
            return (kw * 1000) / v_ln


class UPS(ElectricalNode):
    element_type: ElementType = ElementType.UPS
    ups_config: UPSConfig = UPSConfig.N_PLUS_1
    module_count: int = Field(default=2, ge=1)
    module_rating_kw: float = Field(..., gt=0)
    
    @property
    def rated_kw(self) -> float:
        return self.module_count * self.module_rating_kw
    
    @property
    def effective_capacity_kw(self) -> float:
        if self.ups_config == UPSConfig.N:
            return self.rated_kw
        elif self.ups_config == UPSConfig.N_PLUS_1:
            return max(0, (self.module_count - 1) * self.module_rating_kw)
        elif self.ups_config == UPSConfig.TWO_N:
            return self.rated_kw / 2
        return self.rated_kw
    
    def get_degraded_capacity_kw(self, failed_modules: int = 1) -> float:
        remaining = self.module_count - failed_modules
        
        if self.ups_config == UPSConfig.N:
            return max(0, remaining * self.module_rating_kw)
        elif self.ups_config == UPSConfig.N_PLUS_1:
            effective = max(0, remaining - 1)
            return effective * self.module_rating_kw
        elif self.ups_config == UPSConfig.TWO_N:
            half_modules = self.module_count / 2
            if remaining >= half_modules:
                return remaining * self.module_rating_kw / 2
            return 0
        return 0


class ITLoad(BaseModel):
    name: str
    kw: float = Field(..., gt=0)
    phase: Literal['A', 'B', 'C', '3PH'] = 'A'
    bus_assignment: BusAssignment = BusAssignment.SINGLE
    dual_cord_split: Optional[float] = Field(default=None, ge=0, le=1)
    # Optional per-load time-series multipliers (one float per timestep)
    # e.g. [0.6, 0.6, 1.0, 1.0, 0.8, ...] for a 24-hr LLM training cycle
    time_series_profile: Optional[List[float]] = None

    def kw_at_step(self, step: int) -> float:
        """Return kW for a given time step, falling back to base kw if no profile."""
        if self.time_series_profile and 0 <= step < len(self.time_series_profile):
            return self.kw * self.time_series_profile[step]
        return self.kw


class Rack(ElectricalNode):
    element_type: ElementType = ElementType.RACK
    voltage_ll: float = 208.0
    it_loads: List[ITLoad] = Field(default_factory=list)
    
    def calculate_apparent_power(self, kw: float, load_percent: float) -> float:
        """Dynamically applies PF curve: ~0.99 >50% load, ~0.90 at 20% load"""
        if load_percent >= 50:
            pf = 0.99
        elif load_percent <= 20:
            pf = 0.90
        else:
            # Linear interpolation between 20% and 50%
            pf = 0.90 + (load_percent - 20) * (0.09 / 30)
        return kw / pf

    def distribute_load_to_phases(self) -> PhaseCurrents:
        currents = PhaseCurrents()
        
        # Calculate rack utilization percent ignoring current distributions to get an approximate PF
        total_kw = sum(load.kw for load in self.it_loads)
        # Approximate utilization using total KW and a nominal PF of 0.95
        approx_kva = total_kw / 0.95
        if self.phase_config == PhaseConfig.THREE_PHASE:
            nominal_current = (approx_kva * 1000) / (math.sqrt(3) * self.voltage_ll)
        else:
            v_ln = self.voltage_ll / math.sqrt(3)
            nominal_current = (approx_kva * 1000) / v_ln
            
        load_percent = (nominal_current / self.effective_breaker_rating) * 100 if self.effective_breaker_rating > 0 else 100

        for load in self.it_loads:
            if load.bus_assignment == BusAssignment.DUAL and load.dual_cord_split is not None:
                effective_kw = load.kw * load.dual_cord_split
            else:
                effective_kw = load.kw
                
            kva = self.calculate_apparent_power(effective_kw, load_percent)
            
            if self.phase_config == PhaseConfig.THREE_PHASE and load.phase == '3PH':
                # I = S / (√3 × V_LL) already gives per-phase current
                current_per_phase = (kva * 1000) / (math.sqrt(3) * self.voltage_ll)
                currents.a += current_per_phase
                currents.b += current_per_phase
                currents.c += current_per_phase
            else:
                current = (kva * 1000) / (self.voltage_ll / math.sqrt(3)) if self.phase_config != PhaseConfig.THREE_PHASE else (kva * 1000) / (self.voltage_ll / math.sqrt(3)) 
                # This formulation above works but standard P-N calculation goes below.
                # Actually, in a wye system, 1-ph loads are connected line-neutral, V_ln = V_ll / sqrt(3)
                v_ln = self.voltage_ll / math.sqrt(3)
                current = (kva * 1000) / v_ln
                
                if load.phase == 'A':
                    currents.a += current
                elif load.phase == 'B':
                    currents.b += current
                elif load.phase == 'C':
                    currents.c += current
        
        self.currents = currents
        return currents


class LoadGrowthProfile(BaseModel):
    mode: Literal['uniform', 'per_rack'] = 'uniform'
    uniform_growth_percent: float = Field(default=0.0)
    per_rack_multipliers: Dict[str, float] = Field(default_factory=dict)
    per_rack_target_kw: Dict[str, float] = Field(default_factory=dict)


class Scenario(BaseModel):
    id: str
    name: str
    description: str = ""
    
    growth_profile: LoadGrowthProfile = Field(default_factory=LoadGrowthProfile)
    failed_ups_modules: Dict[str, int] = Field(default_factory=dict)
    disabled_elements: List[str] = Field(default_factory=list)
    
    imbalance_threshold: float = 15.0
    overload_threshold: float = 80.0

    # Time-series: number of steps (e.g. 24 = hourly over one day)
    duration_steps: int = Field(default=1, ge=1)
    # Per-rack global multiplier profile applied on top of per-load profiles
    rack_time_series_profile: Dict[str, List[float]] = Field(default_factory=dict)
    
    def apply_growth_to_rack(self, rack: Rack) -> float:
        if self.growth_profile.mode == 'uniform':
            return 1.0 + (self.growth_profile.uniform_growth_percent / 100)
        
        rack_id = rack.id
        if rack_id in self.growth_profile.per_rack_target_kw:
            current_kw = sum(load.kw for load in rack.it_loads)
            target = self.growth_profile.per_rack_target_kw[rack_id]
            return target / current_kw if current_kw > 0 else 1.0
        
        return self.growth_profile.per_rack_multipliers.get(rack_id, 1.0)


class ElectricalTopology(BaseModel):
    id: str
    name: str
    root_id: str
    elements: Dict[str, ElectricalNode] = Field(default_factory=dict)
    ups_systems: Dict[str, UPS] = Field(default_factory=dict)
    
    def get_element(self, element_id: str) -> Optional[ElectricalNode]:
        return self.elements.get(element_id)
    
    def get_children(self, parent_id: str) -> List[ElectricalNode]:
        parent = self.elements.get(parent_id)
        if not parent:
            return []
        return [self.elements[cid] for cid in parent.children_ids if cid in self.elements]
    
    def get_racks(self) -> List[Rack]:
        return [e for e in self.elements.values() if isinstance(e, Rack)]
    
    def deep_copy(self) -> 'ElectricalTopology':
        # Using parse_obj loses polymorphism (Rack -> ElectricalNode)
        new_topo = ElectricalTopology(
            id=self.id,
            name=self.name,
            root_id=self.root_id
        )
        for e_id, elem in self.elements.items():
            if isinstance(elem, Rack):
                new_topo.elements[e_id] = Rack(**elem.dict())
            elif isinstance(elem, UPS):
                new_topo.elements[e_id] = UPS(**elem.dict())
            else:
                new_topo.elements[e_id] = ElectricalNode(**elem.dict())
                
        for u_id, ups in self.ups_systems.items():
            new_topo.ups_systems[u_id] = UPS(**ups.dict())
            
        return new_topo