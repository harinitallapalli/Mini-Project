import { useEffect, useState } from 'react';
import { connectWebSocket } from '@/lib/api';

interface RiskData {
  status: 'active' | 'idle';
  risk: 'SAFE' | 'WARNING' | 'DANGER' | 'CRITICAL';
  severity: number;
  growth_rate: number;
  detections: any[];
  timestamp: string;
}

const DEFAULT_RISK: RiskData = {
  status: 'idle',
  risk: 'SAFE',
  severity: 0,
  growth_rate: 0,
  detections: [],
  timestamp: new Date().toLocaleTimeString(),
};

export function RiskStatus() {
  const [risk, setRisk] = useState<RiskData>(DEFAULT_RISK);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;

    try {
      ws = connectWebSocket(
        (data) => {
          if (data.event === 'detection_update') {
            setRisk(data.data);
          }
        },
        () => setIsConnected(false),
        () => setIsConnected(false)
      );

      const checkConnection = () => setIsConnected(ws?.readyState === WebSocket.OPEN);
      const interval = setInterval(checkConnection, 1000);

      return () => {
        clearInterval(interval);
        if (ws) ws.close();
      };
    } catch (error) {
      console.error('WebSocket connection failed:', error);
      setIsConnected(false);
    }
  }, []);

  const getRiskColor = (riskLevel: string): string => {
    switch (riskLevel) {
      case 'SAFE':
        return '#4caf50';
      case 'WARNING':
        return '#ff9800';
      case 'DANGER':
        return '#f44336';
      case 'CRITICAL':
        return '#8b0000';
      default:
        return '#666';
    }
  };

  return (
    <div className="risk-status-container">
      <div
        className="risk-card"
        style={{
          borderLeftColor: getRiskColor(risk.risk),
        }}
      >
        <div className="risk-header">
          <h2 className="risk-level" style={{ color: getRiskColor(risk.risk) }}>
            {risk.risk}
          </h2>
          <span className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
            {isConnected ? '● Online' : '● Offline'}
          </span>
        </div>

        <div className="risk-metrics">
          <div className="metric">
            <span className="metric-label">Severity</span>
            <div className="metric-value">
              <strong>{risk.severity}</strong>
              <span className="metric-unit">/100</span>
            </div>
            <div className="metric-bar">
              <div
                className="metric-bar-fill"
                style={{
                  width: `${risk.severity}%`,
                  backgroundColor: getRiskColor(risk.risk),
                }}
              />
            </div>
          </div>

          <div className="metric">
            <span className="metric-label">Growth Rate</span>
            <div className="metric-value">
              <strong>{risk.growth_rate.toFixed(1)}</strong>
              <span className="metric-unit">%</span>
            </div>
          </div>

          <div className="metric">
            <span className="metric-label">Detections</span>
            <div className="metric-value">
              <strong>{risk.detections.length}</strong>
              <span className="metric-unit">active</span>
            </div>
          </div>
        </div>

        <div className="risk-timestamp">
          Last update: {risk.timestamp}
        </div>
      </div>
    </div>
  );
}
