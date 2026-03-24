use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{Config, LpPool};
use crate::errors::FlatlineError;

/// Migration instruction to close old accounts for struct layout changes
/// Admin only - transfers all SOL back to admin before closing
///
/// NOTE: This uses UncheckedAccount for config and lp_pool because the old
/// struct layout is incompatible with the new layout. We manually verify
/// ownership and close the accounts.
#[derive(Accounts)]
pub struct MigrateCloseAccounts<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    /// CHECK: Old config account with incompatible layout - verified manually
    #[account(
        mut,
        seeds = [Config::SEED],
        bump
    )]
    pub config: AccountInfo<'info>,

    /// CHECK: Old LP pool account with incompatible layout - verified manually
    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump
    )]
    pub lp_pool: AccountInfo<'info>,

    /// CHECK: LP vault PDA that holds SOL - we'll drain it
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn migrate_close_accounts(ctx: Context<MigrateCloseAccounts>) -> Result<()> {
    let config_info = &ctx.accounts.config;
    let lp_pool_info = &ctx.accounts.lp_pool;
    let admin_info = &ctx.accounts.admin;

    // Verify program owns these accounts
    require!(
        config_info.owner == ctx.program_id,
        FlatlineError::InvalidAuthority
    );
    require!(
        lp_pool_info.owner == ctx.program_id,
        FlatlineError::InvalidAuthority
    );

    // Read admin pubkey from old config layout (first 32 bytes after 8-byte discriminator)
    let config_data = config_info.try_borrow_data()?;
    require!(config_data.len() >= 40, FlatlineError::InvalidAuthority);
    let stored_admin = Pubkey::try_from(&config_data[8..40])
        .map_err(|_| FlatlineError::InvalidAuthority)?;
    require!(
        stored_admin == admin_info.key(),
        FlatlineError::InvalidAuthority
    );
    drop(config_data);

    // Read open_positions from old lp_pool layout
    // Old layout: 8 disc + 8 total_liq + 8 total_shares + 8 unrealized_pnl + 8 pending_fees + 8 cumulative = 48
    // then open_positions is u32 at offset 48
    let lp_pool_data = lp_pool_info.try_borrow_data()?;
    require!(lp_pool_data.len() >= 60, FlatlineError::MigrationBlockedByOpenPositions);
    let open_positions = u32::from_le_bytes(
        lp_pool_data[56..60].try_into().unwrap()
    );
    require!(
        open_positions == 0,
        FlatlineError::MigrationBlockedByOpenPositions
    );
    drop(lp_pool_data);

    // Transfer all SOL from LP vault back to admin
    let vault_balance = ctx.accounts.lp_vault.lamports();

    if vault_balance > 0 {
        let vault_bump = ctx.bumps.lp_vault;
        let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
        let signer_seeds = &[vault_seeds];

        // Transfer vault balance to admin
        system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.lp_vault.to_account_info(),
                    to: ctx.accounts.admin.to_account_info(),
                },
                signer_seeds,
            ),
            vault_balance,
        )?;
    }

    // Close config account - transfer lamports to admin and zero data
    let config_lamports = config_info.lamports();
    **config_info.try_borrow_mut_lamports()? = 0;
    **admin_info.try_borrow_mut_lamports()? = admin_info
        .lamports()
        .checked_add(config_lamports)
        .ok_or(FlatlineError::MathOverflow)?;

    // Close lp_pool account - transfer lamports to admin and zero data
    let lp_pool_lamports = lp_pool_info.lamports();
    **lp_pool_info.try_borrow_mut_lamports()? = 0;
    **admin_info.try_borrow_mut_lamports()? = admin_info
        .lamports()
        .checked_add(lp_pool_lamports)
        .ok_or(FlatlineError::MathOverflow)?;

    msg!("Migration: Closed Config and LpPool accounts");
    msg!("Migration: Transferred {} lamports from vault to admin", vault_balance);
    msg!("Migration: Transferred {} lamports from config rent to admin", config_lamports);
    msg!("Migration: Transferred {} lamports from lp_pool rent to admin", lp_pool_lamports);
    msg!("Migration: Ready for reinitialization");

    Ok(())
}
