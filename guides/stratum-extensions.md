# Stratum Extensions

Back to the [README](../README.md).

This implementation supports the following stratum extensions:

- `mining.subscribe` with version rolling support
- `mining.configure` for AsicBoost negotiation
- `mining.set_version_mask` - answered with the mask the miner negotiated
- `mining.suggest_difficulty` — miner-requested starting difficulty, honored alongside the pool's own per-port default
- `mining.submit` with version bits

## Version rolling (AsicBoost)

Miners that support overt AsicBoost negotiate version rolling with `mining.configure` ([BIP 310](https://bips.dev/310/)). It is available on every port; no setting is needed.

1. Miner sends: `{"method": "mining.configure", "params": [["version-rolling"], {"version-rolling.mask": "ffffffff", "version-rolling.min-bit-count": 2}]}`
2. The pool answers with the bits both sides allow: `{"version-rolling": true, "version-rolling.mask": "1fffe000", ...}`
3. The miner changes only those bits of the job's version and sends its version as the sixth `mining.submit` parameter. The pool takes the bits inside the mask from it and the rest from the job, so the full version and the rolled bits alone both work

The pool never offers more than the [BIP 320](https://bips.dev/320/) bits, `1fffe000` (bits 13-28). A narrower `versionMask` in the coin config is respected; a wider one, such as the `0x3fffe000` of earlier example configs, is cut down to it.

## Unsupported methods

`mining.multi_version` was removed in v1.5.10: use `mining.configure`. A miner that still sends it gets the error `Unknown method` and can go on mining without it. The coin settings `multiVersion`, `asicboost`, `enforcePoolVersionMask`, `asicboostMinDifficulty` and `asicboostMaxClients` have no effect and can be deleted.
