# tests/conftest.py
"""Shared pytest fixtures for DC Power Planning test suite."""
import pytest
from data.sample_generator import (
    create_sample_topology,
    create_ai_heavy_topology,
    create_test_scenarios,
)
from models.electrical import Scenario, LoadGrowthProfile


@pytest.fixture
def sample_topology():
    """Mixed-modern topology from RealisticDCGenerator."""
    return create_sample_topology()


@pytest.fixture
def ai_heavy_topology():
    """AI-heavy topology (60% GPU racks) from RealisticDCGenerator."""
    return create_ai_heavy_topology()


@pytest.fixture
def baseline_scenario():
    """Baseline scenario — no growth, no failures."""
    return Scenario(
        id="baseline",
        name="Baseline",
        growth_profile=LoadGrowthProfile(mode='uniform', uniform_growth_percent=0),
    )


@pytest.fixture
def scenarios():
    """Full set of test scenarios from generator."""
    return create_test_scenarios()
