# DC Power Planning

**Scenario-Based Low-Voltage Capacity Planning Tool for High-Density Data Centers**

A full-stack application (Python FastAPI + React/TypeScript) that supports electrical expansion planning in high-density data centers by identifying distribution-level constraints that may prevent safe deployment of additional rack load.

> *Can this data center safely support the proposed expansion under realistic electrical constraints — not just MW assumptions?*

---

## Architecture

```
                            ┌─────────────────┐
                            │   Utility Feed   │  11 kV / 480 V
                            │   (Main Switchgear)│
                            └────────┬─────────┘
                                     │
                    ┌────────────────┴───────────────┐
                    │                                │
              ┌─────┴─────┐                   ┌─────┴─────┐
              │  UPS-A    │                   │  UPS-B    │
              │  (N+1/2N) │                   │  (N+1/2N) │
              └─────┬─────┘                   └─────┬─────┘
                    │                                │
           ┌───────┼───────┐              ┌─────────┤
           │       │       │              │         │
      ┌────┴──┐ ┌──┴───┐ ┌──┴──┐    ┌────┴──┐ ┌───┴───┐
      │PDU-A1 │ │PDU-A2│ │PDU-A3│    │PDU-B1 │ │PDU-B2 │
      └───┬───┘ └──┬───┘ └──┬──┘    └───┬───┘ └───┬───┘
          │        │        │            │         │
      ┌───┴──┐  ┌──┴──┐  ┌──┴──┐   ┌───┴──┐  ┌───┴──┐
      │RPP-A1│  │RPP-A2│  │RPP-A3│   │RPP-B1│  │RPP-B2│
      └──┬───┘  └──┬───┘  └──┬──┘   └──┬───┘  └──┬───┘
         │         │         │          │         │
    ┌────┴────┐  ┌─┴──┐   ┌─┴──┐   ┌───┴──┐   ┌─┴──┐
    │Rack ×6-8│  │×6-8│   │×6-8│   │×6-8  │   │×6-8│
    │(GPU/HPC)│  │    │   │    │   │      │   │    │
    └─────────┘  └────┘   └────┘   └──────┘   └────┘
```

---

## Installation

```bash
# Clone and install
git clone https://github.com/MDHassanahmedmohammad/DC_power_planning.git
cd DC_power_planning
pip install -r requirements.txt
```

**Dependencies**: `fastapi`, `uvicorn`, `pydantic`, `pytest`

---

## Running the API Server

```bash
python run_server.py
# → Server starts on http://127.0.0.1:8000
```

---

## Running Tests

```bash
pytest
# or with verbose output:
pytest -v
```

---

## Using the Generator

```python
from data.realistic_dc_generator import RealisticDCGenerator, TopologyPreset

gen = RealisticDCGenerator(seed=42)

# Available presets:
for preset in TopologyPreset:
    result = gen.build(preset=preset)
    print(f"{preset.value}: {result['summary']['total_racks']} racks, "
          f"{result['summary']['total_load_kw']:.0f} kW")

# Presets: AI_HEAVY, MIXED_MODERN, LEGACY_COLO, HYPERSCALE, EDGE_DC
```

### Preset Summary

| Preset | Racks | UPS Config | Workload Mix |
|--------|-------|------------|--------------|
| `AI_HEAVY` | 72 | N+1, 750 kW × 2 | 40% GPU Train, 25% Inference, 15% HPC |
| `MIXED_MODERN` | 96 | N+1, 500 kW × 2 | 20% GPU, 15% Inference, 30% Compute |
| `LEGACY_COLO` | 240 | N, 250 kW × 2 | 50% Legacy, 30% Compute |
| `HYPERSCALE` | 576 | 2N, 1000 kW × 4 | 60% Compute, 20% Storage |
| `EDGE_DC` | 10 | N+1, 100 kW × 1 | 40% Compute, 30% Inference |

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Dashboard UI |
| `GET` | `/topology` | View current topology |
| `POST` | `/solve` | Run power flow analysis |
| `POST` | `/expand` | Expansion feasibility analysis |
| `POST` | `/scenarios` | Run scenario comparison |
| `POST` | `/generate` | Generate synthetic topology |
| `GET` | `/api/presets` | List available generator presets |

---

## Engine Capabilities

- **3-Phase Power Flow** — per-phase current calculation with PF curve
- **Harmonic-Aware Neutral** — triplen component (IEEE 519 / EPRI TR-107335)
- **Cascading Voltage Drop** — NEC Table 9 cable impedance, 5% SEMI F47 limit
- **Redundancy Classification** — Uptime Tier I–IV per component
- **STS Transfer Simulation** — inrush transient + UPS recharge modeling
- **Expansion Advisory** — incremental rack addition + rebalancing suggestions
- **Time-Series Analysis** — NEC continuous load rule over 24-hour profiles

---

## Known Limitations

1. **Single-bus STS model** — STS transfer assumes bus-level switching; breaker-level coordination is not modeled.
2. **Cable impedance** — uses NEC Table 9 resistance only; reactance is not included (more accurate for short runs < 100 ft).
3. **Harmonic interaction** — triplen model assumes 60% of THD is 3rd harmonic; higher-order harmonics (5th, 7th) are not individually modeled.
4. **Cooling constraints** — electrical capacity only; thermal / CRAH constraints are not part of the engine.
5. **Generator output** — synthetic topologies use statistical distributions; real sites may have non-standard configurations.
6. **No cost modeling** — the tool does not currently estimate CapEx/OpEx for expansion scenarios.
