# app/main.py
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse, HTMLResponse
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
import io
import csv
import json
from datetime import datetime
from typing import List, Dict, Optional

from models.electrical import (
    ElectricalTopology, Scenario, LoadGrowthProfile
)
from engine.power_flow import PowerFlowSolver, DegradedModeSimulator
from engine.time_series_solver import TimeSeriesSolver
from data.sample_generator import create_sample_topology, create_test_scenarios

# Global state (in-memory storage)
class AppState:
    def __init__(self):
        self.topologies: Dict[str, ElectricalTopology] = {}
        self.scenarios: Dict[str, Scenario] = {}
        self.simulation_cache: Dict[str, dict] = {}
        
    def load_defaults(self):
        """Load sample data"""
        sample_topo = create_sample_topology()
        self.topologies[sample_topo.id] = sample_topo
        
        for scenario in create_test_scenarios():
            self.scenarios[scenario.id] = scenario

state = AppState()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    state.load_defaults()
    print("✅ Server started with sample data loaded")
    yield
    # Shutdown
    pass

app = FastAPI(
    title="Electrical Capacity Planning Framework",
    description="Scenario-based electrical capacity planning for high-density data centers",
    version="1.0.0",
    lifespan=lifespan
)

# Templates
templates = Jinja2Templates(directory="app/templates")

# ============================================================================
# API ENDPOINTS
# ============================================================================

@app.get("/")
async def root():
    """Root endpoint - shows available endpoints"""
    return {
        "message": "Electrical Capacity Planning API",
        "docs": "/docs",
        "endpoints": {
            "topologies": "/api/topologies",
            "scenarios": "/api/scenarios",
            "simulate": "/api/simulate/{topology_id}",
            "health": "/api/health"
        }
    }

@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "topologies_loaded": len(state.topologies),
        "scenarios_loaded": len(state.scenarios),
        "cache_entries": len(state.simulation_cache)
    }

# ============================================================================
# TOPOLOGY ENDPOINTS
# ============================================================================

@app.get("/api/topologies")
async def list_topologies():
    """List all available topologies"""
    return [
        {
            "id": topo.id,
            "name": topo.name,
            "element_count": len(topo.elements),
            "rack_count": len(topo.get_racks())
        }
        for topo in state.topologies.values()
    ]

@app.get("/api/topologies/{topology_id}")
async def get_topology(topology_id: str):
    """Get full topology details"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    return state.topologies[topology_id].dict()

@app.get("/api/topologies/{topology_id}/elements")
async def get_elements(topology_id: str):
    """Get all elements in topology"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    topo = state.topologies[topology_id]
    return {
        "elements": [
            {
                "id": e.id,
                "name": e.name,
                "type": e.element_type.value,
                "parent_id": e.parent_id,
                "children_ids": e.children_ids,
                "voltage_ll": e.voltage_ll,
                "bus": e.bus_assignment.value
            }
            for e in topo.elements.values()
        ]
    }

@app.get("/api/topologies/{topology_id}/tree")
async def get_topology_tree(topology_id: str):
    """Get hierarchical tree structure for visualization"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    topo = state.topologies[topology_id]
    
    def build_tree(elem_id: str) -> Optional[dict]:
        elem = topo.elements.get(elem_id)
        if not elem:
            return None
        
        children = [build_tree(cid) for cid in elem.children_ids]
        children = [c for c in children if c is not None]
        
        return {
            "id": elem.id,
            "name": elem.name,
            "type": elem.element_type.value,
            "voltage": elem.voltage_ll,
            "utilization": 0,
            "children": children
        }
    
    return build_tree(topo.root_id)

# ============================================================================
# SCENARIO ENDPOINTS
# ============================================================================

@app.get("/api/scenarios")
async def list_scenarios():
    """List all scenarios"""
    return [
        {
            "id": sc.id,
            "name": sc.name,
            "description": sc.description,
            "mode": sc.growth_profile.mode
        }
        for sc in state.scenarios.values()
    ]

@app.get("/api/scenarios/{scenario_id}")
async def get_scenario(scenario_id: str):
    """Get scenario details"""
    if scenario_id not in state.scenarios:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return state.scenarios[scenario_id].dict()

@app.post("/api/scenarios")
async def create_scenario(scenario: Scenario):
    """Create new scenario"""
    state.scenarios[scenario.id] = scenario
    return {"status": "created", "id": scenario.id}

@app.put("/api/scenarios/{scenario_id}")
async def update_scenario(scenario_id: str, scenario: Scenario):
    """Update existing scenario"""
    if scenario_id not in state.scenarios:
        raise HTTPException(status_code=404, detail="Scenario not found")
    state.scenarios[scenario_id] = scenario
    return {"status": "updated", "id": scenario_id}

@app.delete("/api/scenarios/{scenario_id}")
async def delete_scenario(scenario_id: str):
    """Delete scenario"""
    if scenario_id not in state.scenarios:
        raise HTTPException(status_code=404, detail="Scenario not found")
    del state.scenarios[scenario_id]
    return {"status": "deleted"}

# ============================================================================
# SIMULATION ENDPOINTS
# ============================================================================

@app.post("/api/simulate/{topology_id}")
async def run_simulation(
    topology_id: str, 
    scenario_id: Optional[str] = None
):
    """
    Run power flow simulation on topology with optional scenario
    """
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    topology = state.topologies[topology_id]
    scenario = state.scenarios.get(scenario_id) if scenario_id else None
    
    # Run simulation
    solver = PowerFlowSolver(topology)
    result = solver.solve(scenario)
    
    # Cache result
    cache_key = f"{topology_id}_{scenario_id or 'baseline'}_{datetime.now().isoformat()}"
    state.simulation_cache[cache_key] = result
    
    return {
        "cache_key": cache_key,
        "result": result
    }

@app.post("/api/simulate/{topology_id}/degraded")
async def run_degraded_simulation(
    topology_id: str,
    ups_id: str,
    failed_modules: int = 1
):
    """Run degraded mode simulation (UPS failure)"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    topology = state.topologies[topology_id]
    simulator = DegradedModeSimulator(topology)
    
    result = simulator.simulate_ups_failure(ups_id, failed_modules)
    return result

@app.post("/api/simulate/{topology_id}/all-degraded")
async def run_all_degraded_scenarios(topology_id: str):
    """Run all possible degraded mode scenarios"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    topology = state.topologies[topology_id]
    simulator = DegradedModeSimulator(topology)
    
    results = simulator.generate_all_degraded_scenarios()
    return {
        "topology_id": topology_id,
        "scenarios_run": len(results),
        "results": results
    }


@app.post("/api/simulate/{topology_id}/time-series")
async def run_time_series_simulation(
    topology_id: str,
    scenario_id: Optional[str] = None,
    continuous_steps_threshold: int = 3
):
    """
    Run a time-series (multi-step) simulation.

    A THERMAL_OVERLOAD event is raised for an element only when it exceeds
    its constraint threshold for more than `continuous_steps_threshold`
    consecutive steps (mirrors the NEC continuous-load rule for 3+ hours).

    The scenario must have `duration_steps` > 1 and either per-load
    `time_series_profile` lists or per-rack profiles in
    `rack_time_series_profile`.
    """
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")

    topology = state.topologies[topology_id]
    scenario = state.scenarios.get(scenario_id) if scenario_id else None

    if scenario is None:
        # Default: 24-step baseline with no growth
        from models.electrical import LoadGrowthProfile
        scenario = Scenario(
            id="ts_baseline",
            name="Time-Series Baseline (24 hours)",
            growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=0),
            duration_steps=24,
        )

    ts_solver = TimeSeriesSolver(
        topology,
        continuous_steps_threshold=continuous_steps_threshold
    )
    result = ts_solver.solve(scenario)
    return result

# ============================================================================
# EXPORT ENDPOINTS
# ============================================================================

@app.get("/api/export/{cache_key}/csv")
async def export_csv(cache_key: str):
    """Export simulation results as CSV"""
    if cache_key not in state.simulation_cache:
        raise HTTPException(status_code=404, detail="Simulation results not found")
    
    result = state.simulation_cache[cache_key]
    
    # Create CSV
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Header
    writer.writerow([
        'Element ID', 'Name', 'Type', 'Bus', 'Voltage (V)',
        'Current A (A)', 'Current B (A)', 'Current C (A)',
        'Max Current (A)', 'Breaker Rating (A)', 
        'Utilization (%)', 'Imbalance (%)', 'Headroom (kW)',
        'Overloaded'
    ])
    
    # Data rows
    for elem in result['elements']:
        writer.writerow([
            elem['id'], elem['name'], elem['type'], elem['bus'],
            elem['voltage_ll'], elem['current_a'], elem['current_b'],
            elem['current_c'], elem['max_current'], elem['breaker_rating'],
            elem['utilization_percent'], elem['imbalance_percent'],
            elem['headroom_kw'], elem['is_overloaded']
        ])
    
    output.seek(0)
    
    return StreamingResponse(
        io.BytesIO(output.getvalue().encode()),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=simulation_{cache_key}.csv"}
    )

@app.get("/api/export/{cache_key}/json")
async def export_json(cache_key: str):
    """Export simulation results as JSON"""
    if cache_key not in state.simulation_cache:
        raise HTTPException(status_code=404, detail="Simulation results not found")
    
    result = state.simulation_cache[cache_key]
    return JSONResponse(content=result)

# ============================================================================
# HTML WEB INTERFACE
# ============================================================================

@app.get("/dashboard", response_class=HTMLResponse)
async def dashboard(request: Request):
    """Main dashboard page"""
    default_topo = list(state.topologies.values())[0] if state.topologies else None
    return templates.TemplateResponse("dashboard.html", {
        "request": request,
        "topology_id": default_topo.id if default_topo else "",
        "topology_name": default_topo.name if default_topo else "No Topology"
    })

@app.get("/topology-view", response_class=HTMLResponse)
async def topology_viewer(request: Request, topology_id: str = "sample_dc_001"):
    """Interactive topology visualization page"""
    if topology_id not in state.topologies:
        raise HTTPException(status_code=404, detail="Topology not found")
    
    return templates.TemplateResponse("topology_view.html", {
        "request": request,
        "topology_id": topology_id,
        "topology_name": state.topologies[topology_id].name
    })

@app.get("/scenarios-view", response_class=HTMLResponse)
async def scenarios_page(request: Request):
    """Scenario management page"""
    return templates.TemplateResponse("scenarios.html", {
        "request": request,
        "scenarios": [s.dict() for s in state.scenarios.values()]
    })