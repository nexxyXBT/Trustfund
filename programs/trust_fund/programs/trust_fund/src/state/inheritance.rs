use anchor_lang::prelude::*;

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
