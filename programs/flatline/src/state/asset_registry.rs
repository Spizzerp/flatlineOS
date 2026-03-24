use anchor_lang::prelude::*;

/// Global asset registry metadata
/// Seeds: ["asset_registry"]
#[account]
#[derive(InitSpace)]
pub struct AssetRegistry {
    /// Total number of registered assets
    pub total_assets: u16,

    /// Auto-incrementing ID counter for next asset
    pub next_asset_id: u16,

    /// Count of currently enabled assets
    pub enabled_assets: u16,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Reserved for future use
    pub _reserved: [u8; 64],
}

impl AssetRegistry {
    pub const SEED: &'static [u8] = b"asset_registry";
}
