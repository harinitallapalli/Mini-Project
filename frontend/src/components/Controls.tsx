import { useState } from 'react';
import { startMonitoring, stopMonitoring } from '@/lib/api';

export function Controls() {
  const [monitoring, setMonitoring] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async () => {
    try {
      setLoading(true);
      setError(null);
      await startMonitoring();
      setMonitoring(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start monitoring');
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    try {
      setLoading(true);
      setError(null);
      await stopMonitoring();
      setMonitoring(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop monitoring');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="controls-panel">
      {error && <div className="error-message">{error}</div>}

      <div className="control-buttons">
        <button
          onClick={handleStart}
          disabled={monitoring || loading}
          className={`btn btn-start ${monitoring ? 'disabled' : ''}`}
          title="Start monitoring camera feed"
        >
          {loading && monitoring === false ? '⏳ Starting...' : '▶ Start Monitoring'}
        </button>

        <button
          onClick={handleStop}
          disabled={!monitoring || loading}
          className={`btn btn-stop ${!monitoring ? 'disabled' : ''}`}
          title="Stop monitoring"
        >
          {loading && monitoring === true ? '⏳ Stopping...' : '⏹ Stop Monitoring'}
        </button>
      </div>

      <div className="control-status">
        <span className={`status-badge ${monitoring ? 'active' : 'inactive'}`}>
          {monitoring ? '🔴 LIVE' : '⚪ OFFLINE'}
        </span>
      </div>
    </div>
  );
}
