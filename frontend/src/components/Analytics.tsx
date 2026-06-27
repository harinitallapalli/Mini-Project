import { useEffect, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { fetchAnalytics } from '@/lib/api';

interface AnalyticsData {
  totals: {
    total: number;
    fire: number;
    smoke: number;
    today: number;
    week: number;
    month: number;
    avgSeverity: number;
    maxGrowthRate: number;
    criticalAlertsCount: number;
    avgConfidence: number;
    peakHour: string;
    topCamera: string;
  };
  timeSeries: Array<{ date: string; fire: number; smoke: number; growth: number }>;
}

const COLORS = {
  fire: '#f44336',
  smoke: '#ff9800',
  severity: '#e64a19',
};

export function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setLoading(true);
        const analyticsData = await fetchAnalytics();
        setData(analyticsData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load analytics');
      } finally {
        setLoading(false);
      }
    };

    loadAnalytics();
    const interval = setInterval(loadAnalytics, 10000); // Refresh every 10s
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div className="loading-state">Loading analytics...</div>;
  if (error) return <div className="error-state">{error}</div>;
  if (!data) return <div className="error-state">No data available</div>;

  const totals = data.totals || { total: 0, fire: 0, smoke: 0, avgSeverity: 0 };

  const detectionBreakdown = [
    { name: 'Fire', value: totals.fire, fill: COLORS.fire },
    { name: 'Smoke', value: totals.smoke, fill: COLORS.smoke },
  ];

  // Map timeSeries to chart format
  const trendData = data.timeSeries.map((t) => ({
    timestamp: t.date,
    severity: t.growth, // use growth or maps severity
    fire: t.fire,
    smoke: t.smoke
  }));

  return (
    <div className="analytics-container">
      {/* Stats Grid */}
      <div className="stats-grid">
        <StatCard
          title="Total Detections"
          value={totals.total}
          icon="📊"
        />
        <StatCard
          title="Fire Events"
          value={totals.fire}
          icon="🔥"
          color="danger"
        />
        <StatCard
          title="Smoke Events"
          value={totals.smoke}
          icon="💨"
          color="warning"
        />
        <StatCard
          title="Avg Severity"
          value={totals.avgSeverity.toFixed(1)}
          unit="/100"
          icon="⚠️"
        />
      </div>

      {/* Charts */}
      <div className="charts-grid">
        {/* Severity Trend */}
        <div className="chart-card">
          <h3>Severity Trend (Growth Rates)</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="timestamp"
                style={{ fontSize: '12px' }}
              />
              <YAxis style={{ fontSize: '12px' }} />
              <Tooltip
                formatter={(value: any) => typeof value === 'number' ? value.toFixed(1) : value}
                contentStyle={{
                  backgroundColor: '#f5f5f5',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                }}
              />
              <Line
                type="monotone"
                dataKey="severity"
                stroke={COLORS.severity}
                dot={false}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Detection Breakdown */}
        <div className="chart-card">
          <h3>Detection Breakdown</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={detectionBreakdown}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" style={{ fontSize: '12px' }} />
              <YAxis style={{ fontSize: '12px' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#f5f5f5',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                }}
              />
              <Bar dataKey="value" fill={COLORS.fire} radius={[8, 8, 0, 0]}>
                {detectionBreakdown.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie Chart */}
        <div className="chart-card">
          <h3>Event Distribution</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={detectionBreakdown}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, value, percent }) =>
                  `${name} ${value} (${(percent * 100).toFixed(0)}%)`
                }
                outerRadius={80}
                fill="#8884d8"
                dataKey="value"
              >
                {detectionBreakdown.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.fill} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  unit = '',
  icon = '',
  color = 'default',
}: {
  title: string;
  value: string | number;
  unit?: string;
  icon?: string;
  color?: 'default' | 'danger' | 'warning';
}) {
  return (
    <div className={`stat-card stat-${color}`}>
      {icon && <span className="stat-icon">{icon}</span>}
      <p className="stat-title">{title}</p>
      <p className="stat-value">
        {value}
        {unit && <span className="stat-unit">{unit}</span>}
      </p>
    </div>
  );
}
