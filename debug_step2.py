# debug_step2.py
print("=" * 60)
print("DEBUG: Step-by-step power flow")
print("=" * 60)

from data.sample_generator import create_sample_topology
from engine.power_flow import PowerFlowSolver

# Create topology
topology = create_sample_topology()
print(f"\n1. Topology created: {topology.name}")
print(f"   Root ID: {topology.root_id}")

# Check racks
print(f"\n2. Racks found: {len(topology.get_racks())}")
for rack in topology.get_racks():
    print(f"   - {rack.name}: {len(rack.it_loads)} loads")

# Check if root has children
root = topology.elements.get(topology.root_id)
print(f"\n3. Root element: {root.name}")
print(f"   Root children: {root.children_ids}")

# Check UPS children
for ups_id in root.children_ids:
    ups = topology.elements.get(ups_id)
    print(f"\n   UPS {ups.name} children: {ups.children_ids}")
    for sw_id in ups.children_ids:
        sw = topology.elements.get(sw_id)
        print(f"      Switchgear {sw.name} children: {sw.children_ids}")

# Run solver step by step
print(f"\n4. Running solver...")
solver = PowerFlowSolver(topology)

# Step 1: Calculate rack currents
print(f"\n5. Calculating rack currents...")
solver._calculate_rack_currents(topology, None)

for rack in topology.get_racks():
    print(f"   {rack.name}: A={rack.currents.a:.2f}A, B={rack.currents.b:.2f}A, C={rack.currents.c:.2f}A")

# Step 2: Propagate upward
print(f"\n6. Propagating upward...")
solver._propagate_upward(topology)

# Check results
print(f"\n7. Checking results...")
for elem_id in ["util_01", "ups_a", "ups_b"]:
    elem = topology.elements.get(elem_id)
    print(f"   {elem.name}: A={elem.currents.a:.2f}A, B={elem.currents.b:.2f}A, C={elem.currents.c:.2f}A")

print(f"\n{'='*60}")
print("DEBUG COMPLETE")
print(f"{'='*60}")