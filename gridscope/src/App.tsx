// src/App.tsx
import { useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import { Layout } from './app/components/Layout';
import UploadPage from './app/pages/UploadPage';
import NetworkPage from './app/pages/NetworkPage';
import SimulationPage from './app/pages/SimulationPage';
import ReportPage from './app/pages/ReportPage';
import type { DcComponent } from './app/lib/types';
import { mockComponents } from './app/data/mockData';

export default function App() {
  // Global component state — set by Upload, read by all downstream pages
  const [components, setComponents] = useState<DcComponent[]>(mockComponents);
  const [simulatedComponents, setSimulatedComponents] = useState<DcComponent[]>(mockComponents);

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
      </Routes>
    </Layout>
  );
}
