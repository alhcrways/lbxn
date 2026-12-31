import { app, powerMonitor } from 'electron';
import type { WeatherMonitorConfig } from '../shared/weatherMonitor';
import { getData, setData } from './store';
import { getWeatherComparison, getWeatherComparisons } from './weather';
import { WeatherMonitor } from './weatherMonitor';

const monitor = new WeatherMonitor({
  read: () => getData('weatherMonitor') as WeatherMonitorConfig,
  write: value => setData('weatherMonitor', value),
  fetch: getWeatherComparison,
  fetchRange: getWeatherComparisons,
});

export const weatherMonitorSettings = () => monitor.settings();
export const configureWeatherMonitor = (value: unknown) => {
  const result = monitor.configure(value);
  if (result.ok) void monitor.tick();
  return result;
};
export const weatherMonitorAlerts = (now: number) => monitor.alerts(now);
export const markWeatherAlertDelivered = (id: string) => monitor.markDelivered(id);

export function startWeatherMonitor() {
  const resume = () => { void monitor.tick(); };
  powerMonitor.on('resume', resume);
  const startup = setTimeout(() => { void monitor.tick(); }, 3_000);
  const interval = setInterval(() => { void monitor.tick(); }, 60_000);
  startup.unref();
  interval.unref();
  app.once('will-quit', () => { clearTimeout(startup); clearInterval(interval); powerMonitor.off('resume', resume); });
}
