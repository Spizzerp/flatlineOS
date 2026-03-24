export type Flatline = {
  "version": "0.1.0",
  "name": "flatline",
  "instructions": [
    {
      "name": "initializeConfig",
      "docs": [
        "Initialize the FLAT LINE protocol",
        "Creates Config and LpPool accounts"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "treasury",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "pythSolUsdFeed",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "updateConfig",
      "docs": [
        "Update protocol configuration (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": "UpdateConfigParams"
          }
        }
      ]
    },
    {
      "name": "initializeAssetRegistry",
      "docs": [
        "Initialize the asset registry (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "addAsset",
      "docs": [
        "Add a new asset to the registry (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": "AddAssetParams"
          }
        }
      ]
    },
    {
      "name": "updateAsset",
      "docs": [
        "Update an existing asset's configuration (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "params",
          "type": {
            "defined": "UpdateAssetParams"
          }
        }
      ]
    },
    {
      "name": "disableAsset",
      "docs": [
        "Disable an asset (admin only)",
        "Existing positions can still be closed, but no new opens"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        }
      ]
    },
    {
      "name": "depositLp",
      "docs": [
        "Deposit SOL into the LP pool",
        "Returns LP shares proportional to pool value"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawLp",
      "docs": [
        "Withdraw SOL from the LP pool by burning shares"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sharesToBurn",
          "type": "u64"
        }
      ]
    },
    {
      "name": "openPosition",
      "docs": [
        "Open a leveraged position",
        "side: 0 = long, 1 = short",
        "size_usd: Position size in microUSD (1_000_000 = $1)",
        "leverage: Per-asset max leverage validated via AssetConfig",
        "nonce: Unique identifier for this position (allows multiple positions)",
        "asset_id: Dynamic asset ID from AssetRegistry"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "side",
          "type": "u8"
        },
        {
          "name": "sizeUsd",
          "type": "u64"
        },
        {
          "name": "leverage",
          "type": "u16"
        },
        {
          "name": "nonce",
          "type": "u8"
        },
        {
          "name": "assetId",
          "type": "u16"
        }
      ]
    },
    {
      "name": "closePosition",
      "docs": [
        "Close an open position and settle PnL"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA (read-only, derived from position's asset_id)"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "nonce",
          "type": "u8"
        }
      ]
    },
    {
      "name": "liquidatePosition",
      "docs": [
        "Liquidate a position that has reached -100% PnL",
        "Can be called by anyone (keeper incentivized with reward)"
      ],
      "accounts": [
        {
          "name": "liquidator",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "The liquidator (keeper) who triggers the liquidation"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "positionOwner",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA (derived from position's asset_id)"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "user",
          "type": "publicKey"
        },
        {
          "name": "nonce",
          "type": "u8"
        }
      ]
    },
    {
      "name": "adjustAssetFees",
      "docs": [
        "Adjust per-asset fees (Phase 4: ML fee adjustor)",
        "Can only be called by the authorized fee_adjustor key",
        "Safety: max ±50 bps change per call, 3600s cooldown"
      ],
      "accounts": [
        {
          "name": "feeAdjustor",
          "isMut": false,
          "isSigner": true,
          "docs": [
            "The fee_adjustor authority (ML backend key)"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "params",
          "type": {
            "defined": "AdjustAssetFeesParams"
          }
        }
      ]
    },
    {
      "name": "initializeInsuranceFund",
      "docs": [
        "Initialize the insurance fund (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "depositInsurance",
      "docs": [
        "Deposit SOL into the insurance fund"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawInsurance",
      "docs": [
        "Withdraw SOL from the insurance fund (24hr cooldown)"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sharesToBurn",
          "type": "u64"
        }
      ]
    },
    {
      "name": "routeInsuranceFees",
      "docs": [
        "Route pending insurance fees from LP vault to insurance vault (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "initializeGridResolver",
      "docs": [
        "Initialize the grid resolver config (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "resolver",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "updateGridResolver",
      "docs": [
        "Update the grid resolver key (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "gridResolverConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "newResolver",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "placeGridBet",
      "docs": [
        "Place a grid bet tied to user's active position"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "User's active position on the same asset (read-only verification)"
          ]
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update for center price + collateral calculation"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "targetRow",
          "type": "u8"
        },
        {
          "name": "wagerUsd",
          "type": "u64"
        },
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "columnIndex",
          "type": "u8"
        },
        {
          "name": "numColumns",
          "type": "u8"
        }
      ]
    },
    {
      "name": "resolveGridBet",
      "docs": [
        "Resolve a grid bet (authorized resolver only, no Pyth proof needed)"
      ],
      "accounts": [
        {
          "name": "resolver",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized resolver (backend relayer)"
          ]
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "expireGridBet",
      "docs": [
        "Expire a grid bet (resolver during grace, permissionless after)"
      ],
      "accounts": [
        {
          "name": "payer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Resolver during grace period, anyone after grace period"
          ]
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false,
          "isOptional": true,
          "docs": [
            "Optional: grid resolver config (needed if expiring during grace period)"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "cancelGridBet",
      "docs": [
        "Cancel an un-finalized grid bet (resolver only, refunds wager)"
      ],
      "accounts": [
        {
          "name": "resolver",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized resolver"
          ]
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "initializeGridSession",
      "docs": [
        "Initialize a grid session escrow (user signs, deposits SOL budget)"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "depositLamports",
          "type": "u64"
        }
      ]
    },
    {
      "name": "placeGridBetSession",
      "docs": [
        "Place a grid bet from session escrow (relayer signs, no user popup)"
      ],
      "accounts": [
        {
          "name": "relayer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized relayer (signs tx, pays rent for grid_bet PDA)"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "User's active position on the same asset (read-only verification)"
          ]
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update for center price + collateral calculation"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "targetRow",
          "type": "u8"
        },
        {
          "name": "wagerUsd",
          "type": "u64"
        },
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "columnIndex",
          "type": "u8"
        },
        {
          "name": "numColumns",
          "type": "u8"
        }
      ]
    },
    {
      "name": "closeGridSession",
      "docs": [
        "Close a grid session, return remaining funds to owner"
      ],
      "accounts": [
        {
          "name": "signer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Must be owner OR relayer"
          ]
        },
        {
          "name": "ownerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sessionOwner",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "topUpGridSession",
      "docs": [
        "Top up an existing grid session with more SOL"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "migrateCloseAccounts",
      "docs": [
        "Migration: Close old accounts to handle struct layout changes",
        "Admin only - transfers vault SOL back to admin",
        "Run this before reinitializing with new struct layout"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "withdrawTreasuryFees",
      "docs": [
        "Withdraw accumulated treasury fees from the LP vault (admin only)",
        "amount=0 drains all pending treasury fees"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "destination",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawInsuranceFees",
      "docs": [
        "Withdraw accumulated insurance fees from the LP vault (admin only)",
        "amount=0 drains all pending insurance fees"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "destination",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "assetConfig",
      "docs": [
        "Per-asset configuration PDA",
        "Seeds: [\"asset_config\", &asset_id.to_le_bytes()]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "assetId",
            "docs": [
              "Unique asset ID from registry counter"
            ],
            "type": "u16"
          },
          {
            "name": "feedId",
            "docs": [
              "Pyth price feed ID (32 bytes)"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "symbol",
            "docs": [
              "Short symbol (e.g., \"AAPL\", \"GOLD\", \"SOL\")"
            ],
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "name",
            "docs": [
              "Full name (e.g., \"Apple Inc.\", \"Gold Spot\")"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "category",
            "docs": [
              "Asset category"
            ],
            "type": {
              "defined": "AssetCategory"
            }
          },
          {
            "name": "isEnabled",
            "docs": [
              "Whether trading is enabled for this asset"
            ],
            "type": "bool"
          },
          {
            "name": "maxExposureBps",
            "docs": [
              "Per-asset LP exposure cap in basis points (e.g., 2000 = 20%)"
            ],
            "type": "u16"
          },
          {
            "name": "tradingFeeBpsOverride",
            "docs": [
              "Override trading fee (0 = use global default from Config)"
            ],
            "type": "u16"
          },
          {
            "name": "maxLeverage",
            "docs": [
              "Maximum leverage allowed for this asset"
            ],
            "type": "u16"
          },
          {
            "name": "maxConfidenceBps",
            "docs": [
              "Oracle confidence threshold in basis points (e.g., 50 = 0.5%)"
            ],
            "type": "u16"
          },
          {
            "name": "marketHours",
            "docs": [
              "Market hours configuration"
            ],
            "type": {
              "defined": "MarketHours"
            }
          },
          {
            "name": "createdAt",
            "docs": [
              "Timestamp when asset was registered"
            ],
            "type": "i64"
          },
          {
            "name": "updatedAt",
            "docs": [
              "Timestamp of last update"
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "spreadBpsOverride",
            "docs": [
              "Per-asset spread override (0 = use global default from Config)"
            ],
            "type": "u16"
          },
          {
            "name": "lastFeeAdjustment",
            "docs": [
              "Timestamp of last fee_adjustor call on this asset (cooldown enforcement)"
            ],
            "type": "i64"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 32 bytes - 2 (spread) - 8 (last_fee_adjustment) = 22"
            ],
            "type": {
              "array": [
                "u8",
                22
              ]
            }
          }
        ]
      }
    },
    {
      "name": "assetRegistry",
      "docs": [
        "Global asset registry metadata",
        "Seeds: [\"asset_registry\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalAssets",
            "docs": [
              "Total number of registered assets"
            ],
            "type": "u16"
          },
          {
            "name": "nextAssetId",
            "docs": [
              "Auto-incrementing ID counter for next asset"
            ],
            "type": "u16"
          },
          {
            "name": "enabledAssets",
            "docs": [
              "Count of currently enabled assets"
            ],
            "type": "u16"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          }
        ]
      }
    },
    {
      "name": "assetReservation",
      "docs": [
        "Per-asset reserved liquidity tracking PDA",
        "Seeds: [\"asset_reservation\", &asset_id.to_le_bytes()]",
        "",
        "This replaces the hardcoded reserved_sol/eth/btc fields in LpPool,",
        "allowing unlimited dynamic assets."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "assetId",
            "docs": [
              "Asset ID this reservation tracks"
            ],
            "type": "u16"
          },
          {
            "name": "reservedLiquidity",
            "docs": [
              "Total reserved liquidity for this asset's open positions"
            ],
            "type": "u64"
          },
          {
            "name": "openPositions",
            "docs": [
              "Count of open positions for this asset"
            ],
            "type": "u32"
          },
          {
            "name": "totalVolumeUsd",
            "docs": [
              "Per-asset cumulative volume in USD (scaled by 1e6)"
            ],
            "type": "u128"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "longExposure",
            "docs": [
              "Total long exposure (sum of collateral for long positions)"
            ],
            "type": "u64"
          },
          {
            "name": "shortExposure",
            "docs": [
              "Total short exposure (sum of collateral for short positions)"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeFundingIndex",
            "docs": [
              "Cumulative funding index (scaled by 1e6, positive = longs pay)"
            ],
            "type": "i64"
          },
          {
            "name": "lastFundingUpdate",
            "docs": [
              "Timestamp of last funding index update"
            ],
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "Global protocol configuration account",
        "Seeds: [\"config\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Protocol admin who can update settings"
            ],
            "type": "publicKey"
          },
          {
            "name": "treasury",
            "docs": [
              "Treasury address for fee collection (25% of fees)"
            ],
            "type": "publicKey"
          },
          {
            "name": "insuranceFund",
            "docs": [
              "Insurance fund address (5% of fees)"
            ],
            "type": "publicKey"
          },
          {
            "name": "pythSolUsdFeed",
            "docs": [
              "Pyth SOL/USD price feed account"
            ],
            "type": "publicKey"
          },
          {
            "name": "maxPriceStalenessSecs",
            "docs": [
              "Maximum allowed price staleness in seconds (default: 2)"
            ],
            "type": "u8"
          },
          {
            "name": "maxPositionSizeUsd",
            "docs": [
              "Maximum position size in USD (scaled by 1e6, default: 5_000_000 = $5)"
            ],
            "type": "u64"
          },
          {
            "name": "lpFeeBps",
            "docs": [
              "LP fee share in basis points (default: 7000 = 70%)"
            ],
            "type": "u16"
          },
          {
            "name": "treasuryFeeBps",
            "docs": [
              "Treasury fee share in basis points (default: 2500 = 25%)"
            ],
            "type": "u16"
          },
          {
            "name": "insuranceFeeBps",
            "docs": [
              "Insurance fee share in basis points (default: 500 = 5%)"
            ],
            "type": "u16"
          },
          {
            "name": "tradingFeeBps",
            "docs": [
              "Trading fee in basis points (default: 50 = 0.5%)"
            ],
            "type": "u16"
          },
          {
            "name": "liquidatorRewardBps",
            "docs": [
              "Liquidator reward in basis points of collateral (default: 500 = 5%)"
            ],
            "type": "u16"
          },
          {
            "name": "isPaused",
            "docs": [
              "Whether protocol is paused"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "spreadBps",
            "docs": [
              "Spread markup in basis points applied to oracle price (default 10 = 0.1%)"
            ],
            "type": "u16"
          },
          {
            "name": "dynamicFeeEnabled",
            "docs": [
              "Whether dynamic utilization-based fees are enabled"
            ],
            "type": "bool"
          },
          {
            "name": "minDynamicFeeBps",
            "docs": [
              "Minimum dynamic fee in basis points (default 25 = 0.25%)"
            ],
            "type": "u16"
          },
          {
            "name": "maxDynamicFeeBps",
            "docs": [
              "Maximum dynamic fee in basis points (default 200 = 2.0%)"
            ],
            "type": "u16"
          },
          {
            "name": "lowUtilThresholdBps",
            "docs": [
              "Low utilization threshold in basis points (default 3000 = 30%)"
            ],
            "type": "u16"
          },
          {
            "name": "highUtilThresholdBps",
            "docs": [
              "High utilization threshold in basis points (default 8000 = 80%)"
            ],
            "type": "u16"
          },
          {
            "name": "fundingRateEnabled",
            "docs": [
              "Whether funding rates are enabled"
            ],
            "type": "bool"
          },
          {
            "name": "maxFundingRateBps",
            "docs": [
              "Maximum funding rate in basis points per interval (default 10 = 0.1%)"
            ],
            "type": "u16"
          },
          {
            "name": "fundingIntervalSecs",
            "docs": [
              "Funding interval in seconds (default 3600 = 1 hour)"
            ],
            "type": "u32"
          },
          {
            "name": "feeAdjustor",
            "docs": [
              "Authorized key that can adjust per-asset fees within bounds (ML backend)"
            ],
            "type": "publicKey"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 64 bytes - 2 (spread) - 9 (dynamic fee) - 7 (funding) - 32 (adjustor) = 14"
            ],
            "type": {
              "array": [
                "u8",
                14
              ]
            }
          }
        ]
      }
    },
    {
      "name": "gridResolverConfig",
      "docs": [
        "Grid resolver config PDA",
        "Seeds: [\"grid_resolver_config\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "resolver",
            "docs": [
              "Authorized resolver key (backend relayer)"
            ],
            "type": "publicKey"
          },
          {
            "name": "admin",
            "docs": [
              "Admin who can update resolver"
            ],
            "type": "publicKey"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "gridBet",
      "docs": [
        "Grid bet: standalone, position-tied",
        "Seeds: [\"grid_bet\", user.key(), &finalization_ts.to_le_bytes(), &[target_row]]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Bet owner"
            ],
            "type": "publicKey"
          },
          {
            "name": "assetId",
            "docs": [
              "Asset ID"
            ],
            "type": "u16"
          },
          {
            "name": "centerPrice",
            "docs": [
              "Center price from Pyth at placement (raw)"
            ],
            "type": "i64"
          },
          {
            "name": "priceExpo",
            "docs": [
              "Pyth price exponent"
            ],
            "type": "i32"
          },
          {
            "name": "rowBandBps",
            "docs": [
              "Basis points per row band (default 5 = 0.05%)"
            ],
            "type": "u16"
          },
          {
            "name": "numRows",
            "docs": [
              "Number of rows (default 7)"
            ],
            "type": "u8"
          },
          {
            "name": "targetRow",
            "docs": [
              "Which row user bet on (0-6)"
            ],
            "type": "u8"
          },
          {
            "name": "wager",
            "docs": [
              "Wager amount in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "rowMultiplierBps",
            "docs": [
              "Row payout multiplier in basis points"
            ],
            "type": "u16"
          },
          {
            "name": "columnMultiplierBps",
            "docs": [
              "Column payout multiplier in basis points"
            ],
            "type": "u16"
          },
          {
            "name": "combinedMultiplierBps",
            "docs": [
              "Combined multiplier in basis points (row * col / 100, capped at 2000)"
            ],
            "type": "u16"
          },
          {
            "name": "maxPayout",
            "docs": [
              "Maximum payout in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "status",
            "docs": [
              "Bet status: 0=Active, 1=Won, 2=Expired, 3=Cancelled"
            ],
            "type": "u8"
          },
          {
            "name": "placedAt",
            "docs": [
              "Timestamp when bet was placed"
            ],
            "type": "i64"
          },
          {
            "name": "finalizationTs",
            "docs": [
              "When column hits finalization line"
            ],
            "type": "i64"
          },
          {
            "name": "minDwellSecs",
            "docs": [
              "Min time price must stay in band (3 seconds)"
            ],
            "type": "u16"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved"
            ],
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          }
        ]
      }
    },
    {
      "name": "gridSession",
      "docs": [
        "Grid session: escrow for zero-popup grid bets",
        "Seeds: [\"grid_session\", owner.key()]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Session owner"
            ],
            "type": "publicKey"
          },
          {
            "name": "relayer",
            "docs": [
              "Authorized relayer (from GridResolverConfig at creation time)"
            ],
            "type": "publicKey"
          },
          {
            "name": "maxWagerUsd",
            "docs": [
              "Max per-bet wager cap (microUSD)"
            ],
            "type": "u64"
          },
          {
            "name": "totalDeposited",
            "docs": [
              "Total SOL deposited (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalWagered",
            "docs": [
              "Total SOL wagered so far (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "betsPlaced",
            "docs": [
              "Number of bets placed"
            ],
            "type": "u32"
          },
          {
            "name": "isActive",
            "docs": [
              "Whether session is active"
            ],
            "type": "bool"
          },
          {
            "name": "expiresAt",
            "docs": [
              "Auto-expire timestamp"
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved"
            ],
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          }
        ]
      }
    },
    {
      "name": "insuranceFund",
      "docs": [
        "Insurance fund state account",
        "Seeds: [\"insurance_fund\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalDeposits",
            "docs": [
              "Total SOL deposits in the insurance fund (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalShares",
            "docs": [
              "Total shares outstanding"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeFeesReceived",
            "docs": [
              "Cumulative fees received from trading"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                48
              ]
            }
          }
        ]
      }
    },
    {
      "name": "insuranceShare",
      "docs": [
        "Individual insurance share balance account",
        "Seeds: [\"insurance_share\", user]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of these shares"
            ],
            "type": "publicKey"
          },
          {
            "name": "shares",
            "docs": [
              "Number of shares owned"
            ],
            "type": "u64"
          },
          {
            "name": "lastDeposit",
            "docs": [
              "Timestamp of last deposit (for cooldown enforcement)"
            ],
            "type": "i64"
          },
          {
            "name": "cumulativeDeposits",
            "docs": [
              "Cumulative deposits in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeWithdrawals",
            "docs": [
              "Cumulative withdrawals in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpPool",
      "docs": [
        "Liquidity pool state account",
        "Seeds: [\"lp_pool\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalLiquidity",
            "docs": [
              "Total SOL liquidity in the pool (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalShares",
            "docs": [
              "Total LP shares outstanding"
            ],
            "type": "u64"
          },
          {
            "name": "unrealizedPnl",
            "docs": [
              "Total unrealized PnL exposure (can be positive or negative)",
              "Positive = pool owes traders, Negative = traders owe pool"
            ],
            "type": "i64"
          },
          {
            "name": "pendingFees",
            "docs": [
              "Total fees collected but not yet distributed (LP portion)"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeLpFees",
            "docs": [
              "Cumulative fees earned by LPs"
            ],
            "type": "u64"
          },
          {
            "name": "openPositions",
            "docs": [
              "Total number of positions currently open"
            ],
            "type": "u32"
          },
          {
            "name": "totalVolumeUsd",
            "docs": [
              "Total historical volume in USD (scaled by 1e6)"
            ],
            "type": "u128"
          },
          {
            "name": "reservedLiquidity",
            "docs": [
              "Reserved liquidity for open positions (max potential payout)",
              "This tracks the aggregate exposure to prevent pool insolvency"
            ],
            "type": "u64"
          },
          {
            "name": "pendingTreasuryFees",
            "docs": [
              "Pending treasury fees (25% of trading fees)"
            ],
            "type": "u64"
          },
          {
            "name": "pendingInsuranceFees",
            "docs": [
              "Pending insurance fees (5% of trading fees)"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Expanded to fill space freed by removing reserved_sol/eth/btc (3 * u64 = 24 bytes)"
            ],
            "type": {
              "array": [
                "u8",
                40
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpVault",
      "docs": [
        "LP Vault PDA that holds the actual SOL liquidity",
        "Seeds: [\"lp_vault\"]",
        "This is a system account owned by the program that holds SOL"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "lpShare",
      "docs": [
        "Individual LP share balance account",
        "Seeds: [\"lp_share\", user]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of these LP shares"
            ],
            "type": "publicKey"
          },
          {
            "name": "shares",
            "docs": [
              "Number of LP shares owned"
            ],
            "type": "u64"
          },
          {
            "name": "lastDeposit",
            "docs": [
              "Timestamp of last deposit"
            ],
            "type": "i64"
          },
          {
            "name": "cumulativeDeposits",
            "docs": [
              "Cumulative deposits in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeWithdrawals",
            "docs": [
              "Cumulative withdrawals in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "position",
      "docs": [
        "Individual trading position account",
        "Seeds: [\"position\", user, nonce]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of this position"
            ],
            "type": "publicKey"
          },
          {
            "name": "nonce",
            "docs": [
              "Nonce to allow multiple positions (currently only 1 allowed)"
            ],
            "type": "u8"
          },
          {
            "name": "side",
            "docs": [
              "Position side (long = 0, short = 1)"
            ],
            "type": {
              "defined": "PositionSide"
            }
          },
          {
            "name": "sizeUsd",
            "docs": [
              "Position size in USD (scaled by 1e6)"
            ],
            "type": "u64"
          },
          {
            "name": "leverage",
            "docs": [
              "Leverage multiplier (100, 500, or 1000)"
            ],
            "type": "u16"
          },
          {
            "name": "entryPrice",
            "docs": [
              "Entry price from Pyth (raw price with exponent)"
            ],
            "type": "i64"
          },
          {
            "name": "priceExpo",
            "docs": [
              "Pyth price exponent at entry"
            ],
            "type": "i32"
          },
          {
            "name": "liquidationPrice",
            "docs": [
              "Liquidation price (calculated at position open)"
            ],
            "type": "i64"
          },
          {
            "name": "collateral",
            "docs": [
              "SOL collateral locked (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "maxPotentialPayout",
            "docs": [
              "Maximum potential payout (collateral * leverage)",
              "Used to track reserved liquidity in LP pool"
            ],
            "type": "u64"
          },
          {
            "name": "openTimestamp",
            "docs": [
              "Timestamp when position was opened"
            ],
            "type": "i64"
          },
          {
            "name": "isActive",
            "docs": [
              "Is this position currently active"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "assetId",
            "docs": [
              "Asset being traded (dynamic asset ID from AssetRegistry)"
            ],
            "type": "u16"
          },
          {
            "name": "entryFundingIndex",
            "docs": [
              "Cumulative funding index at position open time (scaled by 1e6)",
              "0 = pre-Phase-3 position (skip funding on close)"
            ],
            "type": "i64"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 22 bytes - 8 (entry_funding_index) = 14"
            ],
            "type": {
              "array": [
                "u8",
                14
              ]
            }
          }
        ]
      }
    }
  ],
  "types": [
    {
      "name": "AddAssetParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "symbol",
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "name",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "category",
            "type": "u8"
          },
          {
            "name": "maxExposureBps",
            "type": "u16"
          },
          {
            "name": "maxLeverage",
            "type": "u16"
          },
          {
            "name": "maxConfidenceBps",
            "type": "u16"
          },
          {
            "name": "tradingFeeBpsOverride",
            "type": "u16"
          },
          {
            "name": "marketHours",
            "type": {
              "defined": "MarketHoursParam"
            }
          }
        ]
      }
    },
    {
      "name": "MarketHoursParam",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "hasMarketHours",
            "type": "bool"
          },
          {
            "name": "openHour",
            "type": "u8"
          },
          {
            "name": "closeHour",
            "type": "u8"
          },
          {
            "name": "tradingDays",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "UpdateAssetParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "isEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "maxExposureBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxLeverage",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxConfidenceBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "tradingFeeBpsOverride",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "marketHours",
            "type": {
              "option": {
                "defined": "MarketHoursParam"
              }
            }
          },
          {
            "name": "spreadBpsOverride",
            "docs": [
              "Phase 1: Per-asset spread override (0 = use global)"
            ],
            "type": {
              "option": "u16"
            }
          }
        ]
      }
    },
    {
      "name": "AdjustAssetFeesParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "spreadBpsOverride",
            "docs": [
              "New spread override (None = don't change)"
            ],
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "tradingFeeBpsOverride",
            "docs": [
              "New trading fee override (None = don't change)"
            ],
            "type": {
              "option": "u16"
            }
          }
        ]
      }
    },
    {
      "name": "UpdateConfigParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "maxPriceStalenessSecs",
            "type": {
              "option": "u8"
            }
          },
          {
            "name": "maxPositionSizeUsd",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "tradingFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "liquidatorRewardBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "isPaused",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "newAdmin",
            "type": {
              "option": "publicKey"
            }
          },
          {
            "name": "newTreasury",
            "type": {
              "option": "publicKey"
            }
          },
          {
            "name": "spreadBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "dynamicFeeEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "minDynamicFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxDynamicFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "lowUtilThresholdBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "highUtilThresholdBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "fundingRateEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "maxFundingRateBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "fundingIntervalSecs",
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "feeAdjustor",
            "type": {
              "option": "publicKey"
            }
          }
        ]
      }
    },
    {
      "name": "MarketHours",
      "docs": [
        "Market hours configuration for time-restricted assets"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "hasMarketHours",
            "docs": [
              "Whether this asset has restricted market hours"
            ],
            "type": "bool"
          },
          {
            "name": "openHour",
            "docs": [
              "Market open hour in UTC (0-23)"
            ],
            "type": "u8"
          },
          {
            "name": "closeHour",
            "docs": [
              "Market close hour in UTC (0-23)"
            ],
            "type": "u8"
          },
          {
            "name": "tradingDays",
            "docs": [
              "Trading days bitfield: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "AssetCategory",
      "docs": [
        "Asset category classification"
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Crypto"
          },
          {
            "name": "Equity"
          },
          {
            "name": "Commodity"
          },
          {
            "name": "Forex"
          },
          {
            "name": "Index"
          }
        ]
      }
    },
    {
      "name": "PositionSide",
      "docs": [
        "Side of a position"
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Long"
          },
          {
            "name": "Short"
          }
        ]
      }
    }
  ],
  "events": [
    {
      "name": "PositionOpened",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "liquidationPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "collateral",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        },
        {
          "name": "effectiveFeeBps",
          "type": "u16",
          "index": false
        }
      ]
    },
    {
      "name": "PositionClosed",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "exitPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "pnl",
          "type": "i64",
          "index": false
        },
        {
          "name": "pnlPercent",
          "type": "i32",
          "index": false
        },
        {
          "name": "feePaid",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        },
        {
          "name": "fundingPaid",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "PositionLiquidated",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "liquidator",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "liquidationPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "collateralSeized",
          "type": "u64",
          "index": false
        },
        {
          "name": "liquidatorReward",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "AssetAdded",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "symbol",
          "type": {
            "array": [
              "u8",
              8
            ]
          },
          "index": false
        },
        {
          "name": "category",
          "type": "u8",
          "index": false
        }
      ]
    },
    {
      "name": "AssetUpdated",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "isEnabled",
          "type": "bool",
          "index": false
        }
      ]
    },
    {
      "name": "AssetDisabledEvent",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        }
      ]
    },
    {
      "name": "LpDeposit",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "sharesMinted",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalLiquidity",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "LpWithdraw",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "sharesBurned",
          "type": "u64",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalLiquidity",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "ConfigUpdated",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "field",
          "type": "string",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "TreasuryFeesWithdrawn",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "destination",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "remaining",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFeesWithdrawn",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "destination",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "remaining",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFundDeposit",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "sharesMinted",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFundWithdraw",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "sharesBurned",
          "type": "u64",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFeesRouted",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "cumulativeFees",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetPlaced",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "centerPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "rowMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "columnMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "combinedMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "maxPayout",
          "type": "u64",
          "index": false
        },
        {
          "name": "fee",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetResolved",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "payout",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetExpired",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetCancelled",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridSessionCreated",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "deposit",
          "type": "u64",
          "index": false
        },
        {
          "name": "expiresAt",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridSessionClosed",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "remainingBalance",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetPlacedSession",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "maxPayout",
          "type": "u64",
          "index": false
        },
        {
          "name": "fee",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "InvalidLeverageTier",
      "msg": "Invalid leverage tier. Must be 100, 500, or 1000"
    },
    {
      "code": 6001,
      "name": "InvalidPositionSize",
      "msg": "Invalid position size. Must be 1, 5, or 10 USD"
    },
    {
      "code": 6002,
      "name": "PositionSizeExceedsMax",
      "msg": "Position size exceeds maximum of $5"
    },
    {
      "code": 6003,
      "name": "PositionAlreadyOpen",
      "msg": "User already has an open position"
    },
    {
      "code": 6004,
      "name": "NoOpenPosition",
      "msg": "No open position found"
    },
    {
      "code": 6005,
      "name": "PositionNotLiquidatable",
      "msg": "Position cannot be liquidated yet"
    },
    {
      "code": 6006,
      "name": "StalePriceFeed",
      "msg": "Price feed is stale (older than max_price_staleness_secs)"
    },
    {
      "code": 6007,
      "name": "InvalidPriceFeed",
      "msg": "Invalid price feed account"
    },
    {
      "code": 6008,
      "name": "InsufficientLiquidity",
      "msg": "Insufficient LP pool liquidity"
    },
    {
      "code": 6009,
      "name": "InsufficientBalance",
      "msg": "Insufficient user balance"
    },
    {
      "code": 6010,
      "name": "ZeroLpShares",
      "msg": "LP shares cannot be zero"
    },
    {
      "code": 6011,
      "name": "WithdrawalWouldCauseInsolvency",
      "msg": "Withdrawal would leave pool insolvent"
    },
    {
      "code": 6012,
      "name": "MathOverflow",
      "msg": "Math overflow occurred"
    },
    {
      "code": 6013,
      "name": "MathUnderflow",
      "msg": "Math underflow occurred"
    },
    {
      "code": 6014,
      "name": "InvalidAuthority",
      "msg": "Invalid authority"
    },
    {
      "code": 6015,
      "name": "ProtocolPaused",
      "msg": "Protocol is paused"
    },
    {
      "code": 6016,
      "name": "InvalidNonce",
      "msg": "Invalid nonce provided"
    },
    {
      "code": 6017,
      "name": "PositionExpired",
      "msg": "Position has expired"
    },
    {
      "code": 6018,
      "name": "FeeCalculationError",
      "msg": "Fee calculation error"
    },
    {
      "code": 6019,
      "name": "InvalidOracleConfidence",
      "msg": "Invalid oracle confidence interval"
    },
    {
      "code": 6020,
      "name": "InvalidSide",
      "msg": "Invalid side. Must be 0 (long) or 1 (short)"
    },
    {
      "code": 6021,
      "name": "InvalidConfigValue",
      "msg": "Invalid config value - exceeds allowed bounds"
    },
    {
      "code": 6022,
      "name": "MigrationBlockedByOpenPositions",
      "msg": "Migration blocked: close all open positions first"
    },
    {
      "code": 6023,
      "name": "InvalidAsset",
      "msg": "Invalid asset ID"
    },
    {
      "code": 6024,
      "name": "AssetExposureLimitExceeded",
      "msg": "Asset exposure limit exceeded"
    },
    {
      "code": 6025,
      "name": "AssetDisabled",
      "msg": "Asset is disabled for trading"
    },
    {
      "code": 6026,
      "name": "MarketClosed",
      "msg": "Market is closed for this asset"
    },
    {
      "code": 6027,
      "name": "FeeAdjustmentTooLarge",
      "msg": "Fee adjustment rate-of-change limit exceeded (max ±50 bps per call)"
    },
    {
      "code": 6028,
      "name": "FeeAdjustmentCooldown",
      "msg": "Fee adjustment cooldown not elapsed (3600s minimum between adjustments)"
    },
    {
      "code": 6029,
      "name": "InvalidFeeAdjustor",
      "msg": "Invalid fee adjustor authority"
    },
    {
      "code": 6030,
      "name": "WithdrawalExceedsPendingFees",
      "msg": "Withdrawal amount exceeds pending fees"
    },
    {
      "code": 6031,
      "name": "InsuranceWithdrawalCooldown",
      "msg": "Insurance withdrawal cooldown not elapsed (24 hours)"
    },
    {
      "code": 6032,
      "name": "GridNoActivePosition",
      "msg": "Must have an active position to place a grid bet"
    },
    {
      "code": 6033,
      "name": "GridAssetMismatch",
      "msg": "Grid bet asset must match position asset"
    },
    {
      "code": 6034,
      "name": "GridInvalidRow",
      "msg": "Invalid grid row index"
    },
    {
      "code": 6035,
      "name": "GridBetAlreadyClaimed",
      "msg": "Grid bet has already been claimed or closed"
    },
    {
      "code": 6036,
      "name": "GridBetNotFinalized",
      "msg": "Column has not reached finalization line yet"
    },
    {
      "code": 6037,
      "name": "GridFinalizationExpired",
      "msg": "Resolution window has passed (finalization + grace period)"
    },
    {
      "code": 6038,
      "name": "GridInvalidFinalization",
      "msg": "Finalization timestamp is in the past or too far in the future"
    },
    {
      "code": 6039,
      "name": "InvalidGridResolver",
      "msg": "Signer is not the authorized grid resolver"
    },
    {
      "code": 6040,
      "name": "GridSessionInactive",
      "msg": "Grid session is inactive or expired"
    },
    {
      "code": 6041,
      "name": "GridSessionInsufficientBalance",
      "msg": "Grid session has insufficient balance"
    }
  ]
};

export const IDL: Flatline = {
  "version": "0.1.0",
  "name": "flatline",
  "instructions": [
    {
      "name": "initializeConfig",
      "docs": [
        "Initialize the FLAT LINE protocol",
        "Creates Config and LpPool accounts"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "treasury",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "pythSolUsdFeed",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "updateConfig",
      "docs": [
        "Update protocol configuration (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": "UpdateConfigParams"
          }
        }
      ]
    },
    {
      "name": "initializeAssetRegistry",
      "docs": [
        "Initialize the asset registry (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "addAsset",
      "docs": [
        "Add a new asset to the registry (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": "AddAssetParams"
          }
        }
      ]
    },
    {
      "name": "updateAsset",
      "docs": [
        "Update an existing asset's configuration (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "params",
          "type": {
            "defined": "UpdateAssetParams"
          }
        }
      ]
    },
    {
      "name": "disableAsset",
      "docs": [
        "Disable an asset (admin only)",
        "Existing positions can still be closed, but no new opens"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetRegistry",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        }
      ]
    },
    {
      "name": "depositLp",
      "docs": [
        "Deposit SOL into the LP pool",
        "Returns LP shares proportional to pool value"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawLp",
      "docs": [
        "Withdraw SOL from the LP pool by burning shares"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sharesToBurn",
          "type": "u64"
        }
      ]
    },
    {
      "name": "openPosition",
      "docs": [
        "Open a leveraged position",
        "side: 0 = long, 1 = short",
        "size_usd: Position size in microUSD (1_000_000 = $1)",
        "leverage: Per-asset max leverage validated via AssetConfig",
        "nonce: Unique identifier for this position (allows multiple positions)",
        "asset_id: Dynamic asset ID from AssetRegistry"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "side",
          "type": "u8"
        },
        {
          "name": "sizeUsd",
          "type": "u64"
        },
        {
          "name": "leverage",
          "type": "u16"
        },
        {
          "name": "nonce",
          "type": "u8"
        },
        {
          "name": "assetId",
          "type": "u16"
        }
      ]
    },
    {
      "name": "closePosition",
      "docs": [
        "Close an open position and settle PnL"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA (read-only, derived from position's asset_id)"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "nonce",
          "type": "u8"
        }
      ]
    },
    {
      "name": "liquidatePosition",
      "docs": [
        "Liquidate a position that has reached -100% PnL",
        "Can be called by anyone (keeper incentivized with reward)"
      ],
      "accounts": [
        {
          "name": "liquidator",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "The liquidator (keeper) who triggers the liquidation"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "positionOwner",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update account (pull oracle)"
          ]
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Asset configuration PDA (derived from position's asset_id)"
          ]
        },
        {
          "name": "assetReservation",
          "isMut": true,
          "isSigner": false,
          "docs": [
            "Per-asset reservation tracking PDA"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "user",
          "type": "publicKey"
        },
        {
          "name": "nonce",
          "type": "u8"
        }
      ]
    },
    {
      "name": "adjustAssetFees",
      "docs": [
        "Adjust per-asset fees (Phase 4: ML fee adjustor)",
        "Can only be called by the authorized fee_adjustor key",
        "Safety: max ±50 bps change per call, 3600s cooldown"
      ],
      "accounts": [
        {
          "name": "feeAdjustor",
          "isMut": false,
          "isSigner": true,
          "docs": [
            "The fee_adjustor authority (ML backend key)"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "params",
          "type": {
            "defined": "AdjustAssetFeesParams"
          }
        }
      ]
    },
    {
      "name": "initializeInsuranceFund",
      "docs": [
        "Initialize the insurance fund (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "depositInsurance",
      "docs": [
        "Deposit SOL into the insurance fund"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawInsurance",
      "docs": [
        "Withdraw SOL from the insurance fund (24hr cooldown)"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceShare",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sharesToBurn",
          "type": "u64"
        }
      ]
    },
    {
      "name": "routeInsuranceFees",
      "docs": [
        "Route pending insurance fees from LP vault to insurance vault (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceFund",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "insuranceVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "initializeGridResolver",
      "docs": [
        "Initialize the grid resolver config (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "resolver",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "updateGridResolver",
      "docs": [
        "Update the grid resolver key (admin only)"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "gridResolverConfig",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "newResolver",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "placeGridBet",
      "docs": [
        "Place a grid bet tied to user's active position"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "User's active position on the same asset (read-only verification)"
          ]
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update for center price + collateral calculation"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "targetRow",
          "type": "u8"
        },
        {
          "name": "wagerUsd",
          "type": "u64"
        },
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "columnIndex",
          "type": "u8"
        },
        {
          "name": "numColumns",
          "type": "u8"
        }
      ]
    },
    {
      "name": "resolveGridBet",
      "docs": [
        "Resolve a grid bet (authorized resolver only, no Pyth proof needed)"
      ],
      "accounts": [
        {
          "name": "resolver",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized resolver (backend relayer)"
          ]
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "expireGridBet",
      "docs": [
        "Expire a grid bet (resolver during grace, permissionless after)"
      ],
      "accounts": [
        {
          "name": "payer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Resolver during grace period, anyone after grace period"
          ]
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false,
          "isOptional": true,
          "docs": [
            "Optional: grid resolver config (needed if expiring during grace period)"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "cancelGridBet",
      "docs": [
        "Cancel an un-finalized grid bet (resolver only, refunds wager)"
      ],
      "accounts": [
        {
          "name": "resolver",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized resolver"
          ]
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "betOwnerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "targetRow",
          "type": "u8"
        }
      ]
    },
    {
      "name": "initializeGridSession",
      "docs": [
        "Initialize a grid session escrow (user signs, deposits SOL budget)"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridResolverConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "depositLamports",
          "type": "u64"
        }
      ]
    },
    {
      "name": "placeGridBetSession",
      "docs": [
        "Place a grid bet from session escrow (relayer signs, no user popup)"
      ],
      "accounts": [
        {
          "name": "relayer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Authorized relayer (signs tx, pays rent for grid_bet PDA)"
          ]
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "assetConfig",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "position",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "User's active position on the same asset (read-only verification)"
          ]
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridBet",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "priceUpdate",
          "isMut": false,
          "isSigner": false,
          "docs": [
            "Pyth price update for center price + collateral calculation"
          ]
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "betOwner",
          "type": "publicKey"
        },
        {
          "name": "targetRow",
          "type": "u8"
        },
        {
          "name": "wagerUsd",
          "type": "u64"
        },
        {
          "name": "assetId",
          "type": "u16"
        },
        {
          "name": "finalizationTs",
          "type": "i64"
        },
        {
          "name": "columnIndex",
          "type": "u8"
        },
        {
          "name": "numColumns",
          "type": "u8"
        }
      ]
    },
    {
      "name": "closeGridSession",
      "docs": [
        "Close a grid session, return remaining funds to owner"
      ],
      "accounts": [
        {
          "name": "signer",
          "isMut": true,
          "isSigner": true,
          "docs": [
            "Must be owner OR relayer"
          ]
        },
        {
          "name": "ownerAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "sessionOwner",
          "type": "publicKey"
        }
      ]
    },
    {
      "name": "topUpGridSession",
      "docs": [
        "Top up an existing grid session with more SOL"
      ],
      "accounts": [
        {
          "name": "user",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "gridSession",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "migrateCloseAccounts",
      "docs": [
        "Migration: Close old accounts to handle struct layout changes",
        "Admin only - transfers vault SOL back to admin",
        "Run this before reinitializing with new struct layout"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "withdrawTreasuryFees",
      "docs": [
        "Withdraw accumulated treasury fees from the LP vault (admin only)",
        "amount=0 drains all pending treasury fees"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "destination",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdrawInsuranceFees",
      "docs": [
        "Withdraw accumulated insurance fees from the LP vault (admin only)",
        "amount=0 drains all pending insurance fees"
      ],
      "accounts": [
        {
          "name": "admin",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "config",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "lpPool",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "lpVault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "destination",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "assetConfig",
      "docs": [
        "Per-asset configuration PDA",
        "Seeds: [\"asset_config\", &asset_id.to_le_bytes()]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "assetId",
            "docs": [
              "Unique asset ID from registry counter"
            ],
            "type": "u16"
          },
          {
            "name": "feedId",
            "docs": [
              "Pyth price feed ID (32 bytes)"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "symbol",
            "docs": [
              "Short symbol (e.g., \"AAPL\", \"GOLD\", \"SOL\")"
            ],
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "name",
            "docs": [
              "Full name (e.g., \"Apple Inc.\", \"Gold Spot\")"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "category",
            "docs": [
              "Asset category"
            ],
            "type": {
              "defined": "AssetCategory"
            }
          },
          {
            "name": "isEnabled",
            "docs": [
              "Whether trading is enabled for this asset"
            ],
            "type": "bool"
          },
          {
            "name": "maxExposureBps",
            "docs": [
              "Per-asset LP exposure cap in basis points (e.g., 2000 = 20%)"
            ],
            "type": "u16"
          },
          {
            "name": "tradingFeeBpsOverride",
            "docs": [
              "Override trading fee (0 = use global default from Config)"
            ],
            "type": "u16"
          },
          {
            "name": "maxLeverage",
            "docs": [
              "Maximum leverage allowed for this asset"
            ],
            "type": "u16"
          },
          {
            "name": "maxConfidenceBps",
            "docs": [
              "Oracle confidence threshold in basis points (e.g., 50 = 0.5%)"
            ],
            "type": "u16"
          },
          {
            "name": "marketHours",
            "docs": [
              "Market hours configuration"
            ],
            "type": {
              "defined": "MarketHours"
            }
          },
          {
            "name": "createdAt",
            "docs": [
              "Timestamp when asset was registered"
            ],
            "type": "i64"
          },
          {
            "name": "updatedAt",
            "docs": [
              "Timestamp of last update"
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "spreadBpsOverride",
            "docs": [
              "Per-asset spread override (0 = use global default from Config)"
            ],
            "type": "u16"
          },
          {
            "name": "lastFeeAdjustment",
            "docs": [
              "Timestamp of last fee_adjustor call on this asset (cooldown enforcement)"
            ],
            "type": "i64"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 32 bytes - 2 (spread) - 8 (last_fee_adjustment) = 22"
            ],
            "type": {
              "array": [
                "u8",
                22
              ]
            }
          }
        ]
      }
    },
    {
      "name": "assetRegistry",
      "docs": [
        "Global asset registry metadata",
        "Seeds: [\"asset_registry\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalAssets",
            "docs": [
              "Total number of registered assets"
            ],
            "type": "u16"
          },
          {
            "name": "nextAssetId",
            "docs": [
              "Auto-incrementing ID counter for next asset"
            ],
            "type": "u16"
          },
          {
            "name": "enabledAssets",
            "docs": [
              "Count of currently enabled assets"
            ],
            "type": "u16"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          }
        ]
      }
    },
    {
      "name": "assetReservation",
      "docs": [
        "Per-asset reserved liquidity tracking PDA",
        "Seeds: [\"asset_reservation\", &asset_id.to_le_bytes()]",
        "",
        "This replaces the hardcoded reserved_sol/eth/btc fields in LpPool,",
        "allowing unlimited dynamic assets."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "assetId",
            "docs": [
              "Asset ID this reservation tracks"
            ],
            "type": "u16"
          },
          {
            "name": "reservedLiquidity",
            "docs": [
              "Total reserved liquidity for this asset's open positions"
            ],
            "type": "u64"
          },
          {
            "name": "openPositions",
            "docs": [
              "Count of open positions for this asset"
            ],
            "type": "u32"
          },
          {
            "name": "totalVolumeUsd",
            "docs": [
              "Per-asset cumulative volume in USD (scaled by 1e6)"
            ],
            "type": "u128"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "longExposure",
            "docs": [
              "Total long exposure (sum of collateral for long positions)"
            ],
            "type": "u64"
          },
          {
            "name": "shortExposure",
            "docs": [
              "Total short exposure (sum of collateral for short positions)"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeFundingIndex",
            "docs": [
              "Cumulative funding index (scaled by 1e6, positive = longs pay)"
            ],
            "type": "i64"
          },
          {
            "name": "lastFundingUpdate",
            "docs": [
              "Timestamp of last funding index update"
            ],
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "Global protocol configuration account",
        "Seeds: [\"config\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Protocol admin who can update settings"
            ],
            "type": "publicKey"
          },
          {
            "name": "treasury",
            "docs": [
              "Treasury address for fee collection (25% of fees)"
            ],
            "type": "publicKey"
          },
          {
            "name": "insuranceFund",
            "docs": [
              "Insurance fund address (5% of fees)"
            ],
            "type": "publicKey"
          },
          {
            "name": "pythSolUsdFeed",
            "docs": [
              "Pyth SOL/USD price feed account"
            ],
            "type": "publicKey"
          },
          {
            "name": "maxPriceStalenessSecs",
            "docs": [
              "Maximum allowed price staleness in seconds (default: 2)"
            ],
            "type": "u8"
          },
          {
            "name": "maxPositionSizeUsd",
            "docs": [
              "Maximum position size in USD (scaled by 1e6, default: 5_000_000 = $5)"
            ],
            "type": "u64"
          },
          {
            "name": "lpFeeBps",
            "docs": [
              "LP fee share in basis points (default: 7000 = 70%)"
            ],
            "type": "u16"
          },
          {
            "name": "treasuryFeeBps",
            "docs": [
              "Treasury fee share in basis points (default: 2500 = 25%)"
            ],
            "type": "u16"
          },
          {
            "name": "insuranceFeeBps",
            "docs": [
              "Insurance fee share in basis points (default: 500 = 5%)"
            ],
            "type": "u16"
          },
          {
            "name": "tradingFeeBps",
            "docs": [
              "Trading fee in basis points (default: 50 = 0.5%)"
            ],
            "type": "u16"
          },
          {
            "name": "liquidatorRewardBps",
            "docs": [
              "Liquidator reward in basis points of collateral (default: 500 = 5%)"
            ],
            "type": "u16"
          },
          {
            "name": "isPaused",
            "docs": [
              "Whether protocol is paused"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "spreadBps",
            "docs": [
              "Spread markup in basis points applied to oracle price (default 10 = 0.1%)"
            ],
            "type": "u16"
          },
          {
            "name": "dynamicFeeEnabled",
            "docs": [
              "Whether dynamic utilization-based fees are enabled"
            ],
            "type": "bool"
          },
          {
            "name": "minDynamicFeeBps",
            "docs": [
              "Minimum dynamic fee in basis points (default 25 = 0.25%)"
            ],
            "type": "u16"
          },
          {
            "name": "maxDynamicFeeBps",
            "docs": [
              "Maximum dynamic fee in basis points (default 200 = 2.0%)"
            ],
            "type": "u16"
          },
          {
            "name": "lowUtilThresholdBps",
            "docs": [
              "Low utilization threshold in basis points (default 3000 = 30%)"
            ],
            "type": "u16"
          },
          {
            "name": "highUtilThresholdBps",
            "docs": [
              "High utilization threshold in basis points (default 8000 = 80%)"
            ],
            "type": "u16"
          },
          {
            "name": "fundingRateEnabled",
            "docs": [
              "Whether funding rates are enabled"
            ],
            "type": "bool"
          },
          {
            "name": "maxFundingRateBps",
            "docs": [
              "Maximum funding rate in basis points per interval (default 10 = 0.1%)"
            ],
            "type": "u16"
          },
          {
            "name": "fundingIntervalSecs",
            "docs": [
              "Funding interval in seconds (default 3600 = 1 hour)"
            ],
            "type": "u32"
          },
          {
            "name": "feeAdjustor",
            "docs": [
              "Authorized key that can adjust per-asset fees within bounds (ML backend)"
            ],
            "type": "publicKey"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 64 bytes - 2 (spread) - 9 (dynamic fee) - 7 (funding) - 32 (adjustor) = 14"
            ],
            "type": {
              "array": [
                "u8",
                14
              ]
            }
          }
        ]
      }
    },
    {
      "name": "gridResolverConfig",
      "docs": [
        "Grid resolver config PDA",
        "Seeds: [\"grid_resolver_config\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "resolver",
            "docs": [
              "Authorized resolver key (backend relayer)"
            ],
            "type": "publicKey"
          },
          {
            "name": "admin",
            "docs": [
              "Admin who can update resolver"
            ],
            "type": "publicKey"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "gridBet",
      "docs": [
        "Grid bet: standalone, position-tied",
        "Seeds: [\"grid_bet\", user.key(), &finalization_ts.to_le_bytes(), &[target_row]]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Bet owner"
            ],
            "type": "publicKey"
          },
          {
            "name": "assetId",
            "docs": [
              "Asset ID"
            ],
            "type": "u16"
          },
          {
            "name": "centerPrice",
            "docs": [
              "Center price from Pyth at placement (raw)"
            ],
            "type": "i64"
          },
          {
            "name": "priceExpo",
            "docs": [
              "Pyth price exponent"
            ],
            "type": "i32"
          },
          {
            "name": "rowBandBps",
            "docs": [
              "Basis points per row band (default 5 = 0.05%)"
            ],
            "type": "u16"
          },
          {
            "name": "numRows",
            "docs": [
              "Number of rows (default 7)"
            ],
            "type": "u8"
          },
          {
            "name": "targetRow",
            "docs": [
              "Which row user bet on (0-6)"
            ],
            "type": "u8"
          },
          {
            "name": "wager",
            "docs": [
              "Wager amount in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "rowMultiplierBps",
            "docs": [
              "Row payout multiplier in basis points"
            ],
            "type": "u16"
          },
          {
            "name": "columnMultiplierBps",
            "docs": [
              "Column payout multiplier in basis points"
            ],
            "type": "u16"
          },
          {
            "name": "combinedMultiplierBps",
            "docs": [
              "Combined multiplier in basis points (row * col / 100, capped at 2000)"
            ],
            "type": "u16"
          },
          {
            "name": "maxPayout",
            "docs": [
              "Maximum payout in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "status",
            "docs": [
              "Bet status: 0=Active, 1=Won, 2=Expired, 3=Cancelled"
            ],
            "type": "u8"
          },
          {
            "name": "placedAt",
            "docs": [
              "Timestamp when bet was placed"
            ],
            "type": "i64"
          },
          {
            "name": "finalizationTs",
            "docs": [
              "When column hits finalization line"
            ],
            "type": "i64"
          },
          {
            "name": "minDwellSecs",
            "docs": [
              "Min time price must stay in band (3 seconds)"
            ],
            "type": "u16"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved"
            ],
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          }
        ]
      }
    },
    {
      "name": "gridSession",
      "docs": [
        "Grid session: escrow for zero-popup grid bets",
        "Seeds: [\"grid_session\", owner.key()]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Session owner"
            ],
            "type": "publicKey"
          },
          {
            "name": "relayer",
            "docs": [
              "Authorized relayer (from GridResolverConfig at creation time)"
            ],
            "type": "publicKey"
          },
          {
            "name": "maxWagerUsd",
            "docs": [
              "Max per-bet wager cap (microUSD)"
            ],
            "type": "u64"
          },
          {
            "name": "totalDeposited",
            "docs": [
              "Total SOL deposited (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalWagered",
            "docs": [
              "Total SOL wagered so far (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "betsPlaced",
            "docs": [
              "Number of bets placed"
            ],
            "type": "u32"
          },
          {
            "name": "isActive",
            "docs": [
              "Whether session is active"
            ],
            "type": "bool"
          },
          {
            "name": "expiresAt",
            "docs": [
              "Auto-expire timestamp"
            ],
            "type": "i64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved"
            ],
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          }
        ]
      }
    },
    {
      "name": "insuranceFund",
      "docs": [
        "Insurance fund state account",
        "Seeds: [\"insurance_fund\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalDeposits",
            "docs": [
              "Total SOL deposits in the insurance fund (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalShares",
            "docs": [
              "Total shares outstanding"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeFeesReceived",
            "docs": [
              "Cumulative fees received from trading"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                48
              ]
            }
          }
        ]
      }
    },
    {
      "name": "insuranceShare",
      "docs": [
        "Individual insurance share balance account",
        "Seeds: [\"insurance_share\", user]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of these shares"
            ],
            "type": "publicKey"
          },
          {
            "name": "shares",
            "docs": [
              "Number of shares owned"
            ],
            "type": "u64"
          },
          {
            "name": "lastDeposit",
            "docs": [
              "Timestamp of last deposit (for cooldown enforcement)"
            ],
            "type": "i64"
          },
          {
            "name": "cumulativeDeposits",
            "docs": [
              "Cumulative deposits in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeWithdrawals",
            "docs": [
              "Cumulative withdrawals in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpPool",
      "docs": [
        "Liquidity pool state account",
        "Seeds: [\"lp_pool\"]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalLiquidity",
            "docs": [
              "Total SOL liquidity in the pool (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "totalShares",
            "docs": [
              "Total LP shares outstanding"
            ],
            "type": "u64"
          },
          {
            "name": "unrealizedPnl",
            "docs": [
              "Total unrealized PnL exposure (can be positive or negative)",
              "Positive = pool owes traders, Negative = traders owe pool"
            ],
            "type": "i64"
          },
          {
            "name": "pendingFees",
            "docs": [
              "Total fees collected but not yet distributed (LP portion)"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeLpFees",
            "docs": [
              "Cumulative fees earned by LPs"
            ],
            "type": "u64"
          },
          {
            "name": "openPositions",
            "docs": [
              "Total number of positions currently open"
            ],
            "type": "u32"
          },
          {
            "name": "totalVolumeUsd",
            "docs": [
              "Total historical volume in USD (scaled by 1e6)"
            ],
            "type": "u128"
          },
          {
            "name": "reservedLiquidity",
            "docs": [
              "Reserved liquidity for open positions (max potential payout)",
              "This tracks the aggregate exposure to prevent pool insolvency"
            ],
            "type": "u64"
          },
          {
            "name": "pendingTreasuryFees",
            "docs": [
              "Pending treasury fees (25% of trading fees)"
            ],
            "type": "u64"
          },
          {
            "name": "pendingInsuranceFees",
            "docs": [
              "Pending insurance fees (5% of trading fees)"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Expanded to fill space freed by removing reserved_sol/eth/btc (3 * u64 = 24 bytes)"
            ],
            "type": {
              "array": [
                "u8",
                40
              ]
            }
          }
        ]
      }
    },
    {
      "name": "lpVault",
      "docs": [
        "LP Vault PDA that holds the actual SOL liquidity",
        "Seeds: [\"lp_vault\"]",
        "This is a system account owned by the program that holds SOL"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "lpShare",
      "docs": [
        "Individual LP share balance account",
        "Seeds: [\"lp_share\", user]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of these LP shares"
            ],
            "type": "publicKey"
          },
          {
            "name": "shares",
            "docs": [
              "Number of LP shares owned"
            ],
            "type": "u64"
          },
          {
            "name": "lastDeposit",
            "docs": [
              "Timestamp of last deposit"
            ],
            "type": "i64"
          },
          {
            "name": "cumulativeDeposits",
            "docs": [
              "Cumulative deposits in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "cumulativeWithdrawals",
            "docs": [
              "Cumulative withdrawals in lamports"
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "position",
      "docs": [
        "Individual trading position account",
        "Seeds: [\"position\", user, nonce]"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "docs": [
              "Owner of this position"
            ],
            "type": "publicKey"
          },
          {
            "name": "nonce",
            "docs": [
              "Nonce to allow multiple positions (currently only 1 allowed)"
            ],
            "type": "u8"
          },
          {
            "name": "side",
            "docs": [
              "Position side (long = 0, short = 1)"
            ],
            "type": {
              "defined": "PositionSide"
            }
          },
          {
            "name": "sizeUsd",
            "docs": [
              "Position size in USD (scaled by 1e6)"
            ],
            "type": "u64"
          },
          {
            "name": "leverage",
            "docs": [
              "Leverage multiplier (100, 500, or 1000)"
            ],
            "type": "u16"
          },
          {
            "name": "entryPrice",
            "docs": [
              "Entry price from Pyth (raw price with exponent)"
            ],
            "type": "i64"
          },
          {
            "name": "priceExpo",
            "docs": [
              "Pyth price exponent at entry"
            ],
            "type": "i32"
          },
          {
            "name": "liquidationPrice",
            "docs": [
              "Liquidation price (calculated at position open)"
            ],
            "type": "i64"
          },
          {
            "name": "collateral",
            "docs": [
              "SOL collateral locked (lamports)"
            ],
            "type": "u64"
          },
          {
            "name": "maxPotentialPayout",
            "docs": [
              "Maximum potential payout (collateral * leverage)",
              "Used to track reserved liquidity in LP pool"
            ],
            "type": "u64"
          },
          {
            "name": "openTimestamp",
            "docs": [
              "Timestamp when position was opened"
            ],
            "type": "i64"
          },
          {
            "name": "isActive",
            "docs": [
              "Is this position currently active"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          },
          {
            "name": "assetId",
            "docs": [
              "Asset being traded (dynamic asset ID from AssetRegistry)"
            ],
            "type": "u16"
          },
          {
            "name": "entryFundingIndex",
            "docs": [
              "Cumulative funding index at position open time (scaled by 1e6)",
              "0 = pre-Phase-3 position (skip funding on close)"
            ],
            "type": "i64"
          },
          {
            "name": "reserved",
            "docs": [
              "Reserved for future use",
              "Original 22 bytes - 8 (entry_funding_index) = 14"
            ],
            "type": {
              "array": [
                "u8",
                14
              ]
            }
          }
        ]
      }
    }
  ],
  "types": [
    {
      "name": "AddAssetParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feedId",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "symbol",
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "name",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "category",
            "type": "u8"
          },
          {
            "name": "maxExposureBps",
            "type": "u16"
          },
          {
            "name": "maxLeverage",
            "type": "u16"
          },
          {
            "name": "maxConfidenceBps",
            "type": "u16"
          },
          {
            "name": "tradingFeeBpsOverride",
            "type": "u16"
          },
          {
            "name": "marketHours",
            "type": {
              "defined": "MarketHoursParam"
            }
          }
        ]
      }
    },
    {
      "name": "MarketHoursParam",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "hasMarketHours",
            "type": "bool"
          },
          {
            "name": "openHour",
            "type": "u8"
          },
          {
            "name": "closeHour",
            "type": "u8"
          },
          {
            "name": "tradingDays",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "UpdateAssetParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "isEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "maxExposureBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxLeverage",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxConfidenceBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "tradingFeeBpsOverride",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "marketHours",
            "type": {
              "option": {
                "defined": "MarketHoursParam"
              }
            }
          },
          {
            "name": "spreadBpsOverride",
            "docs": [
              "Phase 1: Per-asset spread override (0 = use global)"
            ],
            "type": {
              "option": "u16"
            }
          }
        ]
      }
    },
    {
      "name": "AdjustAssetFeesParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "spreadBpsOverride",
            "docs": [
              "New spread override (None = don't change)"
            ],
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "tradingFeeBpsOverride",
            "docs": [
              "New trading fee override (None = don't change)"
            ],
            "type": {
              "option": "u16"
            }
          }
        ]
      }
    },
    {
      "name": "UpdateConfigParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "maxPriceStalenessSecs",
            "type": {
              "option": "u8"
            }
          },
          {
            "name": "maxPositionSizeUsd",
            "type": {
              "option": "u64"
            }
          },
          {
            "name": "tradingFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "liquidatorRewardBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "isPaused",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "newAdmin",
            "type": {
              "option": "publicKey"
            }
          },
          {
            "name": "newTreasury",
            "type": {
              "option": "publicKey"
            }
          },
          {
            "name": "spreadBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "dynamicFeeEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "minDynamicFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "maxDynamicFeeBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "lowUtilThresholdBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "highUtilThresholdBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "fundingRateEnabled",
            "type": {
              "option": "bool"
            }
          },
          {
            "name": "maxFundingRateBps",
            "type": {
              "option": "u16"
            }
          },
          {
            "name": "fundingIntervalSecs",
            "type": {
              "option": "u32"
            }
          },
          {
            "name": "feeAdjustor",
            "type": {
              "option": "publicKey"
            }
          }
        ]
      }
    },
    {
      "name": "MarketHours",
      "docs": [
        "Market hours configuration for time-restricted assets"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "hasMarketHours",
            "docs": [
              "Whether this asset has restricted market hours"
            ],
            "type": "bool"
          },
          {
            "name": "openHour",
            "docs": [
              "Market open hour in UTC (0-23)"
            ],
            "type": "u8"
          },
          {
            "name": "closeHour",
            "docs": [
              "Market close hour in UTC (0-23)"
            ],
            "type": "u8"
          },
          {
            "name": "tradingDays",
            "docs": [
              "Trading days bitfield: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "AssetCategory",
      "docs": [
        "Asset category classification"
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Crypto"
          },
          {
            "name": "Equity"
          },
          {
            "name": "Commodity"
          },
          {
            "name": "Forex"
          },
          {
            "name": "Index"
          }
        ]
      }
    },
    {
      "name": "PositionSide",
      "docs": [
        "Side of a position"
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Long"
          },
          {
            "name": "Short"
          }
        ]
      }
    }
  ],
  "events": [
    {
      "name": "PositionOpened",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "liquidationPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "collateral",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        },
        {
          "name": "effectiveFeeBps",
          "type": "u16",
          "index": false
        }
      ]
    },
    {
      "name": "PositionClosed",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "exitPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "pnl",
          "type": "i64",
          "index": false
        },
        {
          "name": "pnlPercent",
          "type": "i32",
          "index": false
        },
        {
          "name": "feePaid",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        },
        {
          "name": "fundingPaid",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "PositionLiquidated",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "nonce",
          "type": "u8",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "liquidator",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "side",
          "type": "u8",
          "index": false
        },
        {
          "name": "sizeUsd",
          "type": "u64",
          "index": false
        },
        {
          "name": "leverage",
          "type": "u16",
          "index": false
        },
        {
          "name": "entryPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "liquidationPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "collateralSeized",
          "type": "u64",
          "index": false
        },
        {
          "name": "liquidatorReward",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "AssetAdded",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "symbol",
          "type": {
            "array": [
              "u8",
              8
            ]
          },
          "index": false
        },
        {
          "name": "category",
          "type": "u8",
          "index": false
        }
      ]
    },
    {
      "name": "AssetUpdated",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "isEnabled",
          "type": "bool",
          "index": false
        }
      ]
    },
    {
      "name": "AssetDisabledEvent",
      "fields": [
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        }
      ]
    },
    {
      "name": "LpDeposit",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "sharesMinted",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalLiquidity",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "LpWithdraw",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "sharesBurned",
          "type": "u64",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalLiquidity",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "ConfigUpdated",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "field",
          "type": "string",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "TreasuryFeesWithdrawn",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "destination",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "remaining",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFeesWithdrawn",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "destination",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "remaining",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFundDeposit",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "sharesMinted",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFundWithdraw",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "sharesBurned",
          "type": "u64",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalShares",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "InsuranceFeesRouted",
      "fields": [
        {
          "name": "admin",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "amount",
          "type": "u64",
          "index": false
        },
        {
          "name": "totalDeposits",
          "type": "u64",
          "index": false
        },
        {
          "name": "cumulativeFees",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetPlaced",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "centerPrice",
          "type": "i64",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "rowMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "columnMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "combinedMultiplierBps",
          "type": "u16",
          "index": false
        },
        {
          "name": "maxPayout",
          "type": "u64",
          "index": false
        },
        {
          "name": "fee",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetResolved",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "payout",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetExpired",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetCancelled",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridSessionCreated",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "deposit",
          "type": "u64",
          "index": false
        },
        {
          "name": "expiresAt",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridSessionClosed",
      "fields": [
        {
          "name": "owner",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "remainingBalance",
          "type": "u64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    },
    {
      "name": "GridBetPlacedSession",
      "fields": [
        {
          "name": "user",
          "type": "publicKey",
          "index": false
        },
        {
          "name": "assetId",
          "type": "u16",
          "index": false
        },
        {
          "name": "targetRow",
          "type": "u8",
          "index": false
        },
        {
          "name": "wager",
          "type": "u64",
          "index": false
        },
        {
          "name": "maxPayout",
          "type": "u64",
          "index": false
        },
        {
          "name": "fee",
          "type": "u64",
          "index": false
        },
        {
          "name": "finalizationTs",
          "type": "i64",
          "index": false
        },
        {
          "name": "timestamp",
          "type": "i64",
          "index": false
        }
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "InvalidLeverageTier",
      "msg": "Invalid leverage tier. Must be 100, 500, or 1000"
    },
    {
      "code": 6001,
      "name": "InvalidPositionSize",
      "msg": "Invalid position size. Must be 1, 5, or 10 USD"
    },
    {
      "code": 6002,
      "name": "PositionSizeExceedsMax",
      "msg": "Position size exceeds maximum of $5"
    },
    {
      "code": 6003,
      "name": "PositionAlreadyOpen",
      "msg": "User already has an open position"
    },
    {
      "code": 6004,
      "name": "NoOpenPosition",
      "msg": "No open position found"
    },
    {
      "code": 6005,
      "name": "PositionNotLiquidatable",
      "msg": "Position cannot be liquidated yet"
    },
    {
      "code": 6006,
      "name": "StalePriceFeed",
      "msg": "Price feed is stale (older than max_price_staleness_secs)"
    },
    {
      "code": 6007,
      "name": "InvalidPriceFeed",
      "msg": "Invalid price feed account"
    },
    {
      "code": 6008,
      "name": "InsufficientLiquidity",
      "msg": "Insufficient LP pool liquidity"
    },
    {
      "code": 6009,
      "name": "InsufficientBalance",
      "msg": "Insufficient user balance"
    },
    {
      "code": 6010,
      "name": "ZeroLpShares",
      "msg": "LP shares cannot be zero"
    },
    {
      "code": 6011,
      "name": "WithdrawalWouldCauseInsolvency",
      "msg": "Withdrawal would leave pool insolvent"
    },
    {
      "code": 6012,
      "name": "MathOverflow",
      "msg": "Math overflow occurred"
    },
    {
      "code": 6013,
      "name": "MathUnderflow",
      "msg": "Math underflow occurred"
    },
    {
      "code": 6014,
      "name": "InvalidAuthority",
      "msg": "Invalid authority"
    },
    {
      "code": 6015,
      "name": "ProtocolPaused",
      "msg": "Protocol is paused"
    },
    {
      "code": 6016,
      "name": "InvalidNonce",
      "msg": "Invalid nonce provided"
    },
    {
      "code": 6017,
      "name": "PositionExpired",
      "msg": "Position has expired"
    },
    {
      "code": 6018,
      "name": "FeeCalculationError",
      "msg": "Fee calculation error"
    },
    {
      "code": 6019,
      "name": "InvalidOracleConfidence",
      "msg": "Invalid oracle confidence interval"
    },
    {
      "code": 6020,
      "name": "InvalidSide",
      "msg": "Invalid side. Must be 0 (long) or 1 (short)"
    },
    {
      "code": 6021,
      "name": "InvalidConfigValue",
      "msg": "Invalid config value - exceeds allowed bounds"
    },
    {
      "code": 6022,
      "name": "MigrationBlockedByOpenPositions",
      "msg": "Migration blocked: close all open positions first"
    },
    {
      "code": 6023,
      "name": "InvalidAsset",
      "msg": "Invalid asset ID"
    },
    {
      "code": 6024,
      "name": "AssetExposureLimitExceeded",
      "msg": "Asset exposure limit exceeded"
    },
    {
      "code": 6025,
      "name": "AssetDisabled",
      "msg": "Asset is disabled for trading"
    },
    {
      "code": 6026,
      "name": "MarketClosed",
      "msg": "Market is closed for this asset"
    },
    {
      "code": 6027,
      "name": "FeeAdjustmentTooLarge",
      "msg": "Fee adjustment rate-of-change limit exceeded (max ±50 bps per call)"
    },
    {
      "code": 6028,
      "name": "FeeAdjustmentCooldown",
      "msg": "Fee adjustment cooldown not elapsed (3600s minimum between adjustments)"
    },
    {
      "code": 6029,
      "name": "InvalidFeeAdjustor",
      "msg": "Invalid fee adjustor authority"
    },
    {
      "code": 6030,
      "name": "WithdrawalExceedsPendingFees",
      "msg": "Withdrawal amount exceeds pending fees"
    },
    {
      "code": 6031,
      "name": "InsuranceWithdrawalCooldown",
      "msg": "Insurance withdrawal cooldown not elapsed (24 hours)"
    },
    {
      "code": 6032,
      "name": "GridNoActivePosition",
      "msg": "Must have an active position to place a grid bet"
    },
    {
      "code": 6033,
      "name": "GridAssetMismatch",
      "msg": "Grid bet asset must match position asset"
    },
    {
      "code": 6034,
      "name": "GridInvalidRow",
      "msg": "Invalid grid row index"
    },
    {
      "code": 6035,
      "name": "GridBetAlreadyClaimed",
      "msg": "Grid bet has already been claimed or closed"
    },
    {
      "code": 6036,
      "name": "GridBetNotFinalized",
      "msg": "Column has not reached finalization line yet"
    },
    {
      "code": 6037,
      "name": "GridFinalizationExpired",
      "msg": "Resolution window has passed (finalization + grace period)"
    },
    {
      "code": 6038,
      "name": "GridInvalidFinalization",
      "msg": "Finalization timestamp is in the past or too far in the future"
    },
    {
      "code": 6039,
      "name": "InvalidGridResolver",
      "msg": "Signer is not the authorized grid resolver"
    },
    {
      "code": 6040,
      "name": "GridSessionInactive",
      "msg": "Grid session is inactive or expired"
    },
    {
      "code": 6041,
      "name": "GridSessionInsufficientBalance",
      "msg": "Grid session has insufficient balance"
    }
  ]
};
