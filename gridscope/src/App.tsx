// src/App.tsx
import { useState, useEffect } from 'react';
import { Routes, Route } from 'react-router-dom';
import { Layout } from './app/components/Layout';
import UploadPage from './app/pages/UploadPage';
import NetworkPage from './app/pages/NetworkPage';
import SimulationPage from './app/pages/SimulationPage';
import ReportPage from './app/pages/ReportPage';
import SettingsPage from './app/pages/SettingsPage';
import type { DcComponent } from './app/lib/types';
import type { SitePolicy } from './app/lib/policyConfig';
import { DEFAULT_POLICY } from './app/lib/policyConfig';
import { mockComponents } from './app/data/mockData';

function loadPolicy(): SitePolicy {
  try {
    const stored = localStorage.getItem('gridscope-policy');
    if (stored) return { ...DEFAULT_POLICY, ...JSON.parse(stored) };
  } catch {}
  return { ...DEFAULT_POLICY };
}

export default function App() {
  // Global component state — set by Upload, read by all downstream pages
  const [components, setComponents] = useState<DcComponent[]>(mockComponents);
  const [simulatedComponents, setSimulatedComponents] = useState<DcComponent[]>(mockComponents);
  const [policy, setPolicy] = useState<SitePolicy>(loadPolicy);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<UploadPage onDataLoaded={setComponents} />} />
        <Route path="/network" element={<NetworkPage components={components} />} />
        <Route
          path="/simulation"
          element={
            <SimulationPage
              components={components}
              onScenarioChange={setSimulatedComponents}
            />
          }
        />
        <Route path="/report" element={<ReportPage components={simulatedComponents} />} />
        <Route path="/settings" element={<SettingsPage policy={policy} onPolicyChange={setPolicy} />} />
      </Routes>
    </Layout>
  );
}
