# engine/time_series_solver.py
"""
TimeSeriesSolver — wraps PowerFlowSolver to simulate load variation over time.

Typical use-case: a 24-hour LLM training workload where GPU racks cycle between
60 % idle power and 100 % active power every few hours.  The solver runs one
steady-state solution per timestep, accumulates per-element statistics, and
applies the NEC "continuous load" rule: an element is only flagged as a
THERMAL_OVERLOAD if it exceeds its constraint threshold for *more than*
`continuous_steps_threshold` consecutive steps (default = 3, i.e. > 3 hours
when steps represent hours).
"""

from typing import Dict, List, Optional
import copy

from models.electrical import (
    ElectricalTopology, Rack, ITLoad, Scenario, PhaseCurrents
)
from engine.power_flow import PowerFlowSolver


class TimeSeriesSolver:
    """
    Cascades the PowerFlowSolver over `scenario.duration_steps` time steps.

    Parameters
    ----------
    topology : ElectricalTopology
        The base (unmodified) topology.
    continuous_steps_threshold : int
        Minimum consecutive overloaded steps before a THERMAL_OVERLOAD is
        raised (mirrors the NEC 3-hour continuous-load rule when steps = hours).
    """

    def __init__(
        self,
        topology: ElectricalTopology,
        continuous_steps_threshold: int = 3,
    ) -> None:
        self.topology = topology
        self.continuous_steps_threshold = continuous_steps_threshold

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def solve(self, scenario: Scenario) -> Dict:
        """
        Run a full time-series simulation.

        Returns a comprehensive result dict with:
        - per-step snapshots
        - per-element peak & average utilisation
        - thermal overload events (elements that exceeded limits for >= N steps)
        - a final summary
        """
        steps = scenario.duration_steps
        per_step_results: List[Dict] = []

        # element_id -> list of utilisation % per step
        utilization_history: Dict[str, List[float]] = {}
        # element_id -> consecutive overloaded counter at current position
        consecutive_overload: Dict[str, int] = {}
        # element_id -> list of THERMAL_OVERLOAD event dicts
        thermal_events: Dict[str, List[Dict]] = {}

        for step in range(steps):
            # Build a topology snapshot for this step, adjusting kW loads
            snap = self._build_step_topology(scenario, step)

            # Use baseline scenario settings (thresholds, failed UPS, etc.)
            # but pass None so PowerFlowSolver doesn't re-apply growth
            snap_scenario = Scenario(
                id=f"{scenario.id}_step{step}",
                name=f"{scenario.name} – step {step}",
                failed_ups_modules=scenario.failed_ups_modules,
                disabled_elements=scenario.disabled_elements,
                imbalance_threshold=scenario.imbalance_threshold,
                overload_threshold=scenario.overload_threshold,
            )

            solver = PowerFlowSolver(snap)
            step_result = solver.solve(snap_scenario)

            per_step_results.append({
                "step": step,
                "violations": step_result["violations"],
                "warnings": step_result["warnings"],
                "elements": step_result["elements"],
            })

            # Accumulate utilisation history & consecutive-overload counters
            for elem_data in step_result["elements"]:
                eid = elem_data["id"]
                util = elem_data["utilization_percent"]
                overloaded = elem_data["is_overloaded"]

                utilization_history.setdefault(eid, []).append(util)

                # Track consecutive overload steps
                if overloaded:
                    consecutive_overload[eid] = consecutive_overload.get(eid, 0) + 1
                else:
                    consecutive_overload[eid] = 0

                # Raise thermal overload once threshold is exceeded
                count = consecutive_overload.get(eid, 0)
                if count == self.continuous_steps_threshold + 1:
                    thermal_events.setdefault(eid, []).append({
                        "element_id": eid,
                        "element_name": elem_data["name"],
                        "element_type": elem_data["type"],
                        "type": "THERMAL_OVERLOAD",
                        "severity": "CRITICAL",
                        "step_triggered": step,
                        "consecutive_steps": count,
                        "peak_utilization": max(
                            utilization_history[eid][-count:]
                        ),
                        "message": (
                            f"{elem_data['name']} thermal overload: "
                            f"exceeded {scenario.overload_threshold:.0f}% "
                            f"for {count} consecutive steps "
                            f"(started at step {step - count + 1})"
                        ),
                    })

        # -----------------------------------------------------------------
        # Build summary statistics
        # -----------------------------------------------------------------
        element_summary = []
        for eid, utils in utilization_history.items():
            element_summary.append({
                "element_id": eid,
                "peak_utilization": round(max(utils), 2),
                "avg_utilization": round(sum(utils) / len(utils), 2),
                "steps_overloaded": sum(
                    1 for u in utils if u > scenario.overload_threshold
                ),
                "thermal_overload_events": len(thermal_events.get(eid, [])),
            })

        element_summary.sort(key=lambda x: x["peak_utilization"], reverse=True)

        all_thermal_events = [
            ev for events in thermal_events.values() for ev in events
        ]

        return {
            "topology_id": self.topology.id,
            "topology_name": self.topology.name,
            "scenario_id": scenario.id,
            "scenario_name": scenario.name,
            "duration_steps": steps,
            "continuous_steps_threshold": self.continuous_steps_threshold,
            "per_step_results": per_step_results,
            "element_summary": element_summary,
            "thermal_overload_events": all_thermal_events,
            "summary": {
                "total_steps": steps,
                "total_thermal_overloads": len(all_thermal_events),
                "elements_ever_overloaded": sum(
                    1 for e in element_summary if e["steps_overloaded"] > 0
                ),
                "worst_element": element_summary[0] if element_summary else None,
            },
        }

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _build_step_topology(
        self, scenario: Scenario, step: int
    ) -> ElectricalTopology:
        """
        Return a deep copy of the topology with every IT load kW value
        adjusted to its time-series value at *step*.
        """
        snap = self.topology.deep_copy()

        for elem in snap.elements.values():
            if not isinstance(elem, Rack) or not elem.is_active:
                continue

            rack_profile = scenario.rack_time_series_profile.get(elem.id)

            for load in elem.it_loads:
                # Per-load profile wins; fall back to per-rack profile
                if load.time_series_profile:
                    load.kw = load.kw_at_step(step)
                elif rack_profile:
                    mult = (
                        rack_profile[step]
                        if step < len(rack_profile)
                        else rack_profile[-1]
                    )
                    load.kw = load.kw * mult

            elem.distribute_load_to_phases()

        # Apply failed UPS modules from scenario
        for ups_id, failed_count in scenario.failed_ups_modules.items():
            ups = snap.ups_systems.get(ups_id)
            if ups:
                ups.is_active = ups.get_degraded_capacity_kw(failed_count) > 0

        for elem_id in scenario.disabled_elements:
            elem = snap.elements.get(elem_id)
            if elem:
                elem.is_active = False

        return snap
