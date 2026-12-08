use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("TrstFnd111111111111111111111111111111111111");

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
