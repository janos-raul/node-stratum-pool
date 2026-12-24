# Changelog

All notable changes to this stratum-pool fork, newest first. [sha256-nomp](https://github.com/janos-raul/sha256-nomp) pins a release by tag.

## [Unreleased]

## v1.5.10

### Fixed

- **The pool offered a version bit it did not accept.** With `versionMask` `0x3fffe000` (the old default and example value) a miner that asked for the full mask was granted bit 29, but the share check ignored that bit, so shares that rolled it were refused as low difficulty. The pool now offers at most the BIP320 mask `0x1fffe000`, whatever the coin config says
- **`mining.set_version_mask` was answered with the pool's mask**, not the one negotiated with that miner, and with a `0x` prefix
- **Shares with all rolled bits zero were checked with the wrong version** when the job's version has bits set inside the mask (soft-fork signaling), and refused. The submitted bits are now always used, against the version of the share's own job

### Removed

- **`mining.multi_version`.** Only the first of the versions it sent was checked correctly, and they changed bits outside the BIP320 range. Miners use `mining.configure`; one that still asks gets `Unknown method`
- `versionSource` in the `share` event. Documentation of settings that were never read: `asicboost`, `enforcePoolVersionMask`, `asicboostMinDifficulty`, `asicboostMaxClients`

## v1.5.9

### Fixed

- **Rigs on different threads could get the same work.** Each cluster fork started its extranonce1 counter from a random number of which only 5 bits were kept, so with 4 forks about 18% of restarts gave two forks the same counter: their miners got the same extranonce1 in pairs and partly hashed the same work (seen live as the same share, and once the same block, from two rigs). Extranonce1 now starts with the fork ID, so forks can never overlap (up to 256 forks); the rest counts up from a random start. A configured `instanceId` (0-255) sets that start instead
- **A repeated share could be accepted again.** The duplicate check compared the submitted text, so the same share in upper-case hex, or with a version whose changed bits are not used in the header, counted as new and was credited again. It now compares the values that go into the block header
- **Rigs with the same worker name and firmware shared version-rolling settings.** On connect, a rig took over the settings last saved under that name, replacing the ones it had just negotiated: next to a rig without version rolling, its shares were refused as low difficulty. Saved settings are now used only for a miner that reconnects without `mining.configure`, the saved difficulty is no longer restored, and old entries are removed (they were kept forever)
- **Miners that authorize without subscribing** got `null` as the extranonce2 size in `mining.set_extranonce`

## v1.5.8

### Fixed

- **Pool forks grew to over 1 GB of memory.** Daemon RPC used an HTTP agent with `keepAlive: false`, so every call opened a new TCP connection: with aux polls every few seconds per parent pool and per fork, that was hundreds of connections a minute. The churn left each fork holding hundreds of MB of freed memory, until the server swapped. RPC connections are now kept alive and reused (`maxFreeSockets` 2 per daemon, idle sockets closed after 10 s, well before bitcoind's 30 s `-rpcservertimeout`). A request that fails with `ECONNRESET`/`EPIPE` on a reused socket (the daemon closed it just then) is sent once more on a fresh connection

### Changed

- `package-lock.json` is tracked again

## v1.5.7

### Fixed

- **CashAddr prefix in the miner username.** Miners often log in as `bitcoincashii:q….worker` (or `bitcoincash:q…`). The `:` made the portal reject the username. The stratum layer now drops a leading `<letters>:` from the worker name at `mining.authorize` and `mining.submit`, so the short `q…` form is used for auth, shares and payouts (`util.stripAddressPrefix`)

## v1.5.6

### Fixed

- **Solo shares lost the miner's aux payout addresses.** The share event for a solo share that is not a block left out `clientContext`, so the portal could not see the `vmesh=`/`esf=` addresses and flagged every merge-mining solo worker as "no address" (the aux block payout itself was right, because block shares carried the context)

## v1.5.5

### Added

- **Per-connection share counts.** Each stratum client has `connectedAt` and `shareStats` (`accepted`, `stale`, `rejected`) for the shares since the connection opened. Stale = "job not found" (sent on a job that ended with a new block); rejected = every other refused share, including malformed submits. The portal shows them per worker. `client.shares` stays the banning counter (it is reset)
- **Instant aux tip updates (blocknotify for aux coins).** `pool.processAuxBlockNotify(coin, blockHash)`: a blocknotify from an aux coin's node makes every parent pool that merge-mines the coin fetch the new aux work at once (`getblocktemplate` or `createauxblock`/`getauxblock`), and miners get it with `clean_jobs=true`. Before, parent pools saw a new aux tip only at their next aux poll (`auxPollInterval`, 5 s), so miners hashed up to 5 s on the old tip and any aux block found then was orphaned ("inconclusive"). `auxPollInterval` stays as the fallback. The call returns false for coins the pool does not merge-mine, and skips tips the pool already works on

## v1.5.4

### Changed

- Leaner logs: each pool message is written once. When the portal listens for `log` events it logs them itself (with coin and thread), so the internal logger is only a fallback; the component is kept as a `[Component] ` prefix in the text
- Routine lines that every cluster thread repeats (job rebroadcasts, new aux blocks, block notifications) are logged by the first thread only

## v1.5.3

### Fixed

- Fresh block times with merged mining: aux chain updates no longer restart the job rebroadcast timer. A merge-mined aux chain that changes more often than `jobRebroadcastTimeout` used to postpone the parent's template refresh until the next parent block, so parent blocks carried the previous block's time (`curtime`). The template is now refreshed every `jobRebroadcastTimeout` seconds as intended

## v1.5.2

### Fixed

- Startup recovery: the pool no longer gives up when a daemon is not ready at startup (RPC not up yet, "Loading block index", or no peers yet: `getblocktemplate` "not connected"). The daemon check, the init RPCs and the first job are retried (10s, 20s, ... then once a minute) and the stratum ports open as soon as a block template is available. After a power cut, coins whose daemons need a while to find peers used to stay offline until a manual restart
- An invalid pool address still stops the coin (configuration error)

## v1.5.1

### Security

Hardening for public pools:

- At most 10 `mining.authorize` requests per connection, then the connection is closed (each one costs a daemon `validateaddress` call)
- A non-string authorize password is treated as empty instead of throwing
- A blocknotify that arrives while the pool is still starting is skipped instead of throwing

## v1.5.0

### Added

Merged mining (AuxPoW) for solo miners, see [Merged Mining](guides/merged-mining.md):

- Namecoin-style merged mining: solo miners mine one or more aux coins on the same work as the parent coin
- Aux coins defined once, grouped, and enabled per port (`auxGroup`); pool-mode miners keep plain parent jobs
- Several Namecoin-standard coins share one merged-mining tree; coins with a different byte order or slot rule (e.g. ESF) run in a group of their own
- `getblocktemplate` aux mode for nodes without aux-block RPCs (e.g. VargaMesh): the pool builds the aux block itself and submits it with `submitblock`
- Miner payout addresses per aux coin in the password (e.g. `m=solo,s256=<address>`), checked with the coin's daemon at login
- Works with AsicBoost version rolling: the auxpow carries the parent header with the rolled version

## 1.44 and earlier

No per-version notes. The fork's features from this period are listed in the [README](README.md#-new-features-in-this-fork): AsicBoost with version rolling, `mining.multi_version`, solo mining mode, the fixed PROP payout mode and the security module.
