use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::TrustFundError;
use crate::events::*;
use crate::state::*;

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
