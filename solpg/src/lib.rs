use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

// Solana Playground will automatically replace this with your real Devnet Program ID on Build
declare_id!("11111111111111111111111111111111");


#[program]
pub mod trust_fund {
    use super::*;

    // ========================================================================
    // INHERITANCE INSTRUCTIONS (12)
    // ========================================================================
    pub fn initialize_inheritance(
        ctx: Context<InitializeInheritance>,
        check_in_interval: i64,
        grace_period: i64,
    ) -> Result<()> {
        handle_initialize_inheritance(ctx, check_in_interval, grace_period)
    }

    pub fn add_beneficiary(
        ctx: Context<AddBeneficiary>,
        beneficiary_wallet: Pubkey,
        allocation_bps: u16,
    ) -> Result<()> {
        handle_add_beneficiary(ctx, beneficiary_wallet, allocation_bps)
    }

    pub fn update_beneficiary(
        ctx: Context<UpdateBeneficiary>,
        new_allocation_bps: u16,
    ) -> Result<()> {
        handle_update_beneficiary(ctx, new_allocation_bps)
    }

    pub fn remove_beneficiary(ctx: Context<RemoveBeneficiary>) -> Result<()> {
        handle_remove_beneficiary(ctx)
    }

    pub fn deposit_inheritance(ctx: Context<DepositInheritance>, amount: u64) -> Result<()> {
        handle_deposit_inheritance(ctx, amount)
    }

    pub fn owner_check_in(ctx: Context<OwnerCheckIn>) -> Result<()> {
        handle_owner_check_in(ctx)
    }

    pub fn begin_inactivity_verification(
        ctx: Context<BeginInactivityVerification>,
    ) -> Result<()> {
        handle_begin_inactivity_verification(ctx)
    }

    pub fn cancel_inactivity_verification(
        ctx: Context<CancelInactivityVerification>,
    ) -> Result<()> {
        handle_cancel_inactivity_verification(ctx)
    }

    pub fn finalize_claim_eligibility(ctx: Context<FinalizeClaimEligibility>) -> Result<()> {
        handle_finalize_claim_eligibility(ctx)
    }

    pub fn claim_inheritance(ctx: Context<ClaimInheritance>) -> Result<()> {
        handle_claim_inheritance(ctx)
    }

    pub fn pause_inheritance(ctx: Context<PauseInheritance>, paused: bool) -> Result<()> {
        handle_pause_inheritance(ctx, paused)
    }

    pub fn withdraw_inheritance(ctx: Context<WithdrawInheritance>, amount: u64) -> Result<()> {
        handle_withdraw_inheritance(ctx, amount)
    }

    // ========================================================================
    // RECURRING PAYMENT INSTRUCTIONS (8)
    // ========================================================================
    pub fn create_payment_schedule(
        ctx: Context<CreatePaymentSchedule>,
        schedule_id: u64,
        amount: u64,
        interval_seconds: i64,
        first_payment_ts: i64,
        end_ts: i64,
    ) -> Result<()> {
        handle_create_payment_schedule(
            ctx,
            schedule_id,
            amount,
            interval_seconds,
            first_payment_ts,
            end_ts,
        )
    }

    pub fn fund_payment_vault(ctx: Context<FundPaymentVault>, amount: u64) -> Result<()> {
        handle_fund_payment_vault(ctx, amount)
    }

    pub fn update_payment_schedule(
        ctx: Context<UpdatePaymentSchedule>,
        new_amount: u64,
        new_interval_seconds: i64,
        new_end_ts: i64,
    ) -> Result<()> {
        handle_update_payment_schedule(ctx, new_amount, new_interval_seconds, new_end_ts)
    }

    pub fn execute_scheduled_payment(ctx: Context<ExecuteScheduledPayment>) -> Result<()> {
        handle_execute_scheduled_payment(ctx)
    }

    pub fn pause_payment_schedule(ctx: Context<PausePaymentSchedule>) -> Result<()> {
        handle_pause_payment_schedule(ctx)
    }

    pub fn resume_payment_schedule(ctx: Context<ResumePaymentSchedule>) -> Result<()> {
        handle_resume_payment_schedule(ctx)
    }

    pub fn cancel_payment_schedule(ctx: Context<CancelPaymentSchedule>) -> Result<()> {
        handle_cancel_payment_schedule(ctx)
    }

    pub fn withdraw_unused_funds(ctx: Context<WithdrawUnusedFunds>, amount: u64) -> Result<()> {
        handle_withdraw_unused_funds(ctx, amount)
    }
}

// ============================================================================
// STATE ACCOUNTS
// ============================================================================

pub const MAX_ALLOCATION_BPS: u16 = 10_000;
pub const MAX_BENEFICIARIES: u8 = 20;
pub const MIN_INTERVAL_SECONDS: i64 = 60;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum InheritanceStatus {
    Active,
    Paused,
    PendingVerification,
    Claimable,
    Completed,
}

#[account]
pub struct InheritancePlan {
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub check_in_interval: i64,
    pub grace_period: i64,
    pub last_check_in: i64,
    pub verification_started_at: i64,
    pub status: InheritanceStatus,
    pub total_allocation_bps: u16,
    pub beneficiary_count: u8,
    pub claimed_count: u8,
    pub snapshot_vault_balance: u64,
    pub total_claimed_amount: u64,
    pub bump: u8,
}

impl InheritancePlan {
    pub const SPACE: usize = 8 + 32 + 32 + 32 + 8 + 8 + 8 + 8 + 1 + 2 + 1 + 1 + 8 + 8 + 1;
}

#[account]
pub struct BeneficiaryRecord {
    pub plan: Pubkey,
    pub beneficiary: Pubkey,
    pub allocation_bps: u16,
    pub has_claimed: bool,
    pub claimed_amount: u64,
    pub bump: u8,
}

impl BeneficiaryRecord {
    pub const SPACE: usize = 8 + 32 + 32 + 2 + 1 + 8 + 1;
}

pub const MIN_PAYMENT_INTERVAL_SECONDS: i64 = 60;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum PaymentStatus {
    Active,
    Paused,
    Cancelled,
    Completed,
}

#[account]
pub struct PaymentSchedule {
    pub owner: Pubkey,
    pub recipient: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub schedule_id: u64,
    pub amount: u64,
    pub interval_seconds: i64,
    pub next_execution_ts: i64,
    pub end_ts: i64, // 0 = no end date
    pub total_executions: u32,
    pub total_paid: u64,
    pub status: PaymentStatus,
    pub bump: u8,
}

impl PaymentSchedule {
    pub const SPACE: usize = 8  // discriminator
        + 32 // owner
        + 32 // recipient
        + 32 // mint
        + 32 // vault
        + 8  // schedule_id
        + 8  // amount
        + 8  // interval_seconds
        + 8  // next_execution_ts
        + 8  // end_ts
        + 4  // total_executions
        + 8  // total_paid
        + 1  // status
        + 1; // bump
}

// ============================================================================
// INHERITANCE INSTRUCTIONS (12)
// ============================================================================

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

// ============================================================================
// RECURRING PAYMENT INSTRUCTIONS (8)
// ============================================================================

// ============================================================================
// 1. CREATE PAYMENT SCHEDULE
// ============================================================================
#[derive(Accounts)]
#[instruction(schedule_id: u64)]
pub struct CreatePaymentSchedule<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    /// CHECK: Stored as the authorized recipient pubkey; validated on execution via ATA owner constraint.
    pub recipient: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = owner,
        space = PaymentSchedule::SPACE,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule_id.to_le_bytes()],
        bump
    )]
    pub schedule: Account<'info, PaymentSchedule>,

    #[account(
        init,
        payer = owner,
        associated_token::mint = mint,
        associated_token::authority = schedule
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_payment_schedule(
    ctx: Context<CreatePaymentSchedule>,
    schedule_id: u64,
    amount: u64,
    interval_seconds: i64,
    first_payment_ts: i64,
    end_ts: i64,
) -> Result<()> {
    require!(amount > 0, TrustFundError::InvalidAmount);
    require!(
        interval_seconds >= MIN_PAYMENT_INTERVAL_SECONDS,
        TrustFundError::InvalidPaymentInterval
    );
    require!(
        ctx.accounts.recipient.key() != ctx.accounts.owner.key(),
        TrustFundError::OwnerCannotBeRecipient
    );
    if end_ts > 0 {
        require!(end_ts > first_payment_ts, TrustFundError::InvalidEndTimestamp);
    }

    let schedule = &mut ctx.accounts.schedule;
    schedule.owner = ctx.accounts.owner.key();
    schedule.recipient = ctx.accounts.recipient.key();
    schedule.mint = ctx.accounts.mint.key();
    schedule.vault = ctx.accounts.vault.key();
    schedule.schedule_id = schedule_id;
    schedule.amount = amount;
    schedule.interval_seconds = interval_seconds;
    schedule.next_execution_ts = first_payment_ts;
    schedule.end_ts = end_ts;
    schedule.total_executions = 0;
    schedule.total_paid = 0;
    schedule.status = PaymentStatus::Active;
    schedule.bump = ctx.bumps.schedule;

    emit!(PaymentScheduleCreated {
        schedule: schedule.key(),
        owner: schedule.owner,
        recipient: schedule.recipient,
        mint: schedule.mint,
        schedule_id,
        amount,
        interval_seconds,
        next_execution_ts: first_payment_ts,
        end_ts,
    });

    Ok(())
}

// ============================================================================
// 2. FUND PAYMENT VAULT
// ============================================================================
#[derive(Accounts)]
pub struct FundPaymentVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner,
        has_one = vault
    )]
    pub schedule: Account<'info, PaymentSchedule>,

    #[account(
        mut,
        constraint = owner_token_account.owner == owner.key(),
        constraint = owner_token_account.mint == schedule.mint
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = vault.key() == schedule.vault,
        constraint = vault.mint == schedule.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_fund_payment_vault(ctx: Context<FundPaymentVault>, amount: u64) -> Result<()> {
    require!(amount > 0, TrustFundError::InvalidAmount);
    let schedule = &ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Active || schedule.status == PaymentStatus::Paused,
        TrustFundError::InvalidPaymentStatus
    );

    let cpi_accounts = Transfer {
        from: ctx.accounts.owner_token_account.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.owner.to_account_info(),
    };
    let cpi_ctx = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);
    token::transfer(cpi_ctx, amount)?;

    ctx.accounts.vault.reload()?;

    emit!(PaymentVaultFunded {
        schedule: schedule.key(),
        owner: schedule.owner,
        amount,
        new_vault_balance: ctx.accounts.vault.amount,
    });

    Ok(())
}

// ============================================================================
// 3. UPDATE PAYMENT SCHEDULE (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct UpdatePaymentSchedule<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub schedule: Account<'info, PaymentSchedule>,
}

pub fn handle_update_payment_schedule(
    ctx: Context<UpdatePaymentSchedule>,
    new_amount: u64,
    new_interval_seconds: i64,
    new_end_ts: i64,
) -> Result<()> {
    let schedule = &mut ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Active || schedule.status == PaymentStatus::Paused,
        TrustFundError::InvalidPaymentStatus
    );
    require!(new_amount > 0, TrustFundError::InvalidAmount);
    require!(
        new_interval_seconds >= MIN_PAYMENT_INTERVAL_SECONDS,
        TrustFundError::InvalidPaymentInterval
    );
    if new_end_ts > 0 {
        require!(
            new_end_ts > schedule.next_execution_ts,
            TrustFundError::InvalidEndTimestamp
        );
    }

    schedule.amount = new_amount;
    schedule.interval_seconds = new_interval_seconds;
    schedule.end_ts = new_end_ts;

    emit!(PaymentScheduleUpdated {
        schedule: schedule.key(),
        owner: schedule.owner,
        amount: new_amount,
        interval_seconds: new_interval_seconds,
        end_ts: new_end_ts,
    });

    Ok(())
}

// ============================================================================
// 4. EXECUTE SCHEDULED PAYMENT (Permissionless Keeper Crank)
// Independently validates schedule status, clock timestamp, recipient ATA,
// exact amount, and vault balance. Atomically advances next_execution_ts.
// ============================================================================
#[derive(Accounts)]
pub struct ExecuteScheduledPayment<'info> {
    pub caller: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", schedule.owner.as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = vault
    )]
    pub schedule: Account<'info, PaymentSchedule>,

    #[account(
        mut,
        constraint = vault.key() == schedule.vault,
        constraint = vault.mint == schedule.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = recipient_token_account.owner == schedule.recipient @ TrustFundError::InvalidRecipientAccount,
        constraint = recipient_token_account.mint == schedule.mint @ TrustFundError::InvalidRecipientAccount
    )]
    pub recipient_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_execute_scheduled_payment(ctx: Context<ExecuteScheduledPayment>) -> Result<()> {
    let schedule = &mut ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Active,
        TrustFundError::InvalidPaymentStatus
    );

    let now = Clock::get()?.unix_timestamp;
    require!(now >= schedule.next_execution_ts, TrustFundError::PaymentNotDue);

    if schedule.end_ts > 0 && schedule.next_execution_ts > schedule.end_ts {
        schedule.status = PaymentStatus::Completed;
        return err!(TrustFundError::ScheduleEnded);
    }

    require!(
        ctx.accounts.vault.amount >= schedule.amount,
        TrustFundError::InsufficientVaultBalance
    );

    // Effects BEFORE interaction (prevents replay/double-execution in same period)
    let transfer_amount = schedule.amount;
    let execution_index = schedule.total_executions;
    schedule.total_executions = schedule
        .total_executions
        .checked_add(1)
        .ok_or(TrustFundError::MathOverflow)?;
    schedule.total_paid = schedule
        .total_paid
        .checked_add(transfer_amount)
        .ok_or(TrustFundError::MathOverflow)?;

    let next_ts = schedule
        .next_execution_ts
        .checked_add(schedule.interval_seconds)
        .ok_or(TrustFundError::MathOverflow)?;
    schedule.next_execution_ts = next_ts;

    if schedule.end_ts > 0 && next_ts > schedule.end_ts {
        schedule.status = PaymentStatus::Completed;
    }

    let owner_key = schedule.owner;
    let id_bytes = schedule.schedule_id.to_le_bytes();
    let bump = schedule.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[
        b"payment_schedule",
        owner_key.as_ref(),
        &id_bytes,
        &[bump],
    ]];

    let cpi_accounts = Transfer {
        from: ctx.accounts.vault.to_account_info(),
        to: ctx.accounts.recipient_token_account.to_account_info(),
        authority: ctx.accounts.schedule.to_account_info(),
    };
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );
    token::transfer(cpi_ctx, transfer_amount)?;

    emit!(ScheduledPaymentExecuted {
        schedule: ctx.accounts.schedule.key(),
        recipient: ctx.accounts.schedule.recipient,
        amount: transfer_amount,
        execution_index,
        executed_by: ctx.accounts.caller.key(),
        executed_at: now,
        next_execution_ts: next_ts,
    });

    Ok(())
}

// ============================================================================
// 5. PAUSE PAYMENT SCHEDULE (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct PausePaymentSchedule<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub schedule: Account<'info, PaymentSchedule>,
}

pub fn handle_pause_payment_schedule(ctx: Context<PausePaymentSchedule>) -> Result<()> {
    let schedule = &mut ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Active,
        TrustFundError::InvalidPaymentStatus
    );
    schedule.status = PaymentStatus::Paused;

    emit!(PaymentScheduleStatusChanged {
        schedule: schedule.key(),
        owner: schedule.owner,
        status: 1,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}

// ============================================================================
// 6. RESUME PAYMENT SCHEDULE (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct ResumePaymentSchedule<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub schedule: Account<'info, PaymentSchedule>,
}

pub fn handle_resume_payment_schedule(ctx: Context<ResumePaymentSchedule>) -> Result<()> {
    let schedule = &mut ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Paused,
        TrustFundError::InvalidPaymentStatus
    );
    let now = Clock::get()?.unix_timestamp;
    schedule.status = PaymentStatus::Active;
    // Prevent burst catch-up payments if paused across multiple intervals
    if schedule.next_execution_ts < now {
        schedule.next_execution_ts = now;
    }

    emit!(PaymentScheduleStatusChanged {
        schedule: schedule.key(),
        owner: schedule.owner,
        status: 0,
        timestamp: now,
    });
    Ok(())
}

// ============================================================================
// 7. CANCEL PAYMENT SCHEDULE (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct CancelPaymentSchedule<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner
    )]
    pub schedule: Account<'info, PaymentSchedule>,
}

pub fn handle_cancel_payment_schedule(ctx: Context<CancelPaymentSchedule>) -> Result<()> {
    let schedule = &mut ctx.accounts.schedule;
    require!(
        schedule.status == PaymentStatus::Active || schedule.status == PaymentStatus::Paused,
        TrustFundError::InvalidPaymentStatus
    );
    schedule.status = PaymentStatus::Cancelled;

    emit!(PaymentScheduleStatusChanged {
        schedule: schedule.key(),
        owner: schedule.owner,
        status: 2,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}

// ============================================================================
// 8. WITHDRAW UNUSED FUNDS (Owner Only)
// ============================================================================
#[derive(Accounts)]
pub struct WithdrawUnusedFunds<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [b"payment_schedule", owner.key().as_ref(), &schedule.schedule_id.to_le_bytes()],
        bump = schedule.bump,
        has_one = owner @ TrustFundError::UnauthorizedOwner,
        has_one = vault
    )]
    pub schedule: Account<'info, PaymentSchedule>,

    #[account(
        mut,
        constraint = vault.key() == schedule.vault,
        constraint = vault.mint == schedule.mint
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = owner_token_account.owner == owner.key(),
        constraint = owner_token_account.mint == schedule.mint
    )]
    pub owner_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw_unused_funds(ctx: Context<WithdrawUnusedFunds>, amount: u64) -> Result<()> {
    require!(amount > 0, TrustFundError::InvalidAmount);
    require!(
        ctx.accounts.vault.amount >= amount,
        TrustFundError::InsufficientVaultBalance
    );

    let schedule = &ctx.accounts.schedule;
    let owner_key = schedule.owner;
    let id_bytes = schedule.schedule_id.to_le_bytes();
    let bump = schedule.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[
        b"payment_schedule",
        owner_key.as_ref(),
        &id_bytes,
        &[bump],
    ]];

    let cpi_accounts = Transfer {
        from: ctx.accounts.vault.to_account_info(),
        to: ctx.accounts.owner_token_account.to_account_info(),
        authority: ctx.accounts.schedule.to_account_info(),
    };
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );
    token::transfer(cpi_ctx, amount)?;

    ctx.accounts.vault.reload()?;

    emit!(PaymentUnusedFundsWithdrawn {
        schedule: schedule.key(),
        owner: schedule.owner,
        amount,
        remaining_balance: ctx.accounts.vault.amount,
    });

    Ok(())
}

// ============================================================================
// EVENTS
// ============================================================================

// Inheritance Events
#[event]
pub struct InheritanceInitialized {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub check_in_interval: i64,
    pub grace_period: i64,
    pub timestamp: i64,
}

#[event]
pub struct BeneficiaryAdded {
    pub plan: Pubkey,
    pub beneficiary: Pubkey,
    pub allocation_bps: u16,
    pub total_allocation_bps: u16,
}

#[event]
pub struct BeneficiaryUpdated {
    pub plan: Pubkey,
    pub beneficiary: Pubkey,
    pub allocation_bps: u16,
    pub total_allocation_bps: u16,
}

#[event]
pub struct BeneficiaryRemoved {
    pub plan: Pubkey,
    pub beneficiary: Pubkey,
    pub total_allocation_bps: u16,
}

#[event]
pub struct InheritanceDeposited {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub new_vault_balance: u64,
}

#[event]
pub struct OwnerCheckedIn {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub timestamp: i64,
    pub next_deadline: i64,
}

#[event]
pub struct InactivityVerificationStarted {
    pub plan: Pubkey,
    pub triggered_by: Pubkey,
    pub verification_started_at: i64,
    pub claimable_after: i64,
}

#[event]
pub struct InactivityVerificationCancelled {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct ClaimEligibilityFinalized {
    pub plan: Pubkey,
    pub snapshot_vault_balance: u64,
    pub timestamp: i64,
}

#[event]
pub struct InheritanceClaimed {
    pub plan: Pubkey,
    pub beneficiary: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct InheritancePauseUpdated {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub paused: bool,
    pub timestamp: i64,
}

#[event]
pub struct InheritanceWithdrawn {
    pub plan: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub remaining_balance: u64,
}

// Recurring Payment Events
#[event]
pub struct PaymentScheduleCreated {
    pub schedule: Pubkey,
    pub owner: Pubkey,
    pub recipient: Pubkey,
    pub mint: Pubkey,
    pub schedule_id: u64,
    pub amount: u64,
    pub interval_seconds: i64,
    pub next_execution_ts: i64,
    pub end_ts: i64,
}

#[event]
pub struct PaymentVaultFunded {
    pub schedule: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub new_vault_balance: u64,
}

#[event]
pub struct PaymentScheduleUpdated {
    pub schedule: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub interval_seconds: i64,
    pub end_ts: i64,
}

#[event]
pub struct ScheduledPaymentExecuted {
    pub schedule: Pubkey,
    pub recipient: Pubkey,
    pub amount: u64,
    pub execution_index: u32,
    pub executed_by: Pubkey,
    pub executed_at: i64,
    pub next_execution_ts: i64,
}

#[event]
pub struct PaymentScheduleStatusChanged {
    pub schedule: Pubkey,
    pub owner: Pubkey,
    pub status: u8,
    pub timestamp: i64,
}

#[event]
pub struct PaymentUnusedFundsWithdrawn {
    pub schedule: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub remaining_balance: u64,
}

// ============================================================================
// ERRORS
// ============================================================================

#[error_code]
pub enum TrustFundError {
    #[msg("Only the vault owner is authorized to perform this action.")]
    UnauthorizedOwner,
    #[msg("Only the designated beneficiary is authorized to claim.")]
    UnauthorizedBeneficiary,
    #[msg("Check-in interval must be at least 60 seconds.")]
    InvalidCheckInInterval,
    #[msg("Grace period must be at least 60 seconds.")]
    InvalidGracePeriod,
    #[msg("Allocation must be between 1 and 10,000 basis points (0.01% - 100%).")]
    InvalidAllocation,
    #[msg("Total beneficiary allocations cannot exceed 100% (10,000 basis points).")]
    AllocationExceedsMax,
    #[msg("Owner cannot designate themselves as a beneficiary.")]
    OwnerCannotBeBeneficiary,
    #[msg("Invalid inheritance plan state for this operation.")]
    InvalidPlanStatus,
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Insufficient funds in the vault.")]
    InsufficientVaultBalance,
    #[msg("Inactivity check-in deadline has not yet passed.")]
    CheckInNotExpired,
    #[msg("Cannot initiate inactivity verification with zero beneficiaries.")]
    NoBeneficiariesConfigured,
    #[msg("Grace period has not yet elapsed.")]
    GracePeriodNotElapsed,
    #[msg("This beneficiary has already claimed their inheritance allocation.")]
    AlreadyClaimed,
    #[msg("Arithmetic overflow or underflow detected.")]
    MathOverflow,
    #[msg("Maximum number of beneficiaries reached for this plan.")]
    MaxBeneficiariesReached,
    // Recurring payment errors
    #[msg("Payment interval must be at least 60 seconds.")]
    InvalidPaymentInterval,
    #[msg("Payment schedule end timestamp must be after start timestamp.")]
    InvalidEndTimestamp,
    #[msg("Invalid payment schedule status for this operation.")]
    InvalidPaymentStatus,
    #[msg("Scheduled payment is not yet due for execution.")]
    PaymentNotDue,
    #[msg("Payment schedule has reached its configured end date.")]
    ScheduleEnded,
    #[msg("Recipient token account does not match the authorized recipient or mint.")]
    InvalidRecipientAccount,
    #[msg("Owner cannot set themselves as the recurring payment recipient.")]
    OwnerCannotBeRecipient,
}
