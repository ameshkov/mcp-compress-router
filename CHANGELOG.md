# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [v4.0.3] - 2026-12-04

### Fixed

- Fixed router startup aborting on Windows when creating the
  cross-process lock file or renaming `credentials.json` hits a
  transient `EPERM`, `EACCES`, or `EBUSY` (a name that is still being
  deleted, or a file a scanner holds open for a moment): both now retry
  instead of failing. A refusal that outlives a short settle window
  still fails with its own error, so a store that cannot be written is
  reported instead of stalling startup. A failed write of the cached
  auth requirement is logged and skipped, since that cache only feeds
  the `list` command and must not take every downstream server down
  with it.

## [v4.0.2] - 2026-11-10

### Fixed

- Fixed OAuth `login` and token refresh keeping a dynamic client
  registration the provider no longer recognizes: a token request
  rejected with `invalid_client` now discards the stored registration,
  so the next `login` succeeds with a working client registration. Run
  `logout` and then `login` when the provider rejects the client on the
  authorization page, which the router cannot observe.
- Corrected the `logout` help and reference documentation: it removes
  stored credentials locally and does not revoke tokens at the
  authorization server.

## [v4.0.1] - 2026-11-06

### Fixed

- Fixed OAuth token refresh failing permanently when the provider
  expires the dynamic client registration. The router now treats a
  stored registration whose `client_secret_expires_at` has passed as
  absent. `login` then registers a new client instead of reusing the
  dead registration, and a token refresh no longer sends a request that
  the provider rejects with `invalid_client` (for example, "Client
  secret has expired").

## [v4.0.0] - 2026-10-10

### Added

- Added a per-server `timeout` block to `mcp.json`
  (`{ "startup": <ms>, "execution": <ms> }`). `startup` bounds the
  discovery phase (stdio spawn, HTTP connect fetch, `initialize`,
  `tools/list`, token refresh) and `execution` caps each `invoke_tool`
  call; both keys are optional positive integers, omitted keys fall
  back to the environment variables and built-in defaults, and a
  per-server value wins over the environment.
- Added `MCP_COMPRESS_ROUTER_EXECUTION_TIMEOUT_MS` (default `3600000`,
  1 hour) to override the per-call tool execution budget globally. It
  replaces the MCP SDK's 60 s default, so long-running tools are no
  longer cut short; a call that exceeds the budget fails with an error
  naming the tool, the server, and the budget, and is never retried.

### Changed

- The default startup budget is now 30 seconds (was 10 seconds),
  matching the startup budget most MCP hosts allow for initialization.
  The value is configurable per server with `timeout.startup`.

### Removed

- **Breaking:** removed `MCP_COMPRESS_ROUTER_DOWNSTREAM_TIMEOUT_MS`;
  the variable is no longer read. Rename it to
  `MCP_COMPRESS_ROUTER_STARTUP_TIMEOUT_MS` in any setup that uses it.

## [v3.2.1] - 2026-10-04

### Fixed

- Fixed the `remove` command documentation, which stated that stored
  credentials are left intact; the command deletes them.
- Changed the `remove` command to delete a server's stored OAuth
  credentials before rewriting `mcp.json`: a failed credentials cleanup
  now leaves the server configured and the command retryable instead
  of removing the server while its credentials remain on disk.
- Fixed concurrent router instances and CLI commands racing on the
  shared `credentials.json`. Credential writes are now a locked,
  fresh read-modify-write, so a token refresh that lands while an auth
  probe is in flight is merged instead of being overwritten by the
  probe's stale snapshot, and parallel writers no longer lose each
  other's entries. Proactive token refresh is serialized across
  processes (a rotating refresh token is redeemed once, not once per
  instance), and a refresh that fails because another instance already
  won no longer clears the winner's freshly stored tokens.
- Fixed runtime 401 responses to adopt a token another process stored,
  refresh at most once under the cross-process lock, and back off when
  the token is rejected again or a coordinated refresh fails with no
  concurrently stored token to adopt, so concurrent router instances no
  longer invalidate each other's access tokens in a refresh storm.
- Fixed OAuth `login` on Windows: the authorization URL is now handed
  to the protocol handler directly instead of through `cmd.exe`, which
  treated the URL's `&` separators as command separators and opened a
  truncated URL.

### Security

- Bound stored OAuth client registrations and tokens to the downstream
  server URL and, when known, the authorization server issuer. A
  credentials entry left over from a removed or renamed server is no
  longer reused for a different URL, and proactive refresh and `list`
  treat such an entry as absent. Entries written before this release
  carry no URL and are adopted once, then bound on the next write.

## [v3.2.0] - 2026-10-04

### Added

- Added the `oauth.clientName` and `oauth.clientUri` server fields, and
  the `--client-name` / `--client-uri` flags on `add` (persisted to the
  config) and `login` (one-run override), so the router can present a
  specific client identity during OAuth dynamic client registration.
  Providers that allowlist client identities, such as Figma, now accept
  the registration when it uses an approved identity. `login`
  re-registers automatically when a stored registration echoes an
  identity that no longer matches the configured value.
- The Figma guide now documents dynamic client registration with an
  allowlisted identity next to the pre-registered-client path.

### Fixed

- Fixed OAuth configuration error messages to name the server without a
  stray double quote (for example, `Server "figma" oauth.callbackPort`
  instead of `Server "figma"" oauth.callbackPort`).

## [v3.1.0] - 2026-10-03

### Added

- Added `--no-browser` to `login` and `add`: the authorization URL is
  printed and the login accepts a pasted redirect URL or authorization
  code from stdin, so OAuth works in containers, over SSH, and in other
  environments where a loopback browser redirect cannot reach the
  router. Without an interactive terminal the flow keeps waiting for
  the callback as before.
- `login` now always prints the authorization URL before opening the
  browser, so it can be copied to another device.

### Fixed

- Fixed OAuth `login` to surface a failed browser launch instead of
  swallowing the error and failing later with a timeout; when stdin is
  interactive, the flow falls back to the paste prompt.

## [v3.0.1] - 2026-10-03

### Changed

- The OAuth `login` callback pages shown in the browser now render as a
  simple styled card with a success or error icon and the
  `mcp-compress-router` name, and the failure page shows the
  authorization server's `error_description` when it provides one.

### Fixed

- Fixed OAuth `login` and proactive token refresh to send the RFC 8707
  `resource` parameter derived from the server's Protected Resource
  Metadata, so providers that bind tokens to a specific MCP server and
  reject requests without a matching resource (for example, with
  `invalid_target`) accept the authorization request. Servers that
  publish no protected resource metadata are unchanged: no `resource`
  parameter is sent.

## [v3.0.0] - 2026-09-30

### Changed

- The OAuth loopback redirect URI now uses `127.0.0.1` instead of
  `localhost`; pre-registered clients must register
  `http://127.0.0.1/mcp-compress-router/oauth-callback` (any port).
- OAuth dynamic client registration now registers that portless loopback
  redirect URI instead of the ephemeral callback port; a stored
  registration for a different host (such as legacy `localhost`) is
  replaced on the next `login`.
- Dynamic client registration now declares `application_type: "native"`.

### Fixed

- Fixed OAuth login to ignore callbacks that do not echo the generated
  `state` or that carry a mismatched RFC 9207 `iss`, instead of aborting
  the login. The advertised `iss` support flag is read from the raw
  metadata document, so it also covers authorization servers discovered
  through OpenID Connect discovery, and the OAuth error text shown on
  the callback page is now HTML-escaped.

## [v2.0.0] - 2026-09-27

### Added

- Added a list mode to `get_tool_schema`: calling it with just a server
  name (or with an empty `tools` array) returns the server's tools and
  their argument signatures as text, plus a hint to request the full
  JSON schema by tool name. The `tools` parameter is now optional; the
  explicit `tools: [...]` path and its JSON response are unchanged.
- Added a canary release channel: every push to `master` publishes
  `<version>-canary.<sha>` to the `canary` npm dist-tag
  (`npx mcp-compress-router@canary`). Canary builds never touch
  `latest`, and stable `v*` releases are unaffected.

### Changed

- **Breaking:** the `add` command now requires `--description`, a short
  (1-2 sentences at most) description of the MCP server so the model can
  tell what the server is and why it could need it. Descriptions are
  normalized to a single line (trimmed, with interior whitespace
  collapsed to single spaces) both when `add` writes them and when the
  config is loaded. Config loading stays backward compatible: a
  hand-edited or older entry without a `description` still loads, and the
  compact catalog simply omits the description after the tool count for
  that server.
- The `get_tool_schema` catalog is now always compact: every server that
  advertises tools renders as a single `- name (N tools) - description`
  bullet, a degraded server adds an indented status line below its
  bullet, and the catalog closes with a list-mode hint naming the first
  advertised server. Servers without tools are not advertised at all,
  and tool names, argument signatures, and tool descriptions never
  appear in the catalog — the list mode and the schema results return
  them. Server descriptions render in full, so a long `--description`
  can still exceed Claude Code's 2048-character tool-description cap and
  be truncated by the client.

### Removed

- **Breaking:** removed the per-server `compressionLevel` setting and
  its CLI surface: the `--compression-level` flag of `add`, the
  `Compression` column of the `list` table, and the `compressionLevel`
  line of `get` are gone. Existing configs keep working — the field is
  ignored, including values that previously failed validation — and the
  catalog is always compact, so nothing needs to be configured to keep
  it small.

### Fixed

- Fixed the authentication guidance for an unauthenticated server: the
  catalog status line and the `invoke_tool` guided error now tell the
  agent to have the user run `npx mcp-compress-router login <server>`
  and complete the browser authorization, and never to run the command
  itself (it waits for an interactive authorization an agent cannot
  complete).
- Corrected the documented Claude Code tool-description limit from 2000
  to 2048 characters (measured on the pinned `2.1.278` build).
- Corrected the documented variable expansion scope: `${VAR}` and
  `${VAR:-default}` are expanded in `command`, `args`, `env`, `url`,
  `headers`, and the `oauth` string fields only — `description`,
  `allowedTools`, and `disabledTools` are used literally.
- Corrected the commented timeout values in `.env.example` to the code
  defaults (`MCP_COMPRESS_ROUTER_DOWNSTREAM_TIMEOUT_MS=10000` and
  `MCP_COMPRESS_ROUTER_AUTH_DISCOVERY_TIMEOUT_MS=5000`); they had been
  stale since the defaults changed in v1.5.6.

### Internal

- Added a manual QA stack (`qa/`) with a scripted mock LLM, mock MCP
  servers, and hermetic runners for opencode, GitHub Copilot CLI, Claude
  Code, and Codex CLI, including opt-in real-LLM plans.
- Added a Docker-based benchmark harness (`bench/`) that runs the same
  task through Claude Code (with Tool Search on and off), Codex CLI,
  GitHub Copilot CLI, and OpenCode (V1 and V2) with and without the
  router and reports the token and cost deltas.
- Restructured the documentation into a README landing page plus
  guides, reference, and explanation pages, and refreshed the README
  benchmark table with the measured per-agent token and cost savings.
- Documented in the README that newer coding agents defer MCP tool
  definitions natively, so a single newer agent may not need the router
  for token savings, while the multi-agent management benefit remains.

## [v1.6.4] - 2026-09-10

### Fixed

- Downstream stdio servers are now terminated as complete process trees
  on shutdown. The MCP SDK only signals the process it spawned directly,
  so wrapper commands such as `npx`/`npm exec` left the actual MCP server
  (a grandchild holding the inherited stdio pipes) alive as an orphan
  when the router exited. The new `killProcessTree` utility resolves the
  descendants from a `ps` snapshot and sends SIGTERM followed by SIGKILL
  to survivors (on Windows it uses `taskkill /T /F`).
- Stdio transport close is now cached and awaited: the fire-and-forget
  close that the MCP SDK starts after a failed `initialize` can no
  longer be cut short by `process.exit` before the child is terminated.
- A failed reconnect now closes the half-initialized client, so a
  successful connect followed by a `tools/list` failure cannot leave a
  live child process behind until the next attempt or shutdown.

## [v1.6.3] - 2026-09-10

The changes below are based on
[PR #3](https://github.com/ameshkov/mcp-compress-router/pull/3) by
[@slvvko](https://github.com/slvvko), which proposed atomic writes for
`credentials.json` and `mcp.json` through a shared `atomicWriteFile`.

### Fixed

- `mcp.json` is now written atomically (temporary sibling file +
  rename), including the initial config created by `ensureConfigDir`,
  so a crash or a concurrent CLI invocation can no longer leave a torn
  or empty config file.

### Changed

- The atomic temp-file + rename write is now centralized in a shared
  `atomicWriteFile` utility (`src/utils/atomic-write.ts`), used by the
  config, credentials, and tool cache writers instead of separate
  private implementations.

## [v1.6.2] - 2026-09-10

### Fixed

- Shutdown triggers (stdin EOF / signals) and the connection cleanup
  hook are now installed before any downstream child is spawned, so a
  host disconnect during startup tears down in-flight children instead
  of orphaning them.
- `MCP_COMPRESS_ROUTER_DOWNSTREAM_TIMEOUT_MS` now also bounds the stdio
  spawn, the HTTP SSE session GET, and the OAuth metadata/token
  handshakes — including the metadata/token response bodies, so a server
  that sends headers and then stalls its body cannot hold up startup.
  Long-running tool calls and SSE bodies are unaffected.
- HTTP connect timeouts now surface a descriptive error naming the
  budget ("Timed out after Xms waiting for response headers/the response
  body...") instead of undici's bare `AbortError`.
- `credentials.json` is now written atomically (temporary sibling file +
  rename), so a forced exit during the connect phase can no longer
  truncate the file and break every subsequent startup.
- The router answers the host's `initialize` immediately; only
  `tools/list` and tool calls wait for discovery, so a slow downstream no
  longer stalls the session handshake.
- `MCP_COMPRESS_ROUTER_BROWSER` overrides now honor quoted arguments, so
  paths with spaces are passed through intact.

### Changed

- Router `tools/list` entries now expose proper JSON Schemas
  (`z.toJSONSchema`) instead of raw Zod serialization, and the
  `get_tool_schema` catalog is rebuilt per request to reflect reconnects
  and live status.
- The `AGENTS.md` Project Structure section is now a module-level map
  instead of a file-by-file inventory.

## [v1.6.1] - 2026-09-08

### Fixed

- The tool cache (`tools-cache.json`) is now written atomically: content
  goes to a unique temporary sibling file first, then is renamed over
  the target, so a crash mid-write or a concurrent reader can never
  observe a truncated or half-written cache file.
- A corrupted tool cache no longer breaks the router. Invalid JSON, a
  non-object root, or entries without a `tools` array are treated as
  absent (respectively, dropped) instead of throwing, so a damaged cache
  degrades to fewer cached schemas and is rebuilt on the next write
  instead of failing startup or a successful connection.

## [v1.6.0] - 2026-08-16

### Changed

- Each downstream HTTP server's Streamable HTTP transport now runs on
  its own dedicated undici connection pool instead of the shared default
  fetch pool. The OAuth metadata probes (and every other router request)
  keep using the default pool, so a probe or another server can never
  reuse a socket that belongs to a server's MCP session — a downstream
  server or an intermediary proxy that treats one TCP connection as one
  logical session never sees unrelated requests on the same connection.
  `undici` is now a direct dependency.

## [v1.5.6] - 2026-08-01

### Changed

- Startup is faster when a downstream server is unresponsive: OAuth
  metadata probes now run concurrently with the downstream connects
  instead of blocking ahead of them, and the per-server OAuth discovery
  candidates are probed in parallel (first hit wins) so a hung
  well-known endpoint never delays a hit found at another candidate.
  The default `initialize`/`tools/list` timeout dropped from 30 s to
  10 s and the OAuth discovery probe timeout from 10 s to 5 s, keeping
  worst-case startup well under the 30 s budget most MCP hosts allow
  even when one server times out.

### Fixed

- A downstream HTTP server that answers the OAuth metadata probes with a
  non-JSON body (e.g. an HTML page) is no longer reported as a probe
  failure. Such a response means the server publishes no OAuth metadata;
  the router now treats it as `'none'` (shown as `public` in `list`)
  instead of logging an error and recording `'unknown'`.

## [v1.5.5] - 2026-07-31

### Fixed

- Downstream HTTP servers that accept the connection but never reply
  no longer hang the `tools <name>` command, router startup, or
  self-recovery indefinitely. The `initialize` handshake and `tools/list`
  call now time out after a configurable budget (default 30 s, down from
  the MCP SDK's 60 s default) and surface a clear `Request timed out`
  error. The OAuth metadata (well-known) discovery probes likewise time
  out (default 10 s) instead of blocking forever on a hung endpoint.

### Added

- `MCP_COMPRESS_ROUTER_DOWNSTREAM_TIMEOUT_MS` and
  `MCP_COMPRESS_ROUTER_AUTH_DISCOVERY_TIMEOUT_MS` environment variables to
  override the downstream connect/listTools and OAuth discovery probe
  timeouts.

## [v1.5.4] - 2026-07-31

### Internal

- Restored the build step in `check` so `build/index.js` exists before
  E2E tests (regressed in the tsconfig split; CI ran tests before
  build).
- Removed incorrect `@internal` JSDoc tags from `RawServerEntry`,
  `McpServers`, and `AddOptions` (flagged by Knip "Unused tag" hints).

## [v1.5.3] - 2026-07-30

### Changed

- Upgraded the `@modelcontextprotocol/sdk` runtime dependency to 1.30.0.
  The router stays compatible with downstream MCP servers on older
  protocol versions: it negotiates the server's version and only applies
  the `Mcp-Protocol-Version` header with the agreed version (which older
  servers ignore).

### Internal

- Split the TypeScript configs into a solution `tsconfig.json` referencing
  `tsconfig.app.json` (build) and `tsconfig.test.json`.
- Updated developer tooling and dependencies (oxlint, TypeScript 7, knip,
  prettier, vitest 4, commander 15, zod 4, picomatch). No user-facing
  behavior change.

## [v1.5.2] - 2026-07-14

### Fixed

- Auth-required servers are now correctly classified as `unauthorized`
  instead of a generic connection failure. The router now recognises
  raw transport errors carrying an OAuth error code (`invalid_token`,
  `invalid_grant`, `invalid_client`) or an HTTP 401/403 status, plus
  the SDK's clean 401 → `redirectToAuthorization` path. The guided
  error now points the user at `npx mcp-compress-router login
  <server>` instead of network troubleshooting.
- Guided error restart guidance no longer names specific coding agents.

### Changed

- Enabled npm provenance (OIDC Trusted Publishers) in the CI publish
  workflow now that the repo is public.

## [v1.5.1] - 2026-07-14

### Fixed

- Ghost router processes no longer linger forever after the host
  disconnects. The router now treats stdin EOF (the host closing the
  input pipe without a signal) and `SIGINT`/`SIGTERM`/`SIGHUP` as
  shutdown triggers, closes every downstream server connection (driving
  the SDK's graduated kill so spawned child processes are terminated
  rather than orphaned), and force-exits so lingering grandchild pipes
  (e.g. browser processes forked by a downstream server) cannot keep
  the router alive. Previously the router stayed running indefinitely
  because the MCP SDK's stdio server transport ignores stdin EOF and no
  signal handlers or connection teardown existed.

## [v1.5.0] - 2026-07-12

### Added

- Tool schema disk cache (`tools-cache.json`): enables degraded-mode
  startup when a downstream server is temporarily unavailable.
- Self-recovery: `invoke_tool` automatically reconnects to degraded
  servers (re-reading OAuth credentials from disk), so running `login`
  in another terminal takes effect without restarting the router.
- Runtime failure retry: when a healthy server fails mid-call, the
  router attempts one reconnect + retry before returning an error.
- Proactive OAuth token refresh: tokens within 60s of expiry are
  refreshed automatically before each `invoke_tool` call.
- Detailed guided error messages for unavailable or unauthorized
  servers, including the underlying error and actionable next steps.

### Changed

- Startup no longer fails-fast when a server is unreachable and a tool
  cache exists from a prior successful run; the router starts in
  degraded mode with cached tools. First-run (cold cache) failures
  still fail-fast.
- The catalog text renderer now shows status headers for degraded
  servers.

### Fixed

- Auth failures on retry are now reported as "authentication required"
  rather than a generic "unavailable", so a mid-session login
  requirement is never hidden.
- A failed runtime reconnect now engages a 30-second cooldown instead
  of retrying with no backoff.
- Concurrent `invoke_tool` calls now coalesce with any in-flight
  reconnect instead of short-circuiting on the cooldown or racing into
  a torn-down client.
- `connect()` now cleans up half-initialized clients when the
  connection fails partway through.

## [v1.4.0] - 2026-06-26

### Added

- Per-server `compressionLevel` config field controlling how a
  server's tools are listed in the `get_tool_schema` description.
  Supports `max`, `high` (default), `medium`, and `low` values.

## [v1.3.1] - 2026-06-25

### Added

- README now documents a step-by-step Figma MCP setup (create a Personal
  Access Token, register an OAuth client via Figma's REST API with a
  fixed-port `127.0.0.1` redirect URI, add the server, provide
  `oauth.clientId`/`clientSecret`/`scope`/`callbackPort`, run `login`).

### Changed

- The `get_tool_schema` and `invoke_tool` tool descriptions now state
  emphatically that `get_tool_schema` MUST be called first to retrieve a
  tool's parameters before calling `invoke_tool`, making the required
  two-step workflow clearer to the agent.
- README "Connecting Coding Agents" examples now name the server key
  `mcp-compress-router` (was `compress-router`) across all agents for
  consistency with the package name.

## [v1.3.0] - 2026-06-25

### Added

- `--version` (and `-V`) flag prints the installed package version and
  exits.

## [v1.2.0] - 2026-06-25

### Changed

- The `get_tool_schema` tool description now renders each connected
  server as a `## {name}` section with the server description followed
  by an `Available tools:` label and the comma-separated tool list,
  making the per-server tool inventory easier to scan. The redundant
  `Available MCP servers and their tools:` preamble was removed.
- The OAuth login redirect URI path is now
  `/mcp-compress-router/oauth-callback` (was `/callback`). The full
  loopback redirect URI remains `http://localhost:<port>/mcp-compress-router/oauth-callback`
  with an OS-assigned port. Register
  `http://localhost/mcp-compress-router/oauth-callback` (no port) with
  OAuth providers that require a pre-registered redirect URI.

### Added

- `login --port <number>` and `add --port <number>` pin the local OAuth
  callback server to an exact port, for providers that require a
  pre-registered redirect URI with a fixed port (e.g.
  `http://localhost:8765/mcp-compress-router/oauth-callback`). `add`
  persists the port as `oauth.callbackPort` in `mcp.json`; `login`'s
  `--port` is a one-run override (use `--port 0` to force an
  OS-assigned port). New `oauth.callbackPort` config field (integer
  1-65535, validated at load time).
- README now documents the OAuth redirect URL and a step-by-step GitHub
  MCP setup (create OAuth App, set callback URL, add the server, provide
  `oauth.clientId`/`clientSecret`/`scope`, run `login`).

### Fixed

- `tools <name>` CLI subcommand now collapses embedded newlines in tool
  descriptions (e.g. markdown content from remote servers) so the
  `Name` / `Description` / `Exposure` table layout stays aligned and
  one row is rendered per tool.
- OAuth is now correctly discovered for spec-compliant remote MCP servers
  (e.g. GitHub `api.githubcopilot.com/mcp`, Notion `mcp.notion.com/mcp`).
  `probeAuthRequirement` and the `login` flow now follow the MCP 2025-06-18
  two-step authorization discovery (RFC 9728 Protected Resource Metadata ->
  RFC 8414 Authorization Server Metadata), with an origin-root fallback for
  legacy servers. `login` also no longer requires Dynamic Client
  Registration when an `oauth.clientId` override is configured, enabling
  GitHub login with a pre-registered client ID.
- `add <name> <url>` now detects OAuth on servers that publish their
  Authorization Server only via RFC 9728 Protected Resource Metadata
  `authorization_servers` (e.g. Notion, whose AS metadata lives at the
  origin root rather than the path-qualified well-known URL). The
  auto-probe now reuses the spec-compliant two-step `discoverAuth` flow
  instead of a one-step AS-metadata lookup, so auto-login is triggered
  and `authRequirement` is cached as `'oauth'` at add time.

## [v1.1.0] - 2026-06-25

### Added

- Per-server enable/disable: optional `enabled` field on server entries.
  When `false`, the server is skipped entirely at startup (no spawn, no
  connection, no discovery) and rejected by `get_tool_schema` /
  `invoke_tool` without contacting the downstream. Absent means enabled
  (backward compatible). New `enable` and `disable` CLI subcommands
  toggle the field idempotently; `list` gains an `Enabled` column.
- Per-server tool selection: optional `allowedTools` and `disabledTools`
  glob-pattern fields (picomatch; `[]` exposes nothing, denylist wins on
  conflict). Filtered tools are hidden from the catalog and hard-rejected
  by `invoke_tool`. New `--enabled`/`--disabled` and repeatable
  `--allowed-tools`/`--disabled-tools` flags on `add` set these at
  creation time (patterns validated at write time). `list` gains a
  `Tools` column summarising the configured filter patterns (offline).
- `tools <name>` CLI subcommand that connects to a downstream server
  live (regardless of `enabled` state), lists every tool it advertises,
  and marks each `[exposed]` or `[filtered]` against the server's
  configured selection — the primary workflow for building accurate
  allowlists without starting the full router.
- `--description <text>` flag on the `add` subcommand to optionally set
  a human-readable server description for the compact tool catalog.
- Usage instructions to the README: quick start with `npx`,
  prerequisites, config file location, downstream server configuration,
  OAuth, custom headers, secrets via `${VAR}` expansion, and agent
  connection examples for opencode, Claude Code, Codex, and GitHub
  Copilot. Clarified where `credentials.json` is stored when overriding
  the config path with `-c`.

## [v1.0.2] - 2026-06-23

### Changed

- Merged the release workflow into `ci.yml`. Publishing to npm now
  runs as a `publish` job in CI that depends on the `check` (quality
  gates) job, gated to tag pushes only (`v*`). The standalone
  `release.yml` was removed.

## [v1.0.1] - 2026-06-23

### Changed

- Release workflow now publishes via npm Trusted Publishers (tokenless
  OIDC) instead of an `NPM_TOKEN` secret. The release job was bumped to
  Node.js 24 to satisfy the npm CLI 11.5.1+ requirement for Trusted
  Publishers (Node 22 bundles npm 10.x, which is too old). Provenance is
  generated automatically from the existing `id-token: write`
  permission.
- Minimum supported Node.js runtime raised from 22 to 24. Updated the
  `engines.node` constraint, CI workflow, `@types/node`, and all
  documentation accordingly.

## [v1.0.0] - 2026-06-23

### Added

- Initial release of the MCP Compress Router — a single-router MCP
  server that compresses all connected MCP servers into one, exposing
  just two tools (`get_tool_schema` and `invoke_tool`) to reduce token
  overhead by up to 99%.
- Management CLI (`add`, `remove`, `get`, `list`) for downstream server
  configuration stored in `mcp.json`.
- Support for stdio and HTTP downstream MCP server transports.
- JSONC configuration file support with `${VAR}` / `${VAR:-default}`
  environment variable expansion.
- OAuth credential storage and `login` / `logout` CLI commands for
  downstream servers requiring authorization.
- Compact catalog text renderer for tool listings.
- JSON Schema argument validation for `invoke_tool`.

[unreleased]: https://github.com/ameshkov/mcp-compress-router/compare/v4.0.3...HEAD
[v4.0.3]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v4.0.3
[v4.0.2]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v4.0.2
[v4.0.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v4.0.1
[v4.0.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v4.0.0
[v3.2.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v3.2.1
[v3.2.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v3.2.0
[v3.1.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v3.1.0
[v3.0.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v3.0.1
[v3.0.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v3.0.0
[v2.0.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v2.0.0
[v1.6.4]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.6.4
[v1.6.3]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.6.3
[v1.6.2]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.6.2
[v1.6.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.6.1
[v1.6.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.6.0
[v1.5.6]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.6
[v1.5.5]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.5
[v1.5.4]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.4
[v1.5.3]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.3
[v1.5.2]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.2
[v1.5.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.1
[v1.5.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.5.0
[v1.4.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.4.0
[v1.3.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.3.1
[v1.3.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.3.0
[v1.2.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.2.0
[v1.1.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.1.0
[v1.0.2]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.0.2
[v1.0.1]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.0.1
[v1.0.0]: https://github.com/ameshkov/mcp-compress-router/releases/tag/v1.0.0
