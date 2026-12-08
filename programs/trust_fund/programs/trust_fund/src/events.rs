use anchor_lang::prelude::*;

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
