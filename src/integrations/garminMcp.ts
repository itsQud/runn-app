import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { t } from '../i18n/i18n';

// Garmin has no public OAuth for individual athletes, so the app talks to a
// Garmin MCP server that the runner runs (or hosts) themselves. That server
// holds the Garmin Connect login; this app only ever sees the MCP endpoint
// and an optional bearer token for it.

export interface GarminMcpConfig {
  serverUrl: string;
  authToken?: string;
}

export interface GarminMcpInfo {
  serverName: string;
  serverVersion: string;
  tools: string[];
}

function buildTransport({ serverUrl, authToken }: GarminMcpConfig) {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return new StreamableHTTPClientTransport(new URL(serverUrl), { requestInit: { headers } });
}

/** Connects to the MCP server, lists its tools, then closes the session. */
export async function probeGarminMcp(config: GarminMcpConfig): Promise<GarminMcpInfo> {
  const client = new Client({ name: 'runn-app', version: '0.1.0' });
  try {
    await client.connect(buildTransport(config));
    const server = client.getServerVersion();
    const { tools } = await client.listTools();
    return {
      serverName: server?.name ?? 'MCP server',
      serverVersion: server?.version ?? '',
      tools: tools.map((t) => t.name),
    };
  } finally {
    await client.close().catch(() => {});
  }
}

export function describeMcpError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return t('Could not reach the MCP server. Check the URL, that it is running with HTTP transport, and that it allows requests from this site (CORS).');
  }
  if (/401|403|unauthori[sz]ed|forbidden/i.test(message)) {
    return t('The MCP server rejected the token.');
  }
  return message;
}
