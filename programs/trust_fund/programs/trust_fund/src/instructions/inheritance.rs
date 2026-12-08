use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::TrustFundError;
use crate::events::*;
use crate::state::*;

// ============================================================================
// 1. INITIALIZE INHERITANCE
// ============================================================================
#[derive(Accounts)]
pub struct InitializeInheritance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = owner,
        space = InheritancePlan::SPACE,
        seeds = [b"inheritance_plan", owner.key().as_ref(), mint.key().as_ref()],
        bump
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        init,
        payer = owner,
        associated_token::mint = mint,
        associated_token::authority = plan
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_inheritance(
    ctx: Context<InitializeInheritance>,
    check_in_interval: i64,
    grace_period: i64,
) -> Result<()> {
    require!(
        check_in_interval >= MIN_INTERVAL_SECONDS,
        TrustFundError::InvalidCheckInInterval
    );
    require!(
        grace_period >= MIN_INTERVAL_SECONDS,
        TrustFundError::InvalidGracePeriod
    );

    let now = Clock::get()?.unix_timestamp;
    let plan = &mut ctx.accounts.plan;

    plan.owner = ctx.accounts.owner.key();
    plan.mint = ctx.accounts.mint.key();
    plan.vault = ctx.accounts.vault.key();
    plan.check_in_interval = check_in_interval;
    plan.grace_period = grace_period;
    plan.last_check_in = now;
    plan.verification_started_at = 0;
    plan.status = InheritanceStatus::Active;
    plan.total_allocation_bps = 0;
    plan.beneficiary_count = 0;
    plan.claimed_count = 0;
    plan.snapshot_vault_balance = 0;
    plan.total_claimed_amount = 0;
    plan.bump = ctx.bumps.plan;

    emit!(InheritanceInitialized {
        plan: plan.key(),
        owner: plan.owner,
        mint: plan.mint,
        check_in_interval,
        grace_period,
        timestamp: now,
    });

    Ok(())
}

// ============================================================================
// 2. ADD BENEFICIARY
// ============================================================================
#[derive(Accounts)]
#[instruction(beneficiary_wallet: Pubkey, allocation_bps: u16)]
pub struct AddBeneficiary<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        init,
        payer = owner,
        space = BeneficiaryRecord::SPACE,
        seeds = [b"beneficiary", plan.key().as_ref(), beneficiary_wallet.as_ref()],
        bump
    )]
    pub beneficiary_record: Account<'info, BeneficiaryRecord>,

    pub system_program: Program<'info, System>,
}

pub fn handle_add_beneficiary(
    ctx: Context<AddBeneficiary>,
    beneficiary_wallet: Pubkey,
    allocation_bps: u16,
) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::Active || plan.status == InheritanceStatus::Paused,
        TrustFundError::InvalidPlanStatus
    );
    require!(
        beneficiary_wallet != plan.owner,
        TrustFundError::OwnerCannotBeBeneficiary
    );
    require!(
        allocation_bps > 0 && allocation_bps <= MAX_ALLOCATION_BPS,
        TrustFundError::InvalidAllocation
    );
    require!(
        plan.beneficiary_count < MAX_BENEFICIARIES,
        TrustFundError::MaxBeneficiariesReached
    );

    let new_total = plan
        .total_allocation_bps
        .checked_add(allocation_bps)
        .ok_or(TrustFundError::MathOverflow)?;
    require!(
        new_total <= MAX_ALLOCATION_BPS,
        TrustFundError::AllocationExceedsMax
    );

    plan.total_allocation_bps = new_total;
    plan.beneficiary_count = plan
        .beneficiary_count
        .checked_add(1)
        .ok_or(TrustFundError::MathOverflow)?;

    let record = &mut ctx.accounts.beneficiary_record;
    record.plan = plan.key();
    record.beneficiary = beneficiary_wallet;
    record.allocation_bps = allocation_bps;
    record.has_claimed = false;
    record.claimed_amount = 0;
    record.bump = ctx.bumps.beneficiary_record;

    emit!(BeneficiaryAdded {
        plan: plan.key(),
        beneficiary: beneficiary_wallet,
        allocation_bps,
        total_allocation_bps: new_total,
    });

    Ok(())
}

// ============================================================================
// 3. UPDATE BENEFICIARY
// ============================================================================
#[derive(Accounts)]
pub struct UpdateBeneficiary<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        mut,
        seeds = [b"beneficiary", plan.key().as_ref(), beneficiary_record.beneficiary.as_ref()],
        bump = beneficiary_record.bump,
        constraint = beneficiary_record.plan == plan.key() @ TrustFundError::UnauthorizedBeneficiary
    )]
    pub beneficiary_record: Account<'info, BeneficiaryRecord>,
}

pub fn handle_update_beneficiary(
    ctx: Context<UpdateBeneficiary>,
    new_allocation_bps: u16,
) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    let record = &mut ctx.accounts.beneficiary_record;

    require!(
        plan.status == InheritanceStatus::Active || plan.status == InheritanceStatus::Paused,
        TrustFundError::InvalidPlanStatus
    );
    require!(
        new_allocation_bps > 0 && new_allocation_bps <= MAX_ALLOCATION_BPS,
        TrustFundError::InvalidAllocation
    );

    let without_current = plan
        .total_allocation_bps
        .checked_sub(record.allocation_bps)
        .ok_or(TrustFundError::MathOverflow)?;
    let new_total = without_current
        .checked_add(new_allocation_bps)
        .ok_or(TrustFundError::MathOverflow)?;
    require!(
        new_total <= MAX_ALLOCATION_BPS,
        TrustFundError::AllocationExceedsMax
    );

    plan.total_allocation_bps = new_total;
    record.allocation_bps = new_allocation_bps;

    emit!(BeneficiaryUpdated {
        plan: plan.key(),
        beneficiary: record.beneficiary,
        allocation_bps: new_allocation_bps,
        total_allocation_bps: new_total,
    });

    Ok(())
}

// ============================================================================
// 4. REMOVE BENEFICIARY
// ============================================================================
#[derive(Accounts)]
pub struct RemoveBeneficiary<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        mut,
        close = owner,
        seeds = [b"beneficiary", plan.key().as_ref(), beneficiary_record.beneficiary.as_ref()],
        bump = beneficiary_record.bump,
        constraint = beneficiary_record.plan == plan.key() @ TrustFundError::UnauthorizedBeneficiary
    )]
    pub beneficiary_record: Account<'info, BeneficiaryRecord>,
}

pub fn handle_remove_beneficiary(ctx: Context<RemoveBeneficiary>) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    let record = &ctx.accounts.beneficiary_record;

    require!(
        plan.status == InheritanceStatus::Active || plan.status == InheritanceStatus::Paused,
        TrustFundError::InvalidPlanStatus
    );

    plan.total_allocation_bps = plan
        .total_allocation_bps
        .checked_sub(record.allocation_bps)
        .ok_or(TrustFundError::MathOverflow)?;
    plan.beneficiary_count = plan
        .beneficiary_count
        .checked_sub(1)
        .ok_or(TrustFundError::MathOverflow)?;

    emit!(BeneficiaryRemoved {
        plan: plan.key(),
        beneficiary: record.beneficiary,
        total_allocation_bps: plan.total_allocation_bps,
    });

    Ok(())
}

// ============================================================================
// 5. DEPOSIT INHERITANCE
// ============================================================================
#[derive(Accounts)]
pub struct DepositInheritance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner,
        has_one = vault
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        mut,
        constraint = owner_token_account.owner == owner.key(),
        constraint = owner_token_account.mint == plan.mint
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = vault.key() == plan.vault,
        constraint = vault.mint == plan.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_deposit_inheritance(ctx: Context<DepositInheritance>, amount: u64) -> Result<()> {
    require!(amount > 0, TrustFundError::InvalidAmount);
    let plan = &ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::Active || plan.status == InheritanceStatus::Paused,
        TrustFundError::InvalidPlanStatus
    );

    let cpi_accounts = Transfer {
        from: ctx.accounts.owner_token_account.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.owner.to_account_info(),
    };
    let cpi_ctx = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);
    token::transfer(cpi_ctx, amount)?;

    ctx.accounts.vault.reload()?;

    emit!(InheritanceDeposited {
        plan: plan.key(),
        owner: plan.owner,
        amount,
        new_vault_balance: ctx.accounts.vault.amount,
    });

    Ok(())
}

// ============================================================================
// 6. OWNER CHECK IN
// ============================================================================
#[derive(Accounts)]
pub struct OwnerCheckIn<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,
}

pub fn handle_owner_check_in(ctx: Context<OwnerCheckIn>) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::Active
            || plan.status == InheritanceStatus::PendingVerification,
        TrustFundError::InvalidPlanStatus
    );

    let now = Clock::get()?.unix_timestamp;
    plan.last_check_in = now;
    if plan.status == InheritanceStatus::PendingVerification {
        plan.status = InheritanceStatus::Active;
        plan.verification_started_at = 0;
    }

    let next_deadline = now
        .checked_add(plan.check_in_interval)
        .ok_or(TrustFundError::MathOverflow)?;

    emit!(OwnerCheckedIn {
        plan: plan.key(),
        owner: plan.owner,
        timestamp: now,
        next_deadline,
    });

    Ok(())
}

// ============================================================================
// 7. BEGIN INACTIVITY VERIFICATION (Permissionless Crank)
// ============================================================================
#[derive(Accounts)]
pub struct BeginInactivityVerification<'info> {
    pub caller: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", plan.owner.as_ref(), plan.mint.as_ref()],
        bump = plan.bump
    )]
    pub plan: Account<'info, InheritancePlan>,
}

pub fn handle_begin_inactivity_verification(
    ctx: Context<BeginInactivityVerification>,
) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::Active,
        TrustFundError::InvalidPlanStatus
    );
    require!(
        plan.beneficiary_count > 0,
        TrustFundError::NoBeneficiariesConfigured
    );

    let now = Clock::get()?.unix_timestamp;
    let deadline = plan
        .last_check_in
        .checked_add(plan.check_in_interval)
        .ok_or(TrustFundError::MathOverflow)?;
    require!(now >= deadline, TrustFundError::CheckInNotExpired);

    plan.status = InheritanceStatus::PendingVerification;
    plan.verification_started_at = now;

    let claimable_after = now
        .checked_add(plan.grace_period)
        .ok_or(TrustFundError::MathOverflow)?;

    emit!(InactivityVerificationStarted {
        plan: plan.key(),
        triggered_by: ctx.accounts.caller.key(),
        verification_started_at: now,
        claimable_after,
    });

    Ok(())
}

// ============================================================================
// 8. CANCEL INACTIVITY VERIFICATION (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct CancelInactivityVerification<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,
}

pub fn handle_cancel_inactivity_verification(
    ctx: Context<CancelInactivityVerification>,
) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::PendingVerification,
        TrustFundError::InvalidPlanStatus
    );

    let now = Clock::get()?.unix_timestamp;
    plan.status = InheritanceStatus::Active;
    plan.verification_started_at = 0;
    plan.last_check_in = now;

    emit!(InactivityVerificationCancelled {
        plan: plan.key(),
        owner: plan.owner,
        timestamp: now,
    });

    Ok(())
}

// ============================================================================
// 9. FINALIZE CLAIM ELIGIBILITY (Permissionless Crank after Grace Period)
// ============================================================================
#[derive(Accounts)]
pub struct FinalizeClaimEligibility<'info> {
    pub caller: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", plan.owner.as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = vault
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        constraint = vault.key() == plan.vault,
        constraint = vault.mint == plan.mint
    )]
    pub vault: Account<'info, TokenAccount>,
}

pub fn handle_finalize_claim_eligibility(ctx: Context<FinalizeClaimEligibility>) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::PendingVerification,
        TrustFundError::InvalidPlanStatus
    );

    let now = Clock::get()?.unix_timestamp;
    let grace_end = plan
        .verification_started_at
        .checked_add(plan.grace_period)
        .ok_or(TrustFundError::MathOverflow)?;
    require!(now >= grace_end, TrustFundError::GracePeriodNotElapsed);

    plan.status = InheritanceStatus::Claimable;
    plan.snapshot_vault_balance = ctx.accounts.vault.amount;

    emit!(ClaimEligibilityFinalized {
        plan: plan.key(),
        snapshot_vault_balance: plan.snapshot_vault_balance,
        timestamp: now,
    });

    Ok(())
}

// ============================================================================
// 10. CLAIM INHERITANCE (Beneficiary Only, Double-Claim Protected)
// ============================================================================
#[derive(Accounts)]
pub struct ClaimInheritance<'info> {
    #[account(mut)]
    pub beneficiary: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", plan.owner.as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = vault
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        mut,
        seeds = [b"beneficiary", plan.key().as_ref(), beneficiary.key().as_ref()],
        bump = beneficiary_record.bump,
        constraint = beneficiary_record.plan == plan.key() @ TrustFundError::UnauthorizedBeneficiary,
        constraint = beneficiary_record.beneficiary == beneficiary.key() @ TrustFundError::UnauthorizedBeneficiary
    )]
    pub beneficiary_record: Account<'info, BeneficiaryRecord>,

    #[account(
        mut,
        constraint = vault.key() == plan.vault,
        constraint = vault.mint == plan.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = beneficiary_token_account.owner == beneficiary.key(),
        constraint = beneficiary_token_account.mint == plan.mint
    )]
    pub beneficiary_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_claim_inheritance(ctx: Context<ClaimInheritance>) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    let record = &mut ctx.accounts.beneficiary_record;

    require!(
        plan.status == InheritanceStatus::Claimable,
        TrustFundError::InvalidPlanStatus
    );
    require!(!record.has_claimed, TrustFundError::AlreadyClaimed);

    // Exact proportional calculation based on locked snapshot balance
    let numerator = (plan.snapshot_vault_balance as u128)
        .checked_mul(record.allocation_bps as u128)
        .ok_or(TrustFundError::MathOverflow)?;
    let computed_amount = (numerator / (MAX_ALLOCATION_BPS as u128)) as u64;
    let transfer_amount = computed_amount.min(ctx.accounts.vault.amount);
    require!(transfer_amount > 0, TrustFundError::InsufficientVaultBalance);

    // Effects BEFORE interaction (reentrancy & double-claim protection)
    record.has_claimed = true;
    record.claimed_amount = transfer_amount;
    plan.claimed_count = plan
        .claimed_count
        .checked_add(1)
        .ok_or(TrustFundError::MathOverflow)?;
    plan.total_claimed_amount = plan
        .total_claimed_amount
        .checked_add(transfer_amount)
        .ok_or(TrustFundError::MathOverflow)?;

    if plan.claimed_count == plan.beneficiary_count {
        plan.status = InheritanceStatus::Completed;
    }

    let owner_key = plan.owner;
    let mint_key = plan.mint;
    let bump = plan.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[
        b"inheritance_plan",
        owner_key.as_ref(),
        mint_key.as_ref(),
        &[bump],
    ]];

    let cpi_accounts = Transfer {
        from: ctx.accounts.vault.to_account_info(),
        to: ctx.accounts.beneficiary_token_account.to_account_info(),
        authority: ctx.accounts.plan.to_account_info(),
    };
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );
    token::transfer(cpi_ctx, transfer_amount)?;

    emit!(InheritanceClaimed {
        plan: ctx.accounts.plan.key(),
        beneficiary: ctx.accounts.beneficiary.key(),
        amount: transfer_amount,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}

// ============================================================================
// 11. PAUSE / RESUME INHERITANCE (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct PauseInheritance<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub plan: Account<'info, InheritancePlan>,
}

pub fn handle_pause_inheritance(ctx: Context<PauseInheritance>, paused: bool) -> Result<()> {
    let plan = &mut ctx.accounts.plan;
    let now = Clock::get()?.unix_timestamp;

    if paused {
        require!(
            plan.status == InheritanceStatus::Active,
            TrustFundError::InvalidPlanStatus
        );
        plan.status = InheritanceStatus::Paused;
    } else {
        require!(
            plan.status == InheritanceStatus::Paused,
            TrustFundError::InvalidPlanStatus
        );
        plan.status = InheritanceStatus::Active;
        plan.last_check_in = now;
    }

    emit!(InheritancePauseUpdated {
        plan: plan.key(),
        owner: plan.owner,
        paused,
        timestamp: now,
    });

    Ok(())
}

// ============================================================================
// 12. WITHDRAW INHERITANCE (Owner Only when Active or Paused)
// ============================================================================
#[derive(Accounts)]
pub struct WithdrawInheritance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"inheritance_plan", owner.key().as_ref(), plan.mint.as_ref()],
        bump = plan.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner,
        has_one = vault
    )]
    pub plan: Account<'info, InheritancePlan>,

    #[account(
        mut,
        constraint = vault.key() == plan.vault,
        constraint = vault.mint == plan.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = owner_token_account.owner == owner.key(),
        constraint = owner_token_account.mint == plan.mint
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw_inheritance(ctx: Context<WithdrawInheritance>, amount: u64) -> Result<()> {
    require!(amount > 0, TrustFundError::InvalidAmount);
    let plan = &ctx.accounts.plan;
    require!(
        plan.status == InheritanceStatus::Active || plan.status == InheritanceStatus::Paused,
        TrustFundError::InvalidPlanStatus
    );
    require!(
        ctx.accounts.vault.amount >= amount,
        TrustFundError::InsufficientVaultBalance
    );

    let owner_key = plan.owner;
    let mint_key = plan.mint;
    let bump = plan.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[
        b"inheritance_plan",
        owner_key.as_ref(),
        mint_key.as_ref(),
        &[bump],
    ]];

    let cpi_accounts = Transfer {
        from: ctx.accounts.vault.to_account_info(),
        to: ctx.accounts.owner_token_account.to_account_info(),
        authority: ctx.accounts.plan.to_account_info(),
    };
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );
    token::transfer(cpi_ctx, amount)?;

    ctx.accounts.vault.reload()?;

    emit!(InheritanceWithdrawn {
        plan: plan.key(),
        owner: plan.owner,
        amount,
        remaining_balance: ctx.accounts.vault.amount,
    });

    Ok(())
}
