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
    
    @property
    def max(self) -> float:
        return max(self.a, self.b, self.c)
    
    @property
    def avg(self) -> float:
        return (self.a + self.b + self.c) / 3 if any([self.a, self.b, self.c]) else 0.0
    
    def __add__(self, other: 'PhaseCurrents') -> 'PhaseCurrents':
        return PhaseCurrents(
            a=self.a + other.a,
            b=self.b + other.b,
            c=self.c + other.c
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
    constraint_threshold: float = Field(default=0.8, ge=0.0, le=1.0)
    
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
    def utilization_percent(self) -> float:
        return (self.max_phase_current / self.breaker_rating_a) * 100
    
    @property
    def is_overloaded(self) -> bool:
        return self.utilization_percent > (self.constraint_threshold * 100)
    
    @property
    def available_headroom_kw(self) -> float:
        threshold_current = self.breaker_rating_a * self.constraint_threshold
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


class Rack(ElectricalNode):
    element_type: ElementType = ElementType.RACK
    voltage_ll: float = 208.0
    it_loads: List[ITLoad] = Field(default_factory=list)
    
    def distribute_load_to_phases(self) -> PhaseCurrents:
        currents = PhaseCurrents()
        
        for load in self.it_loads:
            if load.bus_assignment == BusAssignment.DUAL and load.dual_cord_split is not None:
                effective_kw = load.kw
            else:
                effective_kw = load.kw
            
            if self.phase_config == PhaseConfig.THREE_PHASE and load.phase == '3PH':
                current_per_phase = self.calculate_current_from_kw(effective_kw) / 3
                currents.a += current_per_phase
                currents.b += current_per_phase
                currents.c += current_per_phase
            else:
                current = self.calculate_current_from_kw(effective_kw)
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
        return ElectricalTopology.parse_obj(self.dict())