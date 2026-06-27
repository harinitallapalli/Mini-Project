import { useEffect, useState } from 'react';
import { fetchDetections } from '@/lib/api';

interface Detection {
  id: number;
  type: string;
  confidence: number;
  risk_level: string;
  severity: number;
  timestamp: string;
  screenshot_path: string;
}

export function DetectionHistory() {
  const [detections, setDetections] = useState<Detection[]>([]);
  const [filter, setFilter] = useState<'all' | 'fire' | 'smoke'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadDetections = async () => {
      try {
        setLoading(true);
        const data = await fetchDetections(200);
        setDetections(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load detections');
      } finally {
        setLoading(false);
      }
    };

    loadDetections();
    const interval = setInterval(loadDetections, 5000);
    return () => clearInterval(interval);
  }, []);

  const filtered = detections.filter(
    (d) => filter === 'all' || d.type === filter
  );

  if (loading) return <div className="loading-state">Loading history...</div>;
  if (error) return <div className="error-state">{error}</div>;

  return (
    <div className="detection-history-container">
      {/* Filters */}
      <div className="filter-controls">
        <button
          className={`filter-btn ${filter === 'all' ? 'active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({detections.length})
        </button>
        <button
          className={`filter-btn ${filter === 'fire' ? 'active' : ''}`}
          onClick={() => setFilter('fire')}
        >
          🔥 Fire ({detections.filter((d) => d.type === 'fire').length})
        </button>
        <button
          className={`filter-btn ${filter === 'smoke' ? 'active' : ''}`}
          onClick={() => setFilter('smoke')}
        >
          💨 Smoke ({detections.filter((d) => d.type === 'smoke').length})
        </button>
      </div>

      {/* Table */}
      {filtered.length > 0 ? (
        <div className="table-wrapper">
          <table className="detections-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Confidence</th>
                <th>Risk Level</th>
                <th>Severity</th>
                <th>Timestamp</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id} className={`row-${d.type}`}>
                  <td>
                    <span className={`badge badge-${d.type}`}>
                      {d.type === 'fire' ? '🔥' : '💨'} {d.type.toUpperCase()}
                    </span>
                  </td>
                  <td>{(d.confidence * 100).toFixed(1)}%</td>
                  <td>
                    <span
                      className={`badge badge-${d.risk_level.toLowerCase()}`}
                    >
                      {d.risk_level}
                    </span>
                  </td>
                  <td>
                    <div className="severity-bar">
                      <div
                        className="severity-fill"
                        style={{ width: `${d.severity}%` }}
                      />
                      <span className="severity-text">{d.severity}/100</span>
                    </div>
                  </td>
                  <td>
                    <time>
                      {new Date(d.timestamp).toLocaleString()}
                    </time>
                  </td>
                  <td>
                    {d.screenshot_path ? (
                      <a
                        href={d.screenshot_path}
                        target="_blank"
                        rel="noreferrer"
                        className="link-view"
                        title="View screenshot"
                      >
                        📷 View
                      </a>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <p>📭 No {filter !== 'all' ? filter : ''} detections found</p>
        </div>
      )}
    </div>
  );
}
