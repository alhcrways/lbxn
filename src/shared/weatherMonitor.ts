export type WeatherAlert = { id: string; dueAt: number; expiresAt: number; title: string; detail: string };

export type WeatherMonitorConfig = {
  enabled: boolean;
  location: string;
  time: string;
  threshold: number;
  lastCheckedDay?: string;
  nextCheckDay?: string;
  lastSummary?: string;
  pending?: WeatherAlert;
  pendingAlerts?: WeatherAlert[];
};

export const DEFAULT_WEATHER_MONITOR: WeatherMonitorConfig = {
  enabled: false, location: '', time: '08:00', threshold: 4,
};
