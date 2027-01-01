# Easy 3D Studio Antigravity Plugin

Connects Google Antigravity to a local **Easy 3D Studio** instance over MCP (`http://127.0.0.1:31860/mcp`) for building, modifying, combining, hollowing, embossing, and arranging 3D-printable models in millimeters.

## Setup

1. Install this plugin in Antigravity (via **Marketplace**, or `agy plugin install ./antigravity-plugin`).
2. Open **Easy 3D Studio** and go to **Edit → Settings → MCP Agent Bridge**.
3. Click **Copy** next to **Bearer Auth Token** (copies the raw token without `Bearer `).
4. In Antigravity, open **Plugins → Installed → Easy 3D Studio**, paste your token into **`EASY3D_TOKEN`**, and enable the plugin.

> **Tip for Easy 3D Studio Desktop users:** You can also click **Install Antigravity Plugin** directly inside **Edit → Settings → MCP Agent Bridge → Antigravity** to skip copying/pasting the token.

## Marketplace Validation

```bash
agy plugin validate --strict ./antigravity-plugin
```
