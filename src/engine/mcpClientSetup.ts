export const LOCAL_MCP_CLIENTS = [
  { id: 'codex', label: 'Codex' },
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'claude-desktop', label: 'Claude Desktop' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'gemini-cli', label: 'Gemini CLI' },
  { id: 'curl', label: 'cURL' },
] as const;

export const CHAT_MCP_SERVICES = [
  {
    id: 'chatgpt-chat', label: 'ChatGPT web',
    text: 'ChatGPT web uses remote MCP plugins. It cannot directly reach this computer’s localhost. Supported workspaces can use Secure MCP Tunnel or a reachable HTTPS endpoint with compatible authentication. For this local bridge, use Codex on this computer.',
    url: 'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',
  },
  {
    id: 'claude-chat', label: 'Claude web',
    text: 'Claude web connects through Anthropic’s cloud. Local Studio URLs are unavailable there. Use Claude Desktop with a local adapter, or configure a supported remote connector for a separately reachable server.',
    url: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'gemini-chat', label: 'Gemini chat',
    text: 'Eligible personal Google accounts can add custom connected apps in Gemini web. Availability and authentication requirements apply. Direct access to Studio’s local endpoint has not been verified. Antigravity is the local setup option.',
    url: 'https://support.google.com/gemini/answer/17209137',
  },
] as const;

export type LocalMcpClient = typeof LOCAL_MCP_CLIENTS[number]['id'];
export type ChatMcpService = typeof CHAT_MCP_SERVICES[number]['id'];

export function getLocalMcpSetup(client: LocalMcpClient, endpoint: string, token: string, windows: boolean) {
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  const header = 'Bearer ' + token;
  const servers = (value: unknown) => json({ mcpServers: { 'easy-3d-studio': value } });
  switch (client) {
    case 'codex':
      return {
        filename: '~/.codex/config.toml',
        instructions: 'Add this section to your user config, then restart the local Codex session. In the desktop app you can also add a Streamable HTTP server under Settings → MCP servers. This snippet contains your token; keep it private.',
        code: '[mcp_servers.easy-3d-studio]\nurl = ' + JSON.stringify(endpoint) + '\nhttp_headers = { Authorization = ' + JSON.stringify(header) + ' }',
      };
    case 'claude-code':
      return {
        filename: 'Claude Code · PowerShell or terminal',
        instructions: 'Run this command in your terminal to add a user-scoped server. Restart Claude Code or check /mcp. The command contains a secret token.',
        code: 'claude mcp add --transport http --scope user easy-3d-studio ' + JSON.stringify(endpoint) + ' --header ' + JSON.stringify('Authorization: ' + header),
      };
    case 'claude-desktop':
      return {
        filename: 'claude_desktop_config.json',
        instructions: 'Merge this entry into Claude Desktop’s local MCP configuration and restart Claude Desktop. The mcp-remote adapter requires Node.js and npx. Keep the token private.',
        code: servers(windows
          ? { command: 'cmd', args: ['/c', 'npx', '-y', 'mcp-remote', endpoint, '--header', 'Authorization: ' + header] }
          : { command: 'npx', args: ['-y', 'mcp-remote', endpoint, '--header', 'Authorization: ' + header] }),
      };
    case 'antigravity':
      return {
        filename: '~/.gemini/config/mcp_config.json',
        instructions: 'Use Install Antigravity Plugin below (Windows Desktop), run the agy CLI command, or merge this JSON into ~/.gemini/config/mcp_config.json (%USERPROFILE%\\.gemini\\config\\mcp_config.json on Windows). Antigravity has no manual Refresh button: new plugins work on your next chat turn, and restarting Antigravity updates the Plugins sidebar.',
        code: servers({ serverUrl: endpoint, headers: { Authorization: header } }),
      };
    case 'cursor':
      return {
        filename: '~/.cursor/mcp.json',
        instructions: 'Merge this entry into Cursor’s MCP configuration, then reload the MCP server.',
        code: servers({ url: endpoint, headers: { Authorization: header } }),
      };
    case 'gemini-cli':
      return {
        filename: '~/.gemini/settings.json',
        instructions: 'Merge this entry into Gemini CLI settings and restart the CLI. Antigravity uses its own configuration.',
        code: servers({ httpUrl: endpoint, headers: { Authorization: header } }),
      };
    case 'curl':
      return {
        filename: 'cURL · HTTP diagnostic',
        instructions: 'This checks the endpoint from a terminal. It does not configure an AI client. Use curl.exe in Windows PowerShell.',
        code: 'curl' + (windows ? '.exe' : '') + ' -X POST ' + JSON.stringify(endpoint) +
          ' -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream"' +
          ' -H ' + JSON.stringify('Authorization: ' + header) +
          ' -d \'{"jsonrpc":"2.0","id":1,"method":"tools/list"}\'',
      };
  }
}

export function getAntigravityCliCommand(endpoint: string, token: string): string {
  return `agy mcp add --type http --header "Authorization: Bearer ${token}" easy-3d-studio ${endpoint}`;
}
