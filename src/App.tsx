import React from 'react';
import { Dashboard } from './components/Dashboard';
import { useTabSync } from './hooks/useTabSync';
import { useHistoryShortcuts } from './hooks/useHistoryShortcuts';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

function App() {
  useTabSync();
  useHistoryShortcuts();
  return (
    <ErrorBoundary name="Neural Workspace">
      <Dashboard />
    </ErrorBoundary>
  );
}


export default App;
