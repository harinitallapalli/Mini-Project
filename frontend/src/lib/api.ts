// API configuration
// In dev: Vite proxies /api → http://localhost:8000/api (no CORS)
// In prod: /api is served from the same origin
const isServer = typeof window === 'undefined';
const API_BASE = 'http://localhost:8000';
const WS_BASE = 'ws://localhost:8000';

export const BASE_URL = isServer ? 'http://localhost:8000/api' : '/api';

// WebSocket must be absolute (HTTP proxy can't handle WS upgrades)
const isProduction = !isServer && window.location.hostname !== 'localhost';
const WS_URL = isProduction
  ? `wss://${window.location.host}/api/ws`
  : `${WS_BASE}/api/ws`;

// REST API Calls
export async function fetchStatus() {
  const res = await fetch(`${BASE_URL}/status`);
  if (!res.ok) throw new Error('Failed to fetch status');
  return res.json();
}

export async function fetchDetections(limit: number = 100) {
  const res = await fetch(`${BASE_URL}/detections?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch detections');
  return res.json();
}

export async function fetchAlerts(limit: number = 20) {
  const res = await fetch(`${BASE_URL}/alerts?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch alerts');
  return res.json();
}

export async function fetchRisk() {
  const res = await fetch(`${BASE_URL}/risk`);
  if (!res.ok) throw new Error('Failed to fetch risk');
  return res.json();
}

export async function fetchAnalytics() {
  const res = await fetch(`${BASE_URL}/analytics`);
  if (!res.ok) throw new Error('Failed to fetch analytics');
  return res.json();
}

export async function fetchScreenshots() {
  const res = await fetch(`${BASE_URL}/screenshots`);
  if (!res.ok) throw new Error('Failed to fetch screenshots');
  return res.json();
}

export async function startMonitoring(source?: string, cameraId?: number) {
  const queryParams: string[] = [];
  if (source !== undefined) queryParams.push(`source=${source}`);
  if (cameraId !== undefined) queryParams.push(`camera_id=${cameraId}`);
  const params = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';
  const res = await fetch(`${BASE_URL}/start-monitoring${params}`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to start monitoring');
  return res.json();
}

export async function stopMonitoring() {
  const res = await fetch(`${BASE_URL}/stop-monitoring`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to stop monitoring');
  return res.json();
}

export async function uploadVideo(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${BASE_URL}/upload-video`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) throw new Error('Failed to upload video');
  return res.json();
}

export function connectWebSocket(
  onMessage: (data: any) => void,
  onError?: (error: Event) => void,
  onClose?: (event: CloseEvent) => void
): WebSocket | null {
  if (isServer) return null;
  const ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    console.log('WebSocket connected');
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      onMessage(data);
    } catch (e) {
      console.error('Failed to parse WebSocket message:', e);
    }
  };

  ws.onerror = (error) => {
    console.error('WebSocket error:', error);
    if (onError) onError(error);
  };

  ws.onclose = (event) => {
    console.log('WebSocket closed');
    if (onClose) onClose(event);
  };

  return ws;
}

export function getStreamUrl(): string {
  return `${API_BASE}/api/stream`;
}

export async function restoreDatabase() {
  const res = await fetch(`${BASE_URL}/restore-db`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to restore database');
  return res.json();
}
