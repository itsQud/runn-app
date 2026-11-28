import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getIntegration } from '../db.ts';
import { userGarminGet, type GarminConnection } from './api.ts';

// MCP server exposing one runner's Garmin data. The app uses it, and
// the runner can also add it to Claude or any MCP client with the URL + token
// shown on the Data Sources page.

const json = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const today = () => new Date().toISOString().slice(0, 10);

interface RawActivity {
  activityId: number;
  activityName: string;
  activityType?: { typeKey: string };
  startTimeLocal: string;
  distance?: number;
  duration?: number;
  averageHR?: number;
  maxHR?: number;
  averageSpeed?: number;
  calories?: number;
}

function summarize(a: RawActivity) {
  return {
    id: a.activityId,
    name: a.activityName,
    type: a.activityType?.typeKey,
    start: a.startTimeLocal,
    distanceKm: a.distance != null ? +(a.distance / 1000).toFixed(2) : undefined,
    durationMin: a.duration != null ? +(a.duration / 60).toFixed(1) : undefined,
    avgPaceMinPerKm: a.averageSpeed ? +(1000 / a.averageSpeed / 60).toFixed(2) : undefined,
    avgHr: a.averageHR,
    maxHr: a.maxHR,
    calories: a.calories,
  };
}

export function createGarminMcpServer(userId: string) {
  const storedGarminGet = <T>(path: string) => userGarminGet<T>(userId, path);
  const server = new McpServer({ name: 'runn-garmin', version: '0.1.0' });

  server.registerTool(
    'get_profile',
    { title: 'Garmin profile', description: "The connected runner's Garmin display name and full name." },
    async () => json(await storedGarminGet<unknown>('/userprofile-service/socialProfile')),
  );

  server.registerTool(
    'get_recent_activities',
    {
      title: 'Recent activities',
      description: 'Most recent Garmin activities with distance, duration, pace and heart rate.',
      inputSchema: { limit: z.number().int().min(1).max(100).default(10), type: z.string().optional().describe('e.g. "running"') },
    },
    async ({ limit, type }) => {
      const params = new URLSearchParams({ start: '0', limit: String(limit) });
      if (type) params.set('activityType', type);
      const list = await storedGarminGet<RawActivity[]>(`/activitylist-service/activities/search/activities?${params}`);
      return json(list.map(summarize));
    },
  );

  server.registerTool(
    'get_activity',
    {
      title: 'Activity details',
      description: 'Full details for one Garmin activity.',
      inputSchema: { activityId: z.number().int() },
    },
    async ({ activityId }) => json(await storedGarminGet<unknown>(`/activity-service/activity/${activityId}`)),
  );

  server.registerTool(
    'get_daily_heart_rate',
    {
      title: 'Daily heart rate',
      description: 'Resting, min and max heart rate for a day.',
      inputSchema: { date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD, defaults to today') },
    },
    async ({ date }) => {
      const name = getIntegration<GarminConnection>(userId, 'garmin')?.displayName ?? '';
      const data = await storedGarminGet<Record<string, unknown>>(
        `/wellness-service/wellness/dailyHeartRate/${encodeURIComponent(name)}?date=${date ?? today()}`,
      );
      const { restingHeartRate, minHeartRate, maxHeartRate, calendarDate } = data;
      return json({ calendarDate, restingHeartRate, minHeartRate, maxHeartRate });
    },
  );

  return server;
}
